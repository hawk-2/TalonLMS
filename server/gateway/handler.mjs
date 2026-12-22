// The gateway's HTTP surface, separate from the gRPC wiring so it can be tested.
//
// Two modes. Local (no team token): loopback only, the student's login comes from this
// computer. Hosted (a team token is set): every call needs the token, each person's own
// Blackbaud session arrives in a header, and nothing about one person is kept for another.
import { STUDENT_ROUTE } from './cloud-storage.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';

import { progressValues } from './assignment-operations.mjs';
import { allowedRequest } from './map.mjs';

export const MAX_SIGNIN_BODY = 16 * 1024;
// A question carries the class records the tools read, so it is larger than a sign-in.
export const MAX_AI_BODY = 192 * 1024;
// A focus request is a session or an assignment's instructions.
export const MAX_FOCUS_BODY = 64 * 1024;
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

const ASSIGNMENT_ROUTE = '/api/blackbaud/assignment';
// The bytes of one file a teacher attached. Nothing here opens or keeps it.
const FILE_ROUTE = '/api/blackbaud/file';
// Tells another Talon server which student a session belongs to.
const STUDENT_ID_ROUTE = '/api/student-id';
const KNOWN_ROUTES = new Set(['/healthz', '/readyz', '/api/snapshot', '/api/ai/chat', ASSIGNMENT_ROUTE, FILE_ROUTE, STUDENT_ROUTE, STUDENT_ID_ROUTE]);
/** The focus routes (docs/focus-api.md), each with the methods it takes. */
export const FOCUS_ROUTES = new Map([
  ['/v1/focus/profile', ['PUT']],
  ['/v1/focus/sessions', ['POST']],
  ['/v1/focus/current', ['GET', 'PUT']],
  ['/v1/focus/current/unlocks', ['POST']],
  ['/v1/leaderboard', ['GET']],
  ['/v1/difficulty', ['POST']],
  ['/v1/plan/event', ['POST']],
  ['/v1/survey', ['POST']],
  ['/v1/suggestion', ['POST']],
  ['/v1/report', ['POST']],
]);

/** The focus route at this URL, without its query string, else undefined. */
export function focusRoute(url) {
  const path = String(url ?? '').split('?')[0];
  return FOCUS_ROUTES.has(path) ? path : undefined;
}

/** A fixed name for the request's path, so a log line can't carry anything a caller typed. */
export function routeName(url) {
  if (KNOWN_ROUTES.has(url)) return url;
  const focus = focusRoute(url);
  if (focus) return focus;
  const step = /^\/api\/blackbaud\/signin\/(start|finish|renew)$/.exec(url ?? '');
  return step ? `/api/blackbaud/signin/${step[1]}` : 'other';
}

/**
 * `snapshot({ blackbaudSession })` returns the JSON body. `signIn(step, body)` returns
 * `{ status, text }` from the sign-in service. `focus(route, { method, query, body, student })`
 * returns `{ status, body }` for the focus routes.
 */
export function createHandler({
  teamToken,
  webOrigins = [],
  ready,
  snapshot,
  signIn,
  assignment,
  file,
  ai,
  focus,
  studentStore,
  currentStudent,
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
    const step = signInStep(request.method, request.url);
    const webSnapshot = request.url === '/api/snapshot';
    const webSignIn = Boolean(signInStep('POST', request.url));
    const webChat = request.url === '/api/ai/chat';
    const webAssignment = request.url === ASSIGNMENT_ROUTE || request.url === FILE_ROUTE;
    const webStudentData = request.url === STUDENT_ROUTE;
    // The browser extension reads the current session from one of these origins.
    const webFocus = focusRoute(request.url);
    const webRoute = hosted && (webSnapshot || webSignIn || webChat || webAssignment || webFocus || webStudentData);
    const webCors = webRoute
      ? {
          vary: 'origin',
          ...(webOrigins.includes(origin) ? { 'access-control-allow-origin': origin } : {}),
        }
      : {};
    const send = (status, body) => {
      response.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        ...webCors,
        ...(!hosted && origin ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}),
      });
      // A 204 has no body.
      response.end(status === 204 ? undefined : JSON.stringify(body));
    };

    if (request.method === 'GET' && request.url === '/healthz') return send(200, { ok: true });
    if (ready && request.method === 'GET' && request.url === '/readyz') {
      const ok = await ready();
      return send(ok ? 200 : 503, { ok });
    }

    if (webRoute && request.method === 'OPTIONS') {
      if (!webOrigins.includes(origin)) return send(403, { error: 'origin not allowed' });
      response.writeHead(204, {
        ...webCors,
        'access-control-allow-methods': webStudentData ? 'GET, PUT' : webSnapshot ? 'GET' : webFocus ? FOCUS_ROUTES.get(webFocus).join(', ') : 'POST',
        'access-control-allow-headers': webSnapshot
          ? 'authorization, x-talon-blackbaud-session'
          : webChat ? 'authorization, content-type, x-talon-device'
          : webAssignment || webStudentData ? 'authorization, content-type, x-talon-blackbaud-session'
          : webFocus ? 'authorization, content-type, x-talon-student'
          : 'authorization, content-type',
      });
      return response.end();
    }

    if (hosted) {
      if (!teamAuthorized(authorization, teamToken)) return send(401, { error: 'unauthorized' });
    } else if (!allowedRequest({ host, origin })) {
      response.writeHead(403).end();
      return undefined;
    }

    if (request.method === 'GET' && request.url === STUDENT_ID_ROUTE) {
      if (!hosted || !currentStudent) return send(404, { error: 'not found' });
      const session = blackbaudSession(request.headers);
      if (!session) return send(401, { error: 'Sign in to Blackbaud first.' });
      try {
        const student = await currentStudent(session);
        return student ? send(200, { student }) : send(401, { error: 'Sign in to Blackbaud again.' });
      } catch {
        return send(503, { error: 'The school service is unavailable.' });
      }
    }

    if (webStudentData && ['GET', 'PUT'].includes(request.method)) {
      if (!hosted || !studentStore || !currentStudent) return send(404, { error: 'Cloud backup is unavailable.' });
      const session = blackbaudSession(request.headers);
      if (!session) return send(401, { error: 'Sign in to Blackbaud first.' });
      try {
        let local;
        if (request.method === 'PUT') {
          const body = await readBody(request, 256 * 1024);
          if (body === undefined) return send(413, { error: 'too large' });
          let input;
          try {
            input = JSON.parse(body);
          } catch {
            return send(400, { error: 'Invalid JSON.' });
          }
          if (!Array.isArray(input?.liveBlocks) || !Array.isArray(input.seen) ||
              !input.estimates || typeof input.estimates !== 'object' || Array.isArray(input.estimates)) {
            return send(400, { error: 'Invalid local backup.' });
          }
          local = { liveBlocks: input.liveBlocks, estimates: input.estimates, seen: input.seen };
        }
        const student = await currentStudent(session);
        if (!student) return send(401, { error: 'Sign in to Blackbaud again.' });
        if (local) {
          await studentStore.save(student, 'local', local, new Date(started));
          return send(200, { ok: true });
        }
        const [assignments, backup] = await Promise.all([
          studentStore.read(student, 'assignments'),
          studentStore.read(student, 'local'),
        ]);
        return send(200, { assignments, local: backup });
      } catch {
        return send(503, { error: 'Cloud backup is unavailable.' });
      }
    }

    if (step) {
      if (!allowSignIn()) return send(429, { error: 'Too many sign-in attempts. Wait a minute.' });
      const body = await readBody(request, MAX_SIGNIN_BODY);
      if (body === undefined) return send(413, { error: 'too large' });
      try {
        const { status, text } = await signIn(step, body);
        response.writeHead(status, { ...webCors, 'content-type': 'application/json', 'cache-control': 'no-store' });
        return response.end(text);
      } catch {
        return send(502, { error: 'The sign-in service is unavailable.' });
      }
    }

    if (request.method === 'POST' && request.url === ASSIGNMENT_ROUTE && assignment) {
      if (hosted) {
        const session = blackbaudSession(request.headers);
        if (!session) return send(401, { error: 'Sign in to Blackbaud first.' });
        var sessionForAssignment = session;
      } else {
        // Local mode is loopback-only (enforced above). Use the computer's saved login.
        var sessionForAssignment = undefined;
      }
      const body = await readBody(request, 1024);
      if (body === undefined) return send(413, { error: 'too large' });
      let input;
      try {
        input = JSON.parse(body);
      } catch {
        return send(400, { error: 'Invalid assignment request.' });
      }
      const hasExpected = input && Object.hasOwn(input, 'expectedProgress');
      if (!input || typeof input.id !== 'string' || !/^corvus:[A-Za-z0-9_.-]{1,100}$/.test(input.id) ||
          (input.progress !== undefined && (typeof input.progress !== 'string' || !Object.hasOwn(progressValues, input.progress))) ||
          (hasExpected && (typeof input.expectedProgress !== 'string' || !Object.hasOwn(progressValues, input.expectedProgress)))) {
        return send(400, { error: 'Invalid assignment or progress.' });
      }
      if (hasExpected && input.progress === undefined) {
        return send(400, { error: 'expectedProgress requires a progress change.' });
      }
      try {
        const result = await assignment(
          { id: input.id, progress: input.progress, ...(hasExpected ? { expectedProgress: input.expectedProgress } : {}) },
          sessionForAssignment,
        );
        return send(result.status, result.body);
      } catch {
        return send(502, { error: 'The assignment service is unavailable.' });
      }
    }

    if (request.method === 'POST' && request.url === FILE_ROUTE && file) {
      const session = hosted ? blackbaudSession(request.headers) : undefined;
      if (hosted && !session) return send(401, { error: 'Sign in to Blackbaud first.' });
      const body = await readBody(request, 1024);
      if (body === undefined) return send(413, { error: 'too large' });
      let id;
      try {
        id = JSON.parse(body)?.id;
      } catch {
        // Refused below.
      }
      if (typeof id !== 'string' || !/^[\w.:-]{1,100}$/.test(id)) return send(400, { error: 'Invalid file.' });
      try {
        const result = await file(id, session);
        if (!result.bytes) return send(result.status, result.body);
        response.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-disposition': 'attachment',
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-store',
          ...webCors,
          ...(!hosted && origin ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}),
        });
        return response.end(result.bytes);
      } catch {
        return send(502, { error: 'The file service is unavailable.' });
      }
    }

    if (request.method === 'POST' && request.url === '/api/ai/chat') {
      if (!ai) return send(503, { error: 'The study helper is not set up yet.' });
      const body = await readBody(request, MAX_AI_BODY);
      if (body === undefined) return send(413, { error: 'too large' });
      try {
        const { status, text } = await ai(body, { deviceId: request.headers['x-talon-device'] });
        response.writeHead(status, { ...webCors, 'content-type': 'application/json', 'cache-control': 'no-store' });
        return response.end(text);
      } catch {
        return send(502, { error: 'The study helper is unavailable. Try again.' });
      }
    }

    const focusPath = focusRoute(request.url);
    if (focusPath) {
      if (!focus) return send(503, { error: 'Focus is not set up yet.' });
      let body;
      if (request.method === 'POST' || request.method === 'PUT') {
        body = await readBody(request, MAX_FOCUS_BODY);
        if (body === undefined) return send(413, { error: 'too large' });
      }
      try {
        const { status, body: reply } = await focus(focusPath, {
          method: request.method,
          query: request.url.slice(focusPath.length + 1),
          body,
          student: request.headers['x-talon-student'],
        });
        return send(status, reply);
      } catch {
        return send(500, { error: 'The focus service is unavailable. Try again.' });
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
