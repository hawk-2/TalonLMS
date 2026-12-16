import assert from 'node:assert/strict';
import { connect, createServer } from 'node:http2';
import { test } from 'node:test';
import { once } from 'node:events';
import { authorizationHeader } from './authorization.mjs';
import { createGatewayServer } from './http-server.mjs';
import { createGrpcProxy, LMSPEC_PATH } from './grpc-proxy.mjs';

const method = '/lmspec.example.v1.FutureService/AddedAfterTalon';
const teamToken = 'fixture-team-code-with-enough-characters';
const session = 'fixture-blackbaud-session';
const origin = 'https://talon.example';
const requestFrame = Buffer.from([0, 0, 0, 0, 1, 42]);

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `127.0.0.1:${server.address().port}`;
}

function rpc(client, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const stream = client.request({ ':method': 'POST', ':path': path, 'content-type': 'application/grpc', ...headers });
    const chunks = [];
    let head;
    let trailers;
    stream.on('response', (value) => { head = value; });
    stream.on('trailers', (value) => { trailers = value; });
    stream.on('data', (value) => chunks.push(value));
    stream.on('end', () => resolve({ head, trailers, body: Buffer.concat(chunks) }));
    stream.on('error', reject);
    stream.end(requestFrame);
  });
}

test('unlisted LMSpec methods are relayed with per-user auth and native or web trailers', async () => {
  assert.equal(LMSPEC_PATH.test(method), true);
  assert.equal(LMSPEC_PATH.test('/grpc.reflection.v1.ServerReflection/ServerReflectionInfo'), false);
  const calls = [];
  const upstream = createServer((request, response) => {
    const body = [];
    request.on('data', (chunk) => body.push(chunk));
    request.on('end', () => {
      calls.push({
        authorization: request.headers.authorization,
        forwardedSession: request.headers['x-talon-blackbaud-session'],
        path: request.url,
        body: Buffer.concat(body),
      });
      response.writeHead(200, { 'content-type': 'application/grpc' });
      response.write(requestFrame);
      response.addTrailers({ 'grpc-status': '0' });
      response.end();
    });
  });
  const upstreamSessions = new Set();
  upstream.on('session', (connection) => upstreamSessions.add(connection));
  const address = await listen(upstream);
  const proxy = createGrpcProxy({ address, instance: 'fixture', teamToken, webOrigins: [origin] });
  const gateway = createGatewayServer((request, response) => {
    if (request.url === '/healthz') return response.end('ok');
    return proxy(request, response);
  }, true);
  const gatewaySockets = new Set();
  gateway.on('connection', (socket) => gatewaySockets.add(socket));
  const gatewayUrl = `http://${await listen(gateway)}`;
  const client = connect(gatewayUrl);
  try {
    const health = await fetch(`${gatewayUrl}/healthz`);
    assert.equal(await health.text(), 'ok');
    const denied = await rpc(client, method, { authorization: `Bearer ${teamToken}` });
    assert.equal(denied.head['grpc-status'], '16');
    assert.equal(calls.length, 0);
    const metadata = { authorization: `Bearer ${teamToken}`, 'x-talon-blackbaud-session': session };
    const native = await rpc(client, method, metadata);
    assert.equal(native.trailers?.['grpc-status'], '0');
    assert.deepEqual(native.body, requestFrame);
    const web = await rpc(client, method, { ...metadata, origin, 'content-type': 'application/grpc-web+proto' });
    assert.equal(web.head['access-control-allow-origin'], origin);
    assert.deepEqual(web.body.subarray(0, 6), requestFrame);
    assert.equal(web.body[6], 128);
    assert.equal(web.body.subarray(11).toString(), 'grpc-status: 0\r\n');
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(call.path, method);
      assert.equal(call.authorization, authorizationHeader({ instanceId: 'fixture', blackbaudSession: session }));
      assert.equal(call.forwardedSession, undefined);
      assert.deepEqual(call.body, requestFrame);
    }
  } finally {
    client.destroy();
    for (const socket of gatewaySockets) socket.destroy();
    for (const connection of upstreamSessions) connection.destroy();
    await Promise.all([gateway, upstream].map((server) => new Promise((resolve) => server.close(resolve))));
  }
});
