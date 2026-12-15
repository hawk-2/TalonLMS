// The gateway's HTTP surface, separate from the gRPC wiring so it can be tested.
//
// Two modes. Local (no team token): loopback only, the student's login comes from this
// computer. Hosted (a team token is set): every call needs the token, each person's own
// Blackbaud session arrives in a header, and nothing about one person is kept for another.
import { createHash, timingSafeEqual } from 'node:crypto';

import { allowedRequest } from './map.mjs';

export const MAX_SIGNIN_BODY = 16 * 1024;
// A question carries the class records the tools read, so it is larger than a sign-in.
export const MAX_AI_BODY = 192 * 1024;
const SIGNIN_STEPS = new Set(['start', 'finish', 'renew']);
// A session is a short run of visible characters; anything else is refused before use.
const SESSION = /^[\x21-\x7e]{8,4096}$/;

/**
 * Constant-time check of `Authorization: Bearer <token>`. `teamToken` can be one code or a list,
 * so a new code can be accepted alongside the old one while phones update.
 */
export function teamAuthorized(authorization, teamToken) {
  const accepted = (Array.isArray(teamToken) ? teamToken : [teamToken]).filter(Boolean);
  if (!accepted.length || typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) {
    return false;
  }
  const digest = (value) => createHash('sha256').update(value).digest();
  const given = digest(authorization.slice('Bearer '.length));
  // Every code is compared, so the time taken doesn't say which one matched.
  return accepted.map((code) => timingSafeEqual(given, digest(code))).some(Boolean);
}

export function blackbaudSession(headers) {
  const value = headers['x-talon-blackbaud-session'];
  return typeof value === 'string' && SESSION.test(value) ? value : undefined;
}

/** `start`, `finish` or `renew` for `POST /api/blackbaud/signin/<step>`, else undefined. */
export function signInStep(method, url) {
  if (method !== 'POST') return undefined;
  const match = /^\/api\/blackbaud\/signin\/([a-z]+)$/.exec(url ?? '');
  return match && SIGNIN_STEPS.has(match[1]) ? match[1] : undefined;
}

/** At most `max` calls per window, for the routes that reach Blackbaud's sign-in. */
export function limiter({ max, windowMs, now = Date.now }) {
  let start = now();
  let count = 0;
  return () => {
    const current = now();
    if (current - start >= windowMs) {
      start = current;
      count = 0;
    }
    count += 1;
    return count <= max;
  };
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const KNOWN_ROUTES = new Set(['/healthz', '/api/snapshot', '/api/ai/chat']);

/** A fixed name for the request's path, so a log line can't carry anything a caller typed. */
export function routeName(url) {
  if (KNOWN_ROUTES.has(url)) return url;
  const step = /^\/api\/blackbaud\/signin\/(start|finish|renew)$/.exec(url ?? '');
  return step ? `/api/blackbaud/signin/${step[1]}` : 'other';
}

/**
 * `snapshot({ blackbaudSession })` returns the JSON body. `signIn(step, body)` returns
 * `{ status, text }` from the sign-in service.
 */
export function createHandler({
  teamToken,
  snapshot,
  signIn,
  ai,
  allowSignIn = limiter({ max: 30, windowMs: 60_000 }),
  // Called once per request with the method, a fixed route name, the status and the time taken.
  log,
}) {
  const hosted = Boolean(teamToken);
  return async (request, response) => {
    const started = Date.now();
    if (log) {
      response.on('finish', () =>
        log({ method: request.method, route: routeName(request.url), status: response.statusCode, ms: Date.now() - started }),
      );
    }
    const { host, origin, authorization } = request.headers;
    const send = (status, body) => {
      response.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        // Browsers get no cross-origin access to a hosted gateway; the app isn't a browser.
        ...(!hosted && origin ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}),
      });
      response.end(JSON.stringify(body));
    };

    if (request.method === 'GET' && request.url === '/healthz') return send(200, { ok: true });

    if (hosted) {
      if (!teamAuthorized(authorization, teamToken)) return send(401, { error: 'unauthorized' });
    } else if (!allowedRequest({ host, origin })) {
      response.writeHead(403).end();
      return undefined;
    }

    const step = signInStep(request.method, request.url);
    if (step) {
      if (!allowSignIn()) return send(429, { error: 'Too many sign-in attempts. Wait a minute.' });
      const body = await readBody(request, MAX_SIGNIN_BODY);
      if (body === undefined) return send(413, { error: 'too large' });
      try {
        const { status, text } = await signIn(step, body);
        response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return response.end(text);
      } catch {
        return send(502, { error: 'The sign-in service is unavailable.' });
      }
    }

    if (request.method === 'POST' && request.url === '/api/ai/chat') {
      if (!ai) return send(503, { error: 'The study helper is not set up yet.' });
      const body = await readBody(request, MAX_AI_BODY);
      if (body === undefined) return send(413, { error: 'too large' });
      try {
        const { status, text } = await ai(body, { deviceId: request.headers['x-talon-device'] });
        response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return response.end(text);
      } catch {
        return send(502, { error: 'The study helper is unavailable. Try again.' });
      }
    }

    if (request.method !== 'GET' || request.url !== '/api/snapshot') {
      return send(404, { error: 'not found' });
    }
    try {
      return send(200, await snapshot({ blackbaudSession: blackbaudSession(request.headers) }));
    } catch {
      return send(500, { error: 'gateway error' });
    }
  };
}
