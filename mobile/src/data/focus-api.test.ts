import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import {
  estimateDifficulty,
  fetchExtensionUnlocks,
  getCurrentSession,
  getLeaderboard,
  parsePlanEvent,
  postSession,
  postSurvey,
  putProfile,
  setCurrentSession,
  type FocusApiConfig,
} from './focus-api.ts';
import type { FocusSession, SessionSummary, SurveyBody } from './focus-types.ts';
import type { Assignment } from './types.ts';

type Call = { url: string; init: RequestInit };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const empty = () => new Response(null, { status: 204 });

function setup(reply: Response | Error | ((call: Call) => Promise<Response>), gateway = 'https://talon.example') {
  const calls: Call[] = [];
  const fetchFn = async (url: unknown, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    if (typeof reply === 'function') return reply(call);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const config: FocusApiConfig = { gateway, teamCode: 'TEAM', studentId: 'install-1', fetch: fetchFn as typeof fetch };
  return { config, calls };
}

const headersOf = (call: Call) => new Headers(call.init.headers);
const bodyOf = (call: Call) => JSON.parse(String(call.init.body));

const summary: SessionSummary = {
  id: 's1',
  assignmentId: 'a1',
  course: 'Chemistry',
  date: '2026-12-15',
  difficulty: 6,
  t0: 40,
  focusedMinutes: 35,
  wastedMinutes: 10,
  unlockCount: 1,
  unlockMinutes: 10,
  endReason: 'done',
  startedAt: 1000,
  endedAt: 5000,
};
const session: FocusSession = {
  id: 's1',
  assignmentId: 'a1',
  title: 'Lab report',
  course: 'Chemistry',
  difficulty: 6,
  startedAt: 1000,
  unlocks: [],
  pauses: [],
};
const assignment: Assignment = {
  id: 'a1',
  title: 'Lab report',
  course: 'Chemistry',
  source: 'Blackbaud',
  status: 'open',
  points: 50,
  instructions: 'Write up the titration.',
  resources: ['https://example.com/rubric'],
  url: 'https://school.example/a1',
};

test('every call sends the team code, the student ID and a JSON content type', async () => {
  const { config, calls } = setup(empty());
  await postSession(config, summary, 'Ada', 'mock');
  const headers = headersOf(calls[0]);
  assert.equal(headers.get('authorization'), 'Bearer TEAM');
  assert.equal(headers.get('x-talon-student'), 'install-1');
  assert.equal(headers.get('content-type'), 'application/json');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('putProfile puts the display name with the usual headers', async () => {
  const { config, calls } = setup(empty());
  await putProfile(config, 'Ada');
  assert.equal(calls[0].url, 'https://talon.example/v1/focus/profile');
  assert.equal(calls[0].init.method, 'PUT');
  assert.deepEqual(bodyOf(calls[0]), { displayName: 'Ada' });
  assert.equal(calls[0].init.signal instanceof AbortSignal, true);
});

test('postSession posts the summary, name and group', async () => {
  const { config, calls } = setup(empty());
  await postSession(config, summary, 'Ada', 'mock');
  assert.equal(calls[0].url, 'https://talon.example/v1/focus/sessions');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(bodyOf(calls[0]), { summary, displayName: 'Ada', group: 'mock' });
});

test('a trailing slash on the gateway does not double up', async () => {
  const { config, calls } = setup(empty(), 'https://talon.example/');
  await postSession(config, summary, 'Ada', 'mock');
  assert.equal(calls[0].url, 'https://talon.example/v1/focus/sessions');
});

test('setCurrentSession puts the session, or null to clear it', async () => {
  const { config, calls } = setup(() => Promise.resolve(empty()));
  await setCurrentSession(config, session);
  await setCurrentSession(config, null);
  assert.equal(calls[0].url, 'https://talon.example/v1/focus/current');
  assert.equal(calls[0].init.method, 'PUT');
  assert.deepEqual(bodyOf(calls[0]), { session });
  assert.deepEqual(bodyOf(calls[1]), { session: null });
});

const board = {
  group: 'mock',
  date: '2026-12-15',
  formulasPending: true,
  rows: [
    { rank: 1, name: 'Ada', rating: null, focusPercent: null, minutesWorked: 95, streak: 3, qualifies: true, isMe: true },
    { rank: 2, name: 'Grace', rating: null, focusPercent: null, minutesWorked: 20, streak: 0, qualifies: false },
  ],
};

test('getLeaderboard encodes the group and date and returns the board', async () => {
  const { config, calls } = setup(json(200, board));
  const result = await getLeaderboard(config, 'study & chill/ok?', '2026-12-15');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.body, undefined);
  assert.equal(
    calls[0].url,
    'https://talon.example/v1/leaderboard?group=study%20%26%20chill%2Fok%3F&date=2026-12-15',
  );
  assert.deepEqual(result, board);
});

test('getLeaderboard rejects replies that are not a leaderboard', async () => {
  for (const bad of [
    { ...board, rows: 'nope' },
    { ...board, rows: undefined },
    { ...board, formulasPending: 'yes' },
    { ...board, group: 5 },
    { ...board, rows: [{ ...board.rows[0], rank: '1' }] },
    { ...board, rows: [null] },
    [],
    'garbage',
    null,
  ]) {
    const { config } = setup(json(200, bad));
    await assert.rejects(getLeaderboard(config, 'mock', '2026-12-15'), /unexpected answer/, JSON.stringify(bad));
  }
});

test('estimateDifficulty sends only the fields the route reads', async () => {
  const reply = { assignmentId: 'a1', difficulty: 7, minutes: 80, reason: 'Long write-up.', fallback: false };
  const { config, calls } = setup(json(200, reply));
  assert.deepEqual(await estimateDifficulty(config, assignment), reply);
  assert.equal(calls[0].url, 'https://talon.example/v1/difficulty');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(bodyOf(calls[0]), {
    assignment: {
      id: 'a1',
      title: 'Lab report',
      course: 'Chemistry',
      instructions: 'Write up the titration.',
      resources: ['https://example.com/rubric'],
    },
  });
});

test('estimateDifficulty accepts a decimal difficulty with complexity and volume', async () => {
  const reply = { assignmentId: 'a1', difficulty: 6.4, minutes: 61, complexity: 7, volume: 5, reason: 'x', fallback: false, version: 2 };
  const { config } = setup(json(200, reply));
  assert.deepEqual(await estimateDifficulty(config, assignment), reply);
});

test('estimateDifficulty works without complexity and volume', async () => {
  const reply = { assignmentId: 'a1', difficulty: 6.4, minutes: 61, reason: 'x', fallback: false };
  const { config } = setup(json(200, reply));
  const result = await estimateDifficulty(config, assignment);
  assert.equal(result.difficulty, 6.4);
  assert.equal('complexity' in result, false);
  assert.equal('volume' in result, false);
});

test('estimateDifficulty leaves out instructions and resources that are absent', async () => {
  const reply = { assignmentId: 'a2', difficulty: 5, minutes: 45, reason: 'No details.', fallback: true };
  const { config, calls } = setup(json(200, reply));
  const result = await estimateDifficulty(config, { id: 'a2', title: 'Quiz', course: 'Art', source: 'Blackbaud', status: 'open' });
  assert.equal(result.fallback, true);
  assert.deepEqual(bodyOf(calls[0]), { assignment: { id: 'a2', title: 'Quiz', course: 'Art' } });
});

test('estimateDifficulty rejects a malformed estimate', async () => {
  const ok = { assignmentId: 'a1', difficulty: 7, minutes: 80, reason: 'x', fallback: false };
  for (const bad of [{ ...ok, difficulty: 11 }, { ...ok, difficulty: '7' }, { ...ok, fallback: undefined }, { ...ok, reason: 3 }, { ...ok, complexity: 0 }, { ...ok, complexity: 6.5 }, { ...ok, volume: 11 }, { ...ok, volume: '4' }, { ...ok, version: '2' }, { ...ok, version: 0 }, {}]) {
    const { config } = setup(json(200, bad));
    await assert.rejects(estimateDifficulty(config, assignment), /unexpected answer/, JSON.stringify(bad));
  }
});

test('parsePlanEvent sends the text with the date and time and returns each kind of event', async () => {
  const events = [
    { type: 'break', minutes: 60, label: 'dinner' },
    { type: 'protect', start: '18:00', end: '19:00', label: 'Practice' },
    { type: 'skip', assignmentId: 'a1' },
    { type: 'cap', minutes: 90 },
  ];
  for (const event of events) {
    const reply = { event, explanation: 'Done.' };
    const { config, calls } = setup(json(200, reply));
    const result = await parsePlanEvent(config, 'going to dinner for an hour', { date: '2026-12-15', now: '17:30' });
    assert.deepEqual(result, reply);
    assert.equal(calls[0].url, 'https://talon.example/v1/plan/event');
    assert.deepEqual(bodyOf(calls[0]), { text: 'going to dinner for an hour', date: '2026-12-15', now: '17:30' });
  }
});

test('parsePlanEvent passes a null event through and rejects an invalid one', async () => {
  const { config } = setup(json(200, { event: null, explanation: 'I could not tell what to change.' }));
  assert.deepEqual(await parsePlanEvent(config, 'hmm', { date: '2026-12-15', now: '17:30' }), {
    event: null,
    explanation: 'I could not tell what to change.',
  });
  for (const bad of [
    { event: { type: 'nap', minutes: 5 }, explanation: 'x' },
    { event: { type: 'break' }, explanation: 'x' },
    { event: 'break', explanation: 'x' },
    { explanation: 'x' },
    { event: null },
  ]) {
    const { config: c } = setup(json(200, bad));
    await assert.rejects(parsePlanEvent(c, 'x', { date: '2026-12-15', now: '17:30' }), /unexpected answer/, JSON.stringify(bad));
  }
});

test('an error reply throws the server message', async () => {
  const { config } = setup(json(400, { error: 'group is required' }));
  await assert.rejects(getLeaderboard(config, '', '2026-12-15'), { message: 'group is required' });
  const unauthorized = setup(json(401, { error: 'unauthorized' }));
  await assert.rejects(postSession(unauthorized.config, summary, 'Ada', 'mock'), { message: 'unauthorized' });
});

test('an error reply without a message throws a plain one with the status', async () => {
  for (const reply of [new Response('<html>bad gateway</html>', { status: 502 }), json(500, {}), json(503, { error: '' })]) {
    const { config } = setup(reply);
    await assert.rejects(setCurrentSession(config, null), /answered (502|500|503)/);
  }
});

test('a connection failure throws a plain message', async () => {
  const { config } = setup(new TypeError('Network request failed'));
  await assert.rejects(postSession(config, summary, 'Ada', 'mock'), /could not reach/);
});

test('a non-JSON success reply is rejected where a body is expected', async () => {
  const { config } = setup(new Response('<html>', { status: 200 }));
  await assert.rejects(getLeaderboard(config, 'mock', '2026-12-15'), /unexpected answer/);
});

test('a call that gets no answer in 10 seconds is aborted', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let signal: AbortSignal | undefined;
    const { config } = setup(
      (call) =>
        new Promise<Response>((_, reject) => {
          signal = call.init.signal as AbortSignal;
          signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const pending = assert.rejects(getLeaderboard(config, 'mock', '2026-12-15'), /took too long/);
    await Promise.resolve();
    mock.timers.tick(9_999);
    assert.equal(signal?.aborted, false);
    mock.timers.tick(1);
    assert.equal(signal?.aborted, true);
    await pending;
  } finally {
    mock.timers.reset();
  }
});

test('the timeout is cleared once a call finishes', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let signal: AbortSignal | undefined;
    const { config } = setup((call) => {
      signal = call.init.signal as AbortSignal;
      return Promise.resolve(empty());
    });
    await postSession(config, summary, 'Ada', 'mock');
    mock.timers.tick(20_000);
    assert.equal(signal?.aborted, false);
  } finally {
    mock.timers.reset();
  }
});

test('getCurrentSession reads the running session and its laptop unlocks', async () => {
  const { config, calls } = setup(
    json(200, {
      session: {
        ...session,
        extensionUnlocks: [
          { id: 'x1', minutes: 10, startedAt: 2000 },
          { id: '', minutes: 5, startedAt: 3000 },
          { id: 'x2', minutes: 0, startedAt: 3000 },
          { minutes: 5 },
        ],
      },
    }),
  );
  const current = await getCurrentSession(config);
  assert.equal(calls[0].url, 'https://talon.example/v1/focus/current');
  assert.equal(calls[0].init.method, 'GET');
  assert.deepEqual(current, { id: 's1', extensionUnlocks: [{ id: 'x1', minutes: 10, startedAt: 2000 }] });
});

test('getCurrentSession handles no session, a missing list and a bad body', async () => {
  assert.equal(await getCurrentSession(setup(json(200, { session: null })).config), null);
  assert.deepEqual(await getCurrentSession(setup(json(200, { session })).config), { id: 's1', extensionUnlocks: [] });
  await assert.rejects(getCurrentSession(setup(json(200, { nope: 1 })).config), /unexpected/);
  await assert.rejects(getCurrentSession(setup(json(200, { session: { id: 's1', extensionUnlocks: 'x' } })).config), /unexpected/);
});

test('fetchExtensionUnlocks only returns unlocks for the matching session and ignores failures', async () => {
  const body = { session: { ...session, extensionUnlocks: [{ id: 'x1', minutes: 10, startedAt: 2000 }] } };
  assert.equal((await fetchExtensionUnlocks(setup(json(200, body)).config, 's1')).length, 1);
  assert.deepEqual(await fetchExtensionUnlocks(setup(json(200, body)).config, 'other'), []);
  assert.deepEqual(await fetchExtensionUnlocks(setup(json(200, { session: null })).config, 's1'), []);
  assert.deepEqual(await fetchExtensionUnlocks(setup(json(500, { error: 'down' })).config, 's1'), []);
  assert.deepEqual(await fetchExtensionUnlocks(setup(new Error('offline')).config, 's1'), []);
});

test('fetchExtensionUnlocks gives up after a short timeout', async () => {
  const hang = (call: Call) =>
    new Promise<Response>((_, reject) => {
      (call.init.signal as AbortSignal).addEventListener('abort', () => reject(new Error('aborted')));
    });
  const { config } = setup(hang);
  const started = Date.now();
  assert.deepEqual(await fetchExtensionUnlocks(config, 's1'), []);
  assert.ok(Date.now() - started < 5000);
});

const survey: SurveyBody = {
  cycle: '2026-12-15',
  displayName: 'Ada',
  answers: {
    sessions: '2-3',
    estimate: 'about-right',
    fair: 'Yes.',
    honesty: 'mostly',
    push: 4,
    timing: '',
    confusing: '',
    change: 'Nothing.',
  },
};

test('postSurvey posts the body to /v1/survey with the usual headers', async () => {
  const { config, calls } = setup(empty());
  await postSurvey(config, survey);
  assert.equal(calls[0].url, 'https://talon.example/v1/survey');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(bodyOf(calls[0]), survey);
  const headers = headersOf(calls[0]);
  assert.equal(headers.get('authorization'), 'Bearer TEAM');
  assert.equal(headers.get('x-talon-student'), 'install-1');
  assert.equal(headers.get('content-type'), 'application/json');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('postSurvey reports the service error, an unreachable service and a bare status', async () => {
  await assert.rejects(postSurvey(setup(json(400, { error: 'cycle is required' })).config, survey), {
    message: 'cycle is required',
  });
  await assert.rejects(postSurvey(setup(new Response('oops', { status: 502 })).config, survey), {
    message: "Talon's service answered 502.",
  });
  await assert.rejects(postSurvey(setup(new TypeError('offline')).config, survey), {
    message: 'Talon could not reach its service. Check your connection and try again.',
  });
});
