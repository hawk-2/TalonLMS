import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { test } from 'node:test';

import {
  blackbaudSession,
  createHandler,
  limiter,
  routeName,
  signInStep,
  teamAuthorized,
} from './handler.mjs';

const TOKEN = 'team-token-with-enough-length-0123456789';

async function serve(options) {
  const server = createServer(createHandler(options));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('the team token is checked in full and never by prefix', () => {
  assert.equal(teamAuthorized(`Bearer ${TOKEN}`, TOKEN), true);
  assert.equal(teamAuthorized(`Bearer ${TOKEN}x`, TOKEN), false);
  assert.equal(teamAuthorized(`Bearer ${TOKEN.slice(0, -1)}`, TOKEN), false);
  assert.equal(teamAuthorized(TOKEN, TOKEN), false, 'needs the Bearer scheme');
  assert.equal(teamAuthorized(undefined, TOKEN), false);
  assert.equal(teamAuthorized('Bearer anything', undefined), false, 'no token configured means no access');
  assert.equal(teamAuthorized('Bearer ', ''), false);
});

test('a list of codes accepts each one, and nothing else', () => {
  const both = [TOKEN, 'the-second-team-code-0123456789ab'];
  assert.equal(teamAuthorized(`Bearer ${TOKEN}`, both), true);
  assert.equal(teamAuthorized('Bearer the-second-team-code-0123456789ab', both), true);
  assert.equal(teamAuthorized('Bearer the-second-team-code-0123456789a', both), false);
  assert.equal(teamAuthorized(`Bearer ${TOKEN}`, [TOKEN]), true);
  assert.equal(teamAuthorized(`Bearer ${TOKEN}`, []), false, 'no codes configured means no access');
  assert.equal(teamAuthorized(`Bearer ${TOKEN}`, ['', undefined]), false);
});

test('hosted: either of two codes opens the service while a new code replaces an old one', async () => {
  const second = 'the-second-team-code-0123456789ab';
  const server = await serve({ teamToken: [TOKEN, second], snapshot: async () => ({ ok: 1 }), signIn: async () => ({}) });
  try {
    for (const code of [TOKEN, second]) {
      const response = await fetch(`${server.base}/api/snapshot`, { headers: { authorization: `Bearer ${code}` } });
      assert.equal(response.status, 200);
    }
    assert.equal((await fetch(`${server.base}/api/snapshot`, { headers: { authorization: 'Bearer old-retired-code-0123456789abcd' } })).status, 401);
  } finally {
    await server.close();
  }
});

test('only visible, reasonably short sessions are accepted', () => {
  assert.equal(blackbaudSession({ 'x-talon-blackbaud-session': 'abcDEF123%2B_-' }), 'abcDEF123%2B_-');
  for (const bad of ['', 'short', 'has space in it', 'new\nline-value', 'é'.repeat(20), 'a'.repeat(4097)]) {
    assert.equal(blackbaudSession({ 'x-talon-blackbaud-session': bad }), undefined, JSON.stringify(bad));
  }
  assert.equal(blackbaudSession({}), undefined);
});

test('only the three sign-in steps, by POST, are routed', () => {
  assert.equal(signInStep('POST', '/api/blackbaud/signin/start'), 'start');
  assert.equal(signInStep('POST', '/api/blackbaud/signin/finish'), 'finish');
  assert.equal(signInStep('POST', '/api/blackbaud/signin/renew'), 'renew');
  assert.equal(signInStep('GET', '/api/blackbaud/signin/start'), undefined);
  assert.equal(signInStep('POST', '/api/blackbaud/signin/other'), undefined);
  assert.equal(signInStep('POST', '/api/blackbaud/signin/start/../x'), undefined);
  assert.equal(signInStep('POST', '/api/blackbaud/signin/start?x=1'), undefined);
});

test('the limiter allows a burst, refuses the excess, and resets after the window', () => {
  let time = 0;
  const allow = limiter({ max: 2, windowMs: 1000, now: () => time });
  assert.deepEqual([allow(), allow(), allow()], [true, true, false]);
  time = 1001;
  assert.equal(allow(), true);
});

test('hosted: no token, no data, and the health check stays open', async () => {
  const server = await serve({ teamToken: TOKEN, snapshot: async () => ({ secret: 'records' }), signIn: async () => ({}) });
  try {
    for (const headers of [{}, { authorization: 'Bearer wrong' }]) {
      const response = await fetch(`${server.base}/api/snapshot`, { headers });
      assert.equal(response.status, 401);
      assert.ok(!(await response.text()).includes('records'));
    }
    assert.equal((await fetch(`${server.base}/healthz`)).status, 200);
    const ok = await fetch(`${server.base}/api/snapshot`, { headers: { authorization: `Bearer ${TOKEN}` } });
    assert.deepEqual(await ok.json(), { secret: 'records' });
    assert.equal(ok.headers.get('access-control-allow-origin'), null);
  } finally {
    await server.close();
  }
});

test('hosted: each request gets only its own session, and nothing carries over', async () => {
  const seen = [];
  const server = await serve({
    teamToken: TOKEN,
    snapshot: async ({ blackbaudSession: session }) => {
      seen.push(session);
      return { who: session ?? 'nobody' };
    },
    signIn: async () => ({}),
  });
  try {
    const get = (extra) =>
      fetch(`${server.base}/api/snapshot`, { headers: { authorization: `Bearer ${TOKEN}`, ...extra } }).then((r) => r.json());
    assert.deepEqual(await get({ 'x-talon-blackbaud-session': 'session-of-ada-0001' }), { who: 'session-of-ada-0001' });
    assert.deepEqual(await get({ 'x-talon-blackbaud-session': 'session-of-grace-02' }), { who: 'session-of-grace-02' });
    assert.deepEqual(await get({}), { who: 'nobody' });
    assert.deepEqual(await get({ 'x-talon-blackbaud-session': 'bad value with spaces' }), { who: 'nobody' });
  } finally {
    await server.close();
  }
});

test('sign-in calls are forwarded with their body and answered with the service reply', async () => {
  const calls = [];
  const server = await serve({
    teamToken: TOKEN,
    snapshot: async () => ({}),
    signIn: async (step, body) => {
      calls.push([step, body]);
      return { status: step === 'renew' ? 401 : 200, text: JSON.stringify({ step }) };
    },
  });
  try {
    const post = (step, body) =>
      fetch(`${server.base}/api/blackbaud/signin/${step}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
        body,
      });
    const start = await post('start', '{"username":"ada"}');
    assert.equal(start.status, 200);
    assert.deepEqual(await start.json(), { step: 'start' });
    assert.equal((await post('renew', '{}')).status, 401);
    assert.deepEqual(calls, [['start', '{"username":"ada"}'], ['renew', '{}']]);

    const noToken = await fetch(`${server.base}/api/blackbaud/signin/start`, { method: 'POST', body: '{}' });
    assert.equal(noToken.status, 401);
    assert.equal(calls.length, 2, 'an unauthorised call never reaches the sign-in service');

    assert.equal((await post('start', 'x'.repeat(20_000))).status, 413);
  } finally {
    await server.close();
  }
});

test('a failing sign-in service gives a fixed 502, and the limiter gives a 429', async () => {
  const server = await serve({
    teamToken: TOKEN,
    snapshot: async () => ({}),
    signIn: async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:50061 with private detail');
    },
    allowSignIn: limiter({ max: 1, windowMs: 60_000 }),
  });
  try {
    const post = () =>
      fetch(`${server.base}/api/blackbaud/signin/start`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TOKEN}` },
        body: '{}',
      });
    const first = await post();
    assert.equal(first.status, 502);
    assert.ok(!(await first.text()).includes('private detail'));
    assert.equal((await post()).status, 429);
  } finally {
    await server.close();
  }
});

test('local mode keeps the loopback rules and needs no token', async () => {
  const server = await serve({ snapshot: async () => ({ ok: 1 }), signIn: async () => ({}) });
  try {
    assert.deepEqual(await (await fetch(`${server.base}/api/snapshot`)).json(), { ok: 1 });
    // fetch won't send a forged Host header, so use a raw request.
    const status = await new Promise((resolve, reject) => {
      const url = new URL(server.base);
      request({ host: url.hostname, port: url.port, path: '/api/snapshot', headers: { host: 'evil.example' } }, (reply) => {
        reply.resume();
        resolve(reply.statusCode);
      }).on('error', reject).end();
    });
    assert.equal(status, 403);
  } finally {
    await server.close();
  }
});

test('each request is logged with a fixed route name and nothing a caller typed', async () => {
  const lines = [];
  const server = await serve({
    teamToken: TOKEN,
    snapshot: async () => ({}),
    signIn: async () => ({ status: 200, text: '{}' }),
    log: (entry) => lines.push(entry),
  });
  try {
    const auth = { authorization: `Bearer ${TOKEN}` };
    await fetch(`${server.base}/healthz`);
    await fetch(`${server.base}/api/snapshot`, { headers: { ...auth, 'x-talon-blackbaud-session': 'secret-session-value-1234' } });
    await fetch(`${server.base}/api/snapshot`);
    await fetch(`${server.base}/api/blackbaud/signin/start`, { method: 'POST', headers: auth, body: '{"username":"private-name"}' });
    await fetch(`${server.base}/somewhere/odd?token=abc`, { headers: auth });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(lines.map((l) => [l.method, l.route, l.status]), [
      ['GET', '/healthz', 200],
      ['GET', '/api/snapshot', 200],
      ['GET', '/api/snapshot', 401],
      ['POST', '/api/blackbaud/signin/start', 200],
      ['GET', 'other', 404],
    ]);
    const text = JSON.stringify(lines);
    assert.ok(!text.includes('secret-session') && !text.includes('private-name') && !text.includes('abc') && !text.includes(TOKEN));
    assert.ok(lines.every((l) => Number.isInteger(l.ms)));
  } finally {
    await server.close();
  }
  assert.equal(routeName(undefined), 'other');
  assert.equal(routeName('/api/blackbaud/signin/other'), 'other');
});

test('hosted: configured browsers can preflight workspace requests without bypassing authentication', async () => {
  const origin = 'https://talon.example';
  const server = await serve({
    teamToken: TOKEN,
    webOrigins: [origin],
    snapshot: async () => ({}),
    signIn: async () => ({ status: 200, text: '{}' }),
    ai: async () => ({ status: 200, text: '{}' }),
  });
  try {
    for (const [path, method, headers] of [
      ['/api/blackbaud/signin/start', 'POST', 'authorization, content-type'],
      ['/api/snapshot', 'GET', 'authorization, x-talon-blackbaud-session'],
      ['/api/ai/chat', 'POST', 'authorization, content-type, x-talon-device'],
    ]) {
      const url = server.base + path;
      const preflight = await fetch(url, {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': method, 'access-control-request-headers': headers },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
      assert.equal(preflight.headers.get('access-control-allow-methods'), method);
      assert.equal(preflight.headers.get('access-control-allow-headers'), headers);
      const unauthorized = await fetch(url, { method, headers: { origin } });
      assert.equal(unauthorized.status, 401);
      assert.equal(unauthorized.headers.get('access-control-allow-origin'), origin);
      const authenticated = await fetch(url, { method, headers: { origin, authorization: `Bearer ${TOKEN}` } });
      assert.equal(authenticated.status, 200);
      assert.equal(authenticated.headers.get('access-control-allow-origin'), origin);
      const unknownOrigin = await fetch(url, { method: 'OPTIONS', headers: { origin: 'https://other.example' } });
      assert.equal(unknownOrigin.status, 403);
      assert.equal(unknownOrigin.headers.get('access-control-allow-origin'), null);
    }
  } finally {
    await server.close();
  }
});

test('local cloud backups use the Blackbaud identity rather than a supplied student ID', async () => {
  const local = new Map();
  const server = await serve({
    teamToken: TOKEN,
    currentStudent: async (session) => new Map([['alice-session', 'alice'], ['bob-session', 'bob']]).get(session),
    studentStore: {
      read: async (student, document) => document === 'local' ? local.get(student) ?? null : null,
      save: async (student, document, backup) => local.set(student, backup),
    },
  });
  const backup = { liveBlocks: [], estimates: { assignment: 20 }, seen: [] };
  const request = (session, body) => fetch(`${server.base}/api/student-data`, {
    method: body ? 'PUT' : 'GET',
    headers: { authorization: `Bearer ${TOKEN}`, 'x-talon-blackbaud-session': session },
    body: body && JSON.stringify(body),
  });
  try {
    assert.equal((await request('unverified-session', backup)).status, 401);
    assert.equal((await request('alice-session', { ...backup, student: 'bob' })).status, 200);
    assert.deepEqual((await (await request('alice-session')).json()).local, backup);
    assert.equal((await (await request('bob-session')).json()).local, null);
  } finally {
    await server.close();
  }
});

test('readiness checks both listeners, shares probes and recovers independently of liveness', async () => {
  const { readiness } = await import('./readiness.mjs');
  let now = 0;
  let calls = 0;
  const ready = readiness(['corvus', 'signin'], async name => {
    calls++;
    return name === 'corvus' || now >= 2000;
  }, () => now);
  const { base, close } = await serve({ teamToken: TOKEN, ready });
  try {
    assert.equal((await fetch(base + '/healthz')).status, 200);
    assert.equal(calls, 0);
    for (const reply of await Promise.all([fetch(base + '/readyz'), fetch(base + '/readyz')])) {
      assert.equal(reply.status, 503);
      assert.deepEqual(await reply.json(), { ok: false });
    }
    assert.equal(calls, 2);
    now = 2000;
    assert.equal((await fetch(base + '/readyz')).status, 200);
    assert.equal(calls, 4);
  } finally {
    await close();
  }
});

test('a session is matched to its student, and a lapsed one is refused', async () => {
  const server = await serve({
    teamToken: TOKEN,
    currentStudent: async (session) => {
      if (session === 'broken-session') throw new Error('down');
      return session === 'alice-session' ? 'alice' : undefined;
    },
  });
  const ask = (session) => fetch(`${server.base}/api/student-id`, {
    headers: { authorization: `Bearer ${TOKEN}`, ...(session ? { 'x-talon-blackbaud-session': session } : {}) },
  });
  try {
    assert.deepEqual(await (await ask('alice-session')).json(), { student: 'alice' });
    assert.equal((await ask('lapsed-session')).status, 401);
    assert.equal((await ask()).status, 401);
    assert.equal((await ask('broken-session')).status, 503);
  } finally {
    await server.close();
  }
});

test('hosted: one attached file is passed on as plain bytes, only with a session and a real id', async () => {
  const asked = [];
  const bytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 255]);
  const server = await serve({
    teamToken: TOKEN,
    file: async (...input) => {
      asked.push(input);
      return input[0] === '501:9' ? { status: 404, body: { error: 'gone' } } : { status: 200, bytes };
    },
  });
  const ask = (body, session = 'student-session') =>
    fetch(`${server.base}/api/blackbaud/file`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, ...(session ? { 'x-talon-blackbaud-session': session } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  try {
    const good = await ask({ id: '501:1' });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('content-type'), 'application/octet-stream');
    assert.equal(good.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Buffer.from(await good.arrayBuffer()), bytes);
    assert.equal((await ask({ id: '501:9' })).status, 404);
    assert.equal((await ask({ id: '501:1' }, '')).status, 401);
    for (const bad of ['{', 'null', { id: 'https://example.com/a.pdf' }, { id: 5 }]) assert.equal((await ask(bad)).status, 400);
    assert.deepEqual(asked, [['501:1', 'student-session'], ['501:9', 'student-session']]);
  } finally {
    await server.close();
  }
});
