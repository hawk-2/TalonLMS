// Relay LMSpec streams to the private Corvus listener without enumerating RPC methods.
import { connect } from 'node:http2';
import { Transform } from 'node:stream';
import { authorizationHeader } from './authorization.mjs';
import { blackbaudSession, teamAuthorized } from './handler.mjs';

export const LMSPEC_PATH = /^\/lmspec\.[a-z][a-z0-9_.]*\.[A-Z][A-Za-z0-9]*\/[A-Z][A-Za-z0-9]*$/;
const WEB_TYPE = /^application\/grpc-web(?:\+proto)?(?:\s*;|$)/i;
const NATIVE_TYPE = /^application\/grpc(?:\+proto)?(?:\s*;|$)/i;
const MAX_REQUEST_BYTES = 32 * 1024 * 1024;
const STREAM_IDLE_MS = 120_000;

function trailerFrame(trailers) {
  const body = Buffer.from(Object.entries(trailers).map(([name, value]) => `${name}: ${value}\r\n`).join(''));
  const frame = Buffer.alloc(5 + body.length);
  frame[0] = 128;
  frame.writeUInt32BE(body.length, 1);
  body.copy(frame, 5);
  return frame;
}

const grpcStatus = (headers) => {
  const code = headers['grpc-status'];
  if (typeof code !== 'string' || !/^(?:[0-9]|1[0-6])$/.test(code)) return;
  const message = headers['grpc-message'];
  return {
    'grpc-status': code,
    ...(typeof message === 'string' && /^[ -~]{1,768}$/.test(message) ? { 'grpc-message': message } : {}),
  };
};

export function createGrpcProxy({ address, instance, teamToken, webOrigins }) {
  // Keep a single multiplexed loopback connection. Reconnect after Corvus restarts.
  let client;
  const upstreamSession = () => {
    if (!client || client.closed || client.destroyed) {
      client = connect(`http://${address}`);
      const current = client;
      current.on('error', () => current.destroy());
      current.on('goaway', () => current.close());
    }
    return client;
  };

  return (request, response) => {
    const { origin, authorization, 'content-type': type } = request.headers;
    const cors = {
      vary: 'origin',
      ...(typeof origin === 'string' && webOrigins.includes(origin) ? { 'access-control-allow-origin': origin } : {}),
    };
    if (request.method === 'OPTIONS') {
      if (!cors['access-control-allow-origin']) return response.writeHead(403, cors).end();
      return response.writeHead(204, {
        ...cors,
        'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'authorization, content-type, x-talon-blackbaud-session, x-grpc-web, x-user-agent, grpc-timeout, grpc-encoding, grpc-accept-encoding',
      }).end();
    }

    const web = WEB_TYPE.test(type ?? '');
    if (request.method !== 'POST' || (!web && (!NATIVE_TYPE.test(type ?? '') || request.httpVersionMajor !== 2))) {
      return response.writeHead(415, cors).end();
    }
    const headers = {
      ...cors,
      'cache-control': 'no-store',
      'content-type': web ? 'application/grpc-web+proto' : 'application/grpc',
      ...(web ? { 'access-control-expose-headers': 'grpc-status, grpc-message, grpc-encoding' } : {}),
    };
    let finished = false;
    const finish = (trailers) => {
      if (finished || response.destroyed) return;
      finished = true;
      if (web) {
        if (!response.headersSent) response.writeHead(200, headers);
        response.end(trailerFrame(trailers));
      } else if (response.headersSent) {
        response.addTrailers(trailers);
        response.end();
      } else {
        response.writeHead(200, { ...headers, ...trailers }).end();
      }
    };
    const fail = (code, message) => finish({ 'grpc-status': String(code), 'grpc-message': message });
    const session = blackbaudSession(request.headers);
    if (!teamAuthorized(authorization, teamToken) || !session) return fail(16, 'Sign in to Talon and Blackbaud.');

    let stream;
    try {
      const encoding = request.headers['grpc-encoding'];
      const timeout = request.headers['grpc-timeout'];
      stream = upstreamSession().request({
        ':method': 'POST',
        ':path': request.url,
        'content-type': 'application/grpc',
        te: 'trailers',
        authorization: authorizationHeader({ instanceId: instance, blackbaudSession: session }),
        ...(typeof encoding === 'string' && /^[a-z0-9-]{1,24}$/.test(encoding) ? { 'grpc-encoding': encoding } : {}),
        ...(typeof timeout === 'string' && /^\d{1,8}[HMSmun]$/.test(timeout) ? { 'grpc-timeout': timeout } : {}),
      });
    } catch {
      return fail(14, 'Corvus is unavailable.');
    }

    let trailers;
    let size = 0;
    const limit = new Transform({
      transform(chunk, _, done) {
        size += chunk.length;
        if (size > MAX_REQUEST_BYTES) return done(new Error('RPC request too large'));
        done(null, chunk);
      },
    });
    limit.on('error', () => {
      fail(8, 'RPC request too large.');
      stream.destroy();
      request.resume();
    });
    response.on('close', () => {
      if (!finished) stream.destroy();
    });
    request.on('error', () => stream.destroy());
    stream.setTimeout(STREAM_IDLE_MS, () => {
      fail(4, 'Corvus timed out.');
      stream.destroy();
    });
    stream.on('response', (incoming) => {
      const status = grpcStatus(incoming);
      if (status) trailers = status;
      if (incoming[':status'] !== 200) {
        fail(14, 'Corvus returned an invalid response.');
      } else if (!trailers && !response.destroyed) {
        const encoding = incoming['grpc-encoding'];
        response.writeHead(200, {
          ...headers,
          ...(typeof encoding === 'string' ? { 'grpc-encoding': encoding } : {}),
        });
      }
    });
    stream.on('trailers', (incoming) => { trailers = grpcStatus(incoming); });
    stream.on('end', () => {
      if (trailers) finish(trailers);
      else fail(14, 'Corvus did not return an RPC status.');
    });
    stream.on('error', () => fail(14, 'Corvus is unavailable.'));
    stream.pipe(response, { end: false });
    request.pipe(limit).pipe(stream);
  };
}
