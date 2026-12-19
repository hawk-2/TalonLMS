import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  calibrate,
  compareRows,
  createFocus,
  DIFFICULTY_BONUS,
  FORMULAS_PENDING,
  scaleFocus,
  scoreSession,
  isDate,
  leaderboard,
  SCALE_FOCUS_FLOOR,
  TIME_FACTOR_MAX,
  TIME_FACTOR_MIN,
  UNLOCK_LEADERBOARD_MINUTES,
  UNLOCK_PENALTY,
  MAX_POSTS_PER_STUDENT,
  openFocusStore,
  parseSession,
  parseSummary,
  rateDay,
  streak,
} from './focus.mjs';
import { summarize } from '../../tools/survey-results.mjs';
import { createHandler, routeName } from './handler.mjs';

const TOKEN = 'team-token-with-enough-length-0123456789';
const ORIGIN = 'https://talon.example';
const ME = '11111111-aaaa-bbbb-cccc-000000000001';
const OTHER = '22222222-aaaa-bbbb-cccc-000000000002';
const THIRD = '33333333-aaaa-bbbb-cccc-000000000003';
const MIN = 60_000;
const at = (date, hour = 16) => Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);

/** A posted session summary that ran `minutes` on `date`, with the fields the app sends. */
function summary(id, date, { minutes = 40, unlockMinutes = 0, t0 = 48, ...rest } = {}) {
  const startedAt = at(date);
  return {
    id,
    assignmentId: `corvus:${id}`,
    course: 'Physics',
    date,
    difficulty: 5,
    t0,
    focusedMinutes: null,
    wastedMinutes: null,
    unlockCount: unlockMinutes ? 1 : 0,
    unlockMinutes,
    endReason: 'done',
    startedAt,
    endedAt: startedAt + minutes * MIN,
    ...rest,
  };
}

const session = (overrides = {}) => ({
  id: 'session-1',
  assignmentId: 'corvus:1',
  title: 'Lab report',
  course: 'Physics',
  difficulty: 5,
  startedAt: at('2026-12-15'),
  unlocks: [{ id: 'u1', startedAt: at('2026-12-15') + 5 * MIN, minutes: 10, source: 'talon' }],
  ...overrides,
});

/** A gateway on a temp directory, with a stand-in for the model. */
async function setup({ ai, store, webOrigins = [ORIGIN], log, allowStudent, clock = () => Date.parse('2026-12-20T00:00:00Z') } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  const calls = { difficulty: [], planEvent: [] };
  const fakeAi = ai ?? {
    difficulty: async (assignment, context) => {
      calls.difficulty.push({ assignment, context });
      return { status: 200, body: { assignmentId: assignment.id, difficulty: 7, minutes: 45, reason: 'Long.', fallback: false } };
    },
    planEvent: async (input, context) => {
      calls.planEvent.push({ input, context });
      return { status: 200, body: { event: { type: 'break', minutes: 60 }, explanation: 'Break for an hour.' } };
    },
  };
  const focus = createFocus({ store: store ?? openFocusStore(file), ai: fakeAi, clock, ...(allowStudent ? { allowStudent } : {}) });
  const server = createServer(createHandler({ teamToken: TOKEN, webOrigins, snapshot: async () => ({}), signIn: async () => ({}), focus, log }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, path, { body, student = ME, token = TOKEN, headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
        ...(student === null ? {} : { 'x-talon-student': student }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, json: text ? JSON.parse(text) : undefined };
  };
  const post = (id, date, options = {}, { student = ME, displayName = 'Mia', group = 'mock' } = {}) =>
    api('POST', '/v1/focus/sessions', { student, body: { summary: summary(id, date, options), displayName, group } });
  const board = (date = '2026-12-15', { group = 'mock', student = ME } = {}) =>
    api('GET', `/v1/leaderboard?group=${group}&date=${date}`, { student });
  return {
    api,
    post,
    board,
    calls,
    dir,
    file,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

async function withServer(options, run) {
  const gateway = await setup(options);
  try {
    await run(gateway);
  } finally {
    await gateway.close();
  }
}

test('every focus route needs the team code', async () => {
  await withServer({}, async ({ api }) => {
    for (const [method, path, body] of [
      ['PUT', '/v1/focus/profile', { displayName: 'Mia' }],
      ['POST', '/v1/focus/sessions', {}],
      ['PUT', '/v1/focus/current', { session: null }],
      ['GET', '/v1/focus/current'],
      ['GET', '/v1/leaderboard?group=mock&date=2026-12-15'],
      ['POST', '/v1/difficulty', {}],
      ['POST', '/v1/plan/event', {}],
    ]) {
      for (const token of [null, 'wrong-team-code-0123456789abcdef', '']) {
        const response = await api(method, path, { body, token });
        assert.equal(response.status, 401, `${method} ${path} with ${JSON.stringify(token)}`);
        assert.deepEqual(response.json, { error: 'unauthorized' });
      }
    }
  });
});

test('a missing, empty or malformed x-talon-student is a 400 with an error message', async () => {
  await withServer({}, async ({ api }) => {
    for (const student of [null, '', '   ', 'has space', 'x'.repeat(65), '../etc', '__proto__x\n']) {
      for (const [method, path, body] of [
        ['GET', '/v1/focus/current'],
        ['PUT', '/v1/focus/current', { session: null }],
        ['GET', '/v1/leaderboard?group=mock&date=2026-12-15'],
        ['POST', '/v1/difficulty', { assignment: { id: 'a', title: 't', course: 'c' } }],
        ['POST', '/v1/plan/event', { text: 'dinner', date: '2026-12-15', now: '18:00' }],
      ]) {
        const response = await api(method, path, { body, student });
        assert.equal(response.status, 400, `${method} ${path} with ${JSON.stringify(student)}`);
        assert.equal(typeof response.json.error, 'string');
        assert.ok(response.json.error.length > 0);
      }
    }
  });
});

test('the install ID the app makes is accepted', async () => {
  await withServer({}, async ({ api }) => {
    assert.equal((await api('GET', '/v1/focus/current', { student: 'a1b2c3d4-0123-4def-8abc-0123456789ab' })).status, 200);
  });
});

test('a method a route does not take is a 405', async () => {
  await withServer({}, async ({ api }) => {
    for (const [method, path] of [
      ['GET', '/v1/focus/profile'],
      ['POST', '/v1/focus/profile'],
      ['GET', '/v1/focus/sessions'],
      ['DELETE', '/v1/focus/current'],
      ['POST', '/v1/leaderboard'],
      ['GET', '/v1/difficulty'],
      ['PUT', '/v1/plan/event'],
    ]) {
      const response = await api(method, path, { body: method === 'GET' ? undefined : {} });
      assert.equal(response.status, 405, `${method} ${path}`);
      assert.deepEqual(response.json, { error: 'method not allowed' });
    }
  });
});

test('POST /v1/focus/sessions answers 204 with no body and keeps the summary', async () => {
  await withServer({}, async ({ post, board }) => {
    const response = await post('s1', '2026-12-15');
    assert.equal(response.status, 204);
    assert.equal(response.text, '');
    const { json } = await board();
    assert.equal(json.rows.length, 1);
    assert.equal(json.rows[0].name, 'Mia');
  });
});

test('POST /v1/focus/sessions refuses bodies that are not a summary, a name and a group', async () => {
  await withServer({}, async ({ api }) => {
    const good = summary('s1', '2026-12-15');
    const send = (body) => api('POST', '/v1/focus/sessions', { body });
    const bad = [
      'not json',
      '[]',
      'null',
      '"text"',
      {},
      { summary: good, group: 'mock' },
      { summary: good, displayName: 'Mia' },
      { displayName: 'Mia', group: 'mock' },
      { summary: good, displayName: '', group: 'mock' },
      { summary: good, displayName: '   ', group: 'mock' },
      { summary: good, displayName: 7, group: 'mock' },
      { summary: good, displayName: 'Mia', group: '' },
      { summary: good, displayName: 'Mia', group: '  ' },
      { summary: good, displayName: 'Mia', group: 5 },
      { summary: 'x', displayName: 'Mia', group: 'mock' },
      { summary: [], displayName: 'Mia', group: 'mock' },
      { summary: { ...good, id: '' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, id: 4 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, date: '12/15/2026' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, date: '2026-02-30' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, difficulty: 0 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, difficulty: 11 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, difficulty: '5' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, t0: -1 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, t0: '48' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, focusedMinutes: 'a' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, wastedMinutes: -5 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, unlockCount: 1.5 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, unlockCount: -1 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, unlockMinutes: null }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, unlockMinutes: -2 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, endReason: 'quit' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, startedAt: 'now' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, endedAt: good.startedAt - 1 }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, assignmentId: '' }, displayName: 'Mia', group: 'mock' },
      { summary: { ...good, course: undefined }, displayName: 'Mia', group: 'mock' },
    ];
    for (const body of bad) {
      const response = await send(body);
      assert.equal(response.status, 400, JSON.stringify(body)?.slice(0, 120));
      assert.equal(typeof response.json.error, 'string');
    }
    const bigger = await api('POST', '/v1/focus/sessions', { body: JSON.stringify({ pad: 'x'.repeat(70_000) }) });
    assert.equal(bigger.status, 413);
  });
});

test('a summary with t0, focusedMinutes and wastedMinutes null is accepted while the formulas are pending', async () => {
  await withServer({}, async ({ post }) => {
    const response = await post('s1', '2026-12-15', { t0: null, focusedMinutes: null, wastedMinutes: null });
    assert.equal(response.status, 204);
  });
});

test('PUT /v1/focus/profile updates the leaderboard name before another session is posted', async () => {
  await withServer({}, async ({ api, post, board, file }) => {
    await post('a', '2026-12-15', {}, { displayName: 'Old Name' });
    assert.equal((await board()).json.rows[0].name, 'Old Name');

    const saved = await api('PUT', '/v1/focus/profile', { body: { displayName: '  River  ' } });
    assert.equal(saved.status, 204);
    assert.equal(saved.text, '');
    assert.equal((await board()).json.rows[0].name, 'River');

    // The profile is stored independently of posts and survives a restart.
    const stored = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(stored.students[ME].displayName, 'River');
    assert.equal(stored.students[ME].posts[0].displayName, 'Old Name');
    assert.equal((await api('PUT', '/v1/focus/profile', { body: { displayName: 'Solo Name' }, student: OTHER })).status, 204);

    // The saved profile is authoritative; a post with an older device name doesn't undo it.
    await post('b', '2026-12-15', {}, { displayName: 'River R.' });
    assert.equal((await board()).json.rows[0].name, 'River');
  });
});

test('PUT /v1/focus/profile refuses malformed bodies and empty names', async () => {
  await withServer({}, async ({ api }) => {
    for (const body of [
      'not json',
      '[]',
      'null',
      {},
      { displayName: '' },
      { displayName: '   ' },
      { displayName: '\u0000\t' },
      { displayName: 7 },
      { displayName: 'Mia', extra: true },
    ]) {
      const response = await api('PUT', '/v1/focus/profile', { body });
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal(typeof response.json.error, 'string');
    }
    const long = await api('PUT', '/v1/focus/profile', { body: { displayName: `  ${'Wolfgang '.repeat(10)}` } });
    assert.equal(long.status, 204);
  });
});

test('the display name is trimmed to 40 characters and the group is kept as sent', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('s1', '2026-12-15', {}, { displayName: `  ${'Wolfgang '.repeat(10)}`, group: 'mock' });
    const { json } = await board();
    assert.equal(json.rows[0].name.length <= 40, true);
    assert.equal(json.rows[0].name, 'Wolfgang '.repeat(10).trim().slice(0, 40).trim());
  });
});

test('posting the same summary.id again replaces it instead of adding a second session', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('s1', '2026-12-15', { minutes: 20 });
    await post('s2', '2026-12-15', { minutes: 30 });
    assert.equal((await board()).json.rows[0].minutesWorked, 50);
    await post('s1', '2026-12-15', { minutes: 45 });
    assert.equal((await board()).json.rows[0].minutesWorked, 75, 's1 is now 45 minutes, not 20 + 45');
    // The replacement can move the session to another day.
    await post('s1', '2026-12-14', { minutes: 45 });
    assert.equal((await board()).json.rows[0].minutesWorked, 30);
    assert.equal((await board('2026-12-14')).json.rows[0].minutesWorked, 45);
  });
});

test('the same summary.id from two students stays two sessions', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('shared', '2026-12-15', { minutes: 30 }, { student: ME, displayName: 'Mia' });
    await post('shared', '2026-12-15', { minutes: 50 }, { student: OTHER, displayName: 'Noah' });
    const rows = (await board()).json.rows;
    assert.deepEqual(rows.map((r) => [r.name, r.minutesWorked]), [['Noah', 50], ['Mia', 30]]);
  });
});

test('PUT and GET /v1/focus/current keep one session per student, and null clears it', async () => {
  await withServer({}, async ({ api }) => {
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: null });

    const put = await api('PUT', '/v1/focus/current', { body: { session: session() } });
    assert.equal(put.status, 204);
    assert.equal(put.text, '');
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: { ...session(), extensionUnlocks: [] } });
    assert.deepEqual((await api('GET', '/v1/focus/current', { student: OTHER })).json, { session: null });

    const changed = session({ title: 'Lab report, part 2', endedAt: at('2026-12-15') + 30 * MIN, endReason: 'done' });
    await api('PUT', '/v1/focus/current', { body: { session: changed } });
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: { ...changed, extensionUnlocks: [] } });

    assert.equal((await api('PUT', '/v1/focus/current', { body: { session: null } })).status, 204);
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: null });
  });
});

test('PUT /v1/focus/current refuses bodies that are not a session or null', async () => {
  await withServer({}, async ({ api }) => {
    const bad = [
      'not json',
      '[]',
      {},
      { session: 'x' },
      { session: [] },
      { session: session({ id: '' }) },
      { session: session({ difficulty: 12 }) },
      { session: session({ startedAt: 'now' }) },
      { session: session({ endedAt: 1 }) },
      { session: session({ endReason: 'quit' }) },
      { session: session({ unlocks: 'none' }) },
      { session: session({ unlocks: [{ id: 'u', startedAt: 1, minutes: 'ten', source: 'talon' }] }) },
      { session: session({ unlocks: [{ id: 'u', startedAt: 1, minutes: 10, source: 'telepathy' }] }) },
      { session: session({ unlocks: Array.from({ length: 201 }, (_, i) => ({ id: `u${i}`, startedAt: 1, minutes: 1, source: 'talon' })) }) },
    ];
    for (const body of bad) {
      assert.equal((await api('PUT', '/v1/focus/current', { body })).status, 400, JSON.stringify(body)?.slice(0, 100));
    }
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: null }, 'nothing was stored');
  });
});

test('a stored session is capped: long text is cut and unknown fields are dropped', () => {
  const stored = parseSession({
    ...session({ title: 'T'.repeat(5000), course: 'C'.repeat(500), extra: 'x'.repeat(1000) }),
    unlocks: [{ id: 'u1', startedAt: 1, minutes: 5, source: 'screen-time', label: 'L'.repeat(500), extra: true }],
  });
  assert.equal(stored.title.length, 200);
  assert.equal(stored.course.length, 80);
  assert.equal(stored.unlocks[0].label.length, 60);
  assert.equal('extra' in stored, false);
  assert.equal('extra' in stored.unlocks[0], false);
  assert.ok(JSON.stringify(stored).length < 4000);
});

test('the leaderboard needs a group and a real date', async () => {
  await withServer({}, async ({ api }) => {
    for (const path of [
      '/v1/leaderboard',
      '/v1/leaderboard?group=mock',
      '/v1/leaderboard?date=2026-12-15',
      '/v1/leaderboard?group=&date=2026-12-15',
      '/v1/leaderboard?group=mock&date=15-12-2026',
      '/v1/leaderboard?group=mock&date=2026-13-01',
      '/v1/leaderboard?group=mock&date=2026-02-30',
    ]) {
      const response = await api('GET', path);
      assert.equal(response.status, 400, path);
      assert.equal(typeof response.json.error, 'string');
    }
  });
});

test('an empty group still answers with the board shape', async () => {
  await withServer({}, async ({ board }) => {
    const response = await board('2026-12-15', { group: 'nobody' });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, { group: 'nobody', date: '2026-12-15', rows: [], formulasPending: false });
  });
});

test('the leaderboard has one row per student for that group and date, and marks the caller', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('a', '2026-12-15', { minutes: 40 }, { student: ME, displayName: 'Mia' });
    await post('b', '2026-12-15', { minutes: 25 }, { student: ME, displayName: 'Mia' });
    await post('c', '2026-12-15', { minutes: 70 }, { student: OTHER, displayName: 'Noah' });
    await post('d', '2026-12-14', { minutes: 99 }, { student: THIRD, displayName: 'Old day' });
    await post('e', '2026-12-15', { minutes: 99 }, { student: THIRD, displayName: 'Other group', group: 'other' });
    // group and date are one of the post's own fields, so a student can be in two groups.
    await post('f', '2026-12-15', { minutes: 10 }, { student: OTHER, displayName: 'Noah B', group: 'other' });

    const mine = (await board('2026-12-15', { student: ME })).json;
    assert.equal(mine.group, 'mock');
    assert.equal(mine.date, '2026-12-15');
    assert.equal(mine.formulasPending, false);
    assert.deepEqual(
      mine.rows.map((r) => [r.rank, r.name, r.minutesWorked, Boolean(r.isMe)]),
      [[1, 'Noah', 70, false], [2, 'Mia', 65, true]],
    );
    const theirs = (await board('2026-12-15', { student: OTHER })).json;
    assert.deepEqual(theirs.rows.map((r) => [r.name, Boolean(r.isMe)]), [['Noah', true], ['Mia', false]]);
    const none = (await board('2026-12-15', { student: THIRD })).json;
    assert.ok(none.rows.every((r) => r.isMe === undefined), 'a student with no row marks none');
    assert.deepEqual((await board('2026-12-15', { group: 'other' })).json.rows.map((r) => r.name), ['Other group', 'Noah B']);
    assert.deepEqual((await board('2026-12-14')).json.rows.map((r) => r.name), ['Old day']);
    assert.deepEqual((await board('2026-12-16')).json.rows, []);
  });
});

test('rows carry exactly the fields the app reads, and never a student ID', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('a', '2026-12-15');
    const { text, json } = await board();
    assert.deepEqual(Object.keys(json.rows[0]).sort(), ['focusPercent', 'isMe', 'minutesWorked', 'name', 'qualifies', 'rank', 'rating', 'streak']);
    assert.ok(!text.includes(ME));
  });
});

test('the name on a row comes from the latest post, not the first', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('a', '2026-12-15', {}, { displayName: 'Mia' });
    await post('b', '2026-12-15', {}, { displayName: 'Mia R.' });
    assert.equal((await board()).json.rows[0].name, 'Mia R.');
    // Posting an earlier session again is a newer post, so its name wins.
    await post('a', '2026-12-15', {}, { displayName: 'Mia Rivera' });
    assert.equal((await board()).json.rows[0].name, 'Mia Rivera');
  });
});

test('minutesWorked is each session rounded to minutes, less its unlock minutes, never below zero', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('a', '2026-12-15', { unlockMinutes: 10 });
    const day = (await board()).json;
    assert.equal(day.rows[0].minutesWorked, 30);
  });
  const make = (extra) => ({ students: { [ME]: { current: null, posts: extra.map((summary, i) => ({ group: 'mock', displayName: 'Mia', summary, postedAt: i + 1 })) } } });
  // 40.5 minutes rounds to 41. The short session's unlocks exceed its length, so it counts 0.
  const half = summary('h', '2026-12-15', { minutes: 40 });
  half.endedAt += 30_000;
  const short = summary('s', '2026-12-15', { minutes: 5, unlockMinutes: 20 });
  const rows = leaderboard(make([half, short]), { group: 'mock', date: '2026-12-15', student: ME }).rows;
  assert.equal(rows[0].minutesWorked, 41);
});

test('qualifies once the day adds up to 30 minutes of T0, and a null T0 adds nothing', () => {
  const data = (...summaries) => ({
    students: { [ME]: { current: null, posts: summaries.map((s, i) => ({ group: 'mock', displayName: 'Mia', summary: s, postedAt: i + 1 })) } },
  });
  const row = (...summaries) => leaderboard(data(...summaries), { group: 'mock', date: '2026-12-15', student: ME }).rows[0];
  assert.equal(row(summary('a', '2026-12-15', { t0: 29.9 })).qualifies, false);
  assert.equal(row(summary('a', '2026-12-15', { t0: 30 })).qualifies, true);
  assert.equal(row(summary('a', '2026-12-15', { t0: 13 }), summary('b', '2026-12-15', { t0: 17 })).qualifies, true);
  assert.equal(row(summary('a', '2026-12-15', { t0: 13 }), summary('b', '2026-12-15', { t0: 16 })).qualifies, false);
  assert.equal(row(summary('a', '2026-12-15', { t0: null })).qualifies, false);
  // A session without a T0 doesn't block the others from counting.
  assert.equal(row(summary('a', '2026-12-15', { t0: null }), summary('b', '2026-12-15', { t0: 48 })).qualifies, true);
  // Another day's T0 doesn't count toward this day.
  assert.equal(row(summary('a', '2026-12-15', { t0: 13 }), summary('b', '2026-12-14', { t0: 48 })).qualifies, false);
  // The threshold can be set.
  const custom = leaderboard(data(summary('a', '2026-12-15', { t0: 13 })), { group: 'mock', date: '2026-12-15', student: ME, minRankedT0: 10 });
  assert.equal(custom.rows[0].qualifies, true);
});

test('the streak counts consecutive days ending at the date, in that group only', async () => {
  assert.equal(streak([], '2026-12-15'), 0);
  assert.equal(streak(['2026-12-15'], '2026-12-15'), 1);
  assert.equal(streak(['2026-12-15', '2026-12-14', '2026-12-13'], '2026-12-15'), 3);
  assert.equal(streak(['2026-12-15', '2026-12-13'], '2026-12-15'), 1, 'a gap ends the run');
  assert.equal(streak(['2026-12-15', '2026-12-15', '2026-12-14'], '2026-12-15'), 2, 'repeat days count once');
  assert.equal(streak(['2026-12-16', '2026-12-15'], '2026-12-15'), 1, 'later days are not counted');
  assert.equal(streak(['2026-12-14', '2026-12-13'], '2026-12-15'), 0);
  assert.equal(streak(['2026-12-31', '2026-12-30', '2027-01-01'], '2027-01-01'), 3, 'across a year end');
  assert.equal(streak(['2024-02-29', '2024-02-28', '2024-03-01'], '2024-03-01'), 3, 'across a leap day');

  await withServer({}, async ({ post, board }) => {
    for (const day of ['2026-12-13', '2026-12-14', '2026-12-15']) await post(`m-${day}`, day);
    // Another group's days don't extend the run.
    for (const day of ['2026-12-12', '2026-12-11']) await post(`o-${day}`, day, {}, { group: 'other' });
    // A gap before the 13th.
    await post('old', '2026-12-10');
    const mock = (await board()).json.rows[0];
    assert.equal(mock.streak, 3);
    assert.equal((await board('2026-12-14')).json.rows[0].streak, 2);
    assert.equal((await board('2026-12-15', { group: 'other' })).json.rows.length, 0);
    assert.equal((await board('2026-12-12', { group: 'other' })).json.rows[0].streak, 2);
  });
});

/** A summary with the T_task, T_distracted and unlock numbers the formulas read. */
const timed = (id, { t0 = 60, focused = 60, wasted = 0, unlocks = 0, difficulty = 5, date = '2026-12-15' } = {}) =>
  summary(id, date, { t0, focusedMinutes: focused, wastedMinutes: wasted, unlockCount: unlocks, difficulty });

test('the formulas are final: formulasPending is false and the constants are exported', () => {
  assert.equal(FORMULAS_PENDING, false);
  assert.equal(DIFFICULTY_BONUS, 0.25);
  assert.equal(UNLOCK_PENALTY, 0.1);
  assert.equal(SCALE_FOCUS_FLOOR, 0.4);
  assert.equal(UNLOCK_LEADERBOARD_MINUTES, 2);
  assert.equal(TIME_FACTOR_MIN, 0.5);
  assert.equal(TIME_FACTOR_MAX, 1.5);
});

test('scale_focus is 1 less 0.1 per unlock, never below 0.4', () => {
  assert.equal(scaleFocus(0), 1);
  assert.equal(scaleFocus(3), 0.7);
  assert.equal(scaleFocus(6), 0.4);
  assert.equal(scaleFocus(7), 0.4);
  assert.equal(scaleFocus(50), 0.4);
});

test('a session that hits its time exactly, at its own average difficulty, scores 1.25 times T̂', () => {
  // D_avg = 5 = D, so the bonus is 1 + 0.25. T_leaderboard = 50 + 10 = 60 = T̂, so the time factor is 1.
  const day = [timed('a', { t0: 60, focused: 50, wasted: 10 })];
  assert.equal(scoreSession(day[0], 5), 75);
  assert.deepEqual(rateDay(day), { rating: 1250, focusPercent: (100 * 50) / 60 });
});

test('the time factor is held to 1.5 when the student beats T̂ by a lot, and to 0.5 when they run far over', () => {
  // T_leaderboard 20: 2 - 20/60 = 1.67, held to 1.5.
  assert.equal(rateDay([timed('a', { t0: 60, focused: 20, wasted: 0 })]).rating, 1875);
  // T_leaderboard 90: 2 - 1.5 = 0.5, right on the floor.
  assert.equal(rateDay([timed('a', { t0: 60, focused: 90, wasted: 0 })]).rating, 625);
  // T_leaderboard 110: 2 - 1.83 = 0.17, held to 0.5.
  assert.equal(rateDay([timed('a', { t0: 60, focused: 50, wasted: 60 })]).rating, 625);
  // T_leaderboard 30: 2 - 0.5 = 1.5, right on the ceiling.
  assert.equal(rateDay([timed('a', { t0: 60, focused: 30, wasted: 0 })]).rating, 1875);
  // In between: T_leaderboard 75 gives 2 - 1.25 = 0.75.
  assert.equal(rateDay([timed('a', { t0: 60, focused: 75, wasted: 0 })]).rating, Math.round(1250 * 0.75));
});

test('each unlock costs 10 percent of the score and 2 minutes of T_leaderboard, and the cost stops at 60 percent', () => {
  // 3 unlocks: scale 0.7, T_leaderboard = 54 + 6 = 60, so the time factor is 1.
  assert.equal(rateDay([timed('a', { focused: 54, unlocks: 3 })]).rating, 875);
  // The 2 minutes per unlock count toward T_leaderboard: 3 unlocks and 57 focused is 63, factor 0.95.
  assert.equal(rateDay([timed('a', { focused: 57, unlocks: 3 })]).rating, Math.round(1250 * 0.7 * 0.95));
  // 6 unlocks hit the floor of 0.4 and more do not go lower: 44 + 12 = 56 and 40 + 16 = 56.
  assert.equal(rateDay([timed('a', { focused: 44, unlocks: 6 })]).rating, Math.round(1250 * 0.4 * (2 - 56 / 60)));
  assert.equal(rateDay([timed('a', { focused: 40, unlocks: 8 })]).rating, Math.round(1250 * 0.4 * (2 - 56 / 60)));
  assert.equal(rateDay([timed('a', { focused: 40, unlocks: 8 })]).rating, rateDay([timed('b', { focused: 40, unlocks: 8 })]).rating);
});

test("D_avg is the student's average difficulty over their stored sessions, so a harder day scores more", () => {
  const easy = timed('easy', { difficulty: 2, date: '2026-12-14' });
  const hard = timed('hard', { difficulty: 8 });
  // D_avg = 5: the hard one gets 1 + 0.25 · 8/5 = 1.4, the easy one 1 + 0.25 · 2/5 = 1.1.
  assert.equal(rateDay([hard], [easy, hard]).rating, 1400);
  assert.equal(rateDay([easy], [easy, hard]).rating, 1100);
  // With no history it is the day's own sessions, so any lone session gets 1.25.
  assert.equal(rateDay([hard]).rating, 1250);
  assert.equal(rateDay([hard], []).rating, 1250);
  // Decimal difficulties work: D 6.8 against an average of 5.2 is 1 + 0.25 · 6.8/5.2.
  const decimal = timed('d', { difficulty: 6.8 });
  const other = timed('o', { difficulty: 3.6, date: '2026-12-10' });
  assert.equal(rateDay([decimal], [decimal, other]).rating, Math.round(1000 * (1 + (0.25 * 6.8) / 5.2)));
});

test('a day with several sessions is weighted by T̂, and focusPercent adds up the minutes', () => {
  // a: 60 + 0 at T̂ 40 is factor 1, score 50. b: T_leaderboard 10 at T̂ 20 is 1.5, score 20 · 1.25 · 1.5 = 37.5.
  const a = timed('a', { t0: 40, focused: 40, wasted: 0 });
  const b = timed('b', { t0: 20, focused: 10, wasted: 0 });
  assert.deepEqual(rateDay([a, b]), { rating: Math.round((1000 * 87.5) / 60), focusPercent: 100 });
  const c = timed('c', { t0: 60, focused: 30, wasted: 10 });
  assert.equal(rateDay([a, c]).focusPercent, (100 * 70) / 80);
});

test('a session with null t0, focusedMinutes or wastedMinutes adds no score, and a day with none is unrated', () => {
  const good = timed('good', { t0: 60, focused: 50, wasted: 10 });
  for (const old of [
    summary('x', '2026-12-15', { t0: null, focusedMinutes: 50, wastedMinutes: 10 }),
    summary('y', '2026-12-15', { t0: 60, focusedMinutes: null, wastedMinutes: 10 }),
    summary('z', '2026-12-15', { t0: 60, focusedMinutes: 50, wastedMinutes: null }),
    summary('w', '2026-12-15', { t0: null, focusedMinutes: null, wastedMinutes: null }),
  ]) {
    assert.equal(rateDay([old]).rating, null);
    // A scorable session next to it is rated on its own: the old one adds nothing to either sum.
    assert.equal(rateDay([good, old]).rating, 1250);
  }
  assert.deepEqual(rateDay([summary('w', '2026-12-15', { t0: null, focusedMinutes: null, wastedMinutes: null })]), {
    rating: null,
    focusPercent: null,
  });
  assert.equal(rateDay([]).rating, null);
  // T̂ of 0 can't be divided by, so it isn't scored either.
  assert.equal(rateDay([timed('zero', { t0: 0, focused: 10 })]).rating, null);
});

test('focusPercent is null when no focused or wasted minutes were logged, and the rating still counts', () => {
  assert.deepEqual(rateDay([timed('a', { t0: 60, focused: 0, wasted: 0 })]), { rating: 1875, focusPercent: null });
});

test('the leaderboard rates each student from their posts, with D_avg over every group and day they posted', async () => {
  await withServer({}, async ({ post, board }) => {
    const times = { t0: 40, focusedMinutes: 40, wastedMinutes: 0 };
    // Today's session is D 3. Their other posts, on another day and in another group, are D 7 and D 3.
    await post('a', '2026-12-15', { ...times, difficulty: 3 }, { student: ME, displayName: 'Mia' });
    await post('b', '2026-12-14', { ...times, difficulty: 7 }, { student: ME, displayName: 'Mia' });
    await post('c', '2026-12-15', { ...times, difficulty: 3 }, { student: ME, displayName: 'Mia', group: 'other' });
    // D_avg = (3 + 7 + 3) / 3 = 13/3, so today's score factor is 1 + 0.25 · 3/(13/3), about 1.173.
    // Noah posts an old app's summary, which has no times, and a short qualifying one is unrated.
    await post('d', '2026-12-15', { t0: 60, focusedMinutes: null, wastedMinutes: null, difficulty: 5 }, { student: OTHER, displayName: 'Noah' });
    await post('e', '2026-12-15', { t0: 20, focusedMinutes: 20, wastedMinutes: 0, difficulty: 5 }, { student: THIRD, displayName: 'Lee' });
    const { json } = await board('2026-12-15');
    assert.equal(json.formulasPending, false);
    const byName = Object.fromEntries(json.rows.map((r) => [r.name, r]));
    assert.equal(byName.Mia.rating, 1173);
    assert.equal(byName.Mia.focusPercent, 100);
    assert.equal(byName.Noah.rating, null);
    assert.equal(byName.Noah.focusPercent, null);
    assert.equal(byName.Noah.qualifies, true);
    // 20 minutes of T̂ is under the 30 needed to rank.
    assert.equal(byName.Lee.rating, null);
    assert.equal(byName.Lee.qualifies, false);
    // Both unrated, so they sort by minutes worked (equal), then name.
    assert.deepEqual(json.rows.map((r) => r.name), ['Mia', 'Lee', 'Noah']);
  });
});

test('with no ratings, rows are ranked by minutes worked, then by name', async () => {
  await withServer({}, async ({ post, board }) => {
    await post('a', '2026-12-15', { minutes: 30 }, { student: ME, displayName: 'Zoe' });
    await post('b', '2026-12-15', { minutes: 30 }, { student: OTHER, displayName: 'Ava' });
    await post('c', '2026-12-15', { minutes: 90 }, { student: THIRD, displayName: 'Mo' });
    const rows = (await board()).json.rows;
    assert.deepEqual(rows.map((r) => [r.rank, r.name]), [[1, 'Mo'], [2, 'Ava'], [3, 'Zoe']]);
  });
});

test('ranking puts the higher rating first and unrated students last, then minutes, then name', () => {
  const rows = [
    { name: 'Unrated long', rating: null, minutesWorked: 200 },
    { name: 'Low', rating: 800, minutesWorked: 60 },
    { name: 'Tie B', rating: 1000, minutesWorked: 50 },
    { name: 'Tie A', rating: 1000, minutesWorked: 50 },
    { name: 'Tie more minutes', rating: 1000, minutesWorked: 80 },
    { name: 'Unrated short', rating: null, minutesWorked: 10 },
    { name: 'Zero', rating: 0, minutesWorked: 5 },
  ].map((row) => ({ ...row, student: row.name }));
  assert.deepEqual(
    [...rows].sort(compareRows).map((r) => r.name),
    ['Tie more minutes', 'Tie A', 'Tie B', 'Low', 'Zero', 'Unrated long', 'Unrated short'],
  );
});

test('a rating function that has the formulas ranks the board by rating, with unqualified students last', () => {
  const posts = (summaries) => summaries.map((s, i) => ({ group: 'mock', displayName: 'x', summary: s, postedAt: i + 1 }));
  const data = {
    students: {
      [ME]: { current: null, posts: posts([summary('a', '2026-12-15', { minutes: 60, t0: 48 })]).map((p) => ({ ...p, displayName: 'Mia' })) },
      [OTHER]: { current: null, posts: posts([summary('b', '2026-12-15', { minutes: 40, t0: 48 })]).map((p) => ({ ...p, displayName: 'Noah' })) },
      [THIRD]: { current: null, posts: posts([summary('c', '2026-12-15', { minutes: 120, t0: 10 })]).map((p) => ({ ...p, displayName: 'Lee' })) },
    },
  };
  const ratings = { a: 950, b: 1100, c: 1200 };
  const rate = (sessions) => ({ rating: ratings[sessions[0].id], focusPercent: 90 });
  const { rows } = leaderboard(data, { group: 'mock', date: '2026-12-15', student: OTHER, rate });
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.rating, r.qualifies]), [
    [1, 'Noah', 1100, true],
    [2, 'Mia', 950, true],
    [3, 'Lee', null, false],
  ]);
  assert.equal(rows[0].isMe, true);
  assert.equal(rows[0].focusPercent, 90);
});

test('difficulty may be a decimal from 1 to 10, in a summary and in a running session', () => {
  for (const difficulty of [1, 1.0, 4.6, 7.2, 10]) {
    assert.equal(parseSummary(summary('a', '2026-12-15', { difficulty })).difficulty, difficulty);
    assert.equal(parseSession(session({ difficulty })).difficulty, difficulty);
  }
  for (const difficulty of [0.9, 10.1, 0, -1, NaN, Infinity, '5', null]) {
    assert.throws(() => parseSummary(summary('a', '2026-12-15', { difficulty })), /summary/, String(difficulty));
    assert.throws(() => parseSession(session({ difficulty })), /session/, String(difficulty));
  }
});

test('summaries are checked on their own', () => {
  const clean = parseSummary({ ...summary('a', '2026-12-15'), assignmentId: ` ${'x'.repeat(300)}`, course: 'P\u0000hysics', extra: 1 });
  assert.equal(clean.assignmentId.length, 200);
  assert.equal(clean.course, 'P hysics');
  assert.equal('extra' in clean, false);
  assert.equal(isDate('2024-02-29'), true);
  assert.equal(isDate('2026-02-29'), false);
  assert.equal(isDate(20261215), false);
});

test('data survives a restart and is written through a temp file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'nested', 'focus-data.json');
  try {
    const first = await setup({ store: openFocusStore(file) });
    await first.post('a', '2026-12-15', { minutes: 33 });
    await first.api('PUT', '/v1/focus/current', { body: { session: session() } });
    await first.close();

    assert.deepEqual(await readdir(join(dir, 'nested')), ['focus-data.json'], 'no temp file is left behind');
    assert.equal(JSON.parse(await readFile(file, 'utf8')).version, 2);

    const second = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await second.board()).json.rows[0].minutesWorked, 33);
      assert.deepEqual((await second.api('GET', '/v1/focus/current')).json, { session: { ...session(), extensionUnlocks: [] } });
    } finally {
      await second.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('many writes at once are serialized and none is lost', async () => {
  await withServer({}, async ({ api, board, file, post }) => {
    const students = Array.from({ length: 12 }, (_, i) => `aaaaaaaa-0000-0000-0000-${String(i).padStart(12, '0')}`);
    const responses = await Promise.all(students.map((student, i) => post(`s${i}`, '2026-12-15', { minutes: 30 + i }, { student, displayName: `S${i}` })));
    assert.ok(responses.every((r) => r.status === 204));
    assert.equal((await board()).json.rows.length, 12);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(Object.keys(saved.students).length, 12);
    assert.equal((await readdir(join(file, '..'))).length, 1);
    void api;
  });
});

test('a file that cannot be read is never overwritten: the routes answer 500 and the file stays', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  try {
    await writeFile(file, '{ this is not json');
    const gateway = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await gateway.post('a', '2026-12-15')).status, 500);
      assert.equal((await gateway.api('GET', '/v1/focus/current')).status, 500);
      assert.equal(await readFile(file, 'utf8'), '{ this is not json');
      // Fixing the file is enough: the next request tries again.
      await writeFile(file, '');
      assert.equal((await gateway.post('a', '2026-12-15')).status, 204);
    } finally {
      await gateway.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a student ID that is also an object key is only a name', async () => {
  await withServer({}, async ({ api, post, board }) => {
    for (const student of ['constructor', 'toString', 'hasOwnProperty', 'proto']) {
      assert.deepEqual((await api('GET', '/v1/focus/current', { student })).json, { session: null });
      assert.equal((await post(`s-${student}`, '2026-12-15', {}, { student, displayName: student })).status, 204);
    }
    assert.equal((await board()).json.rows.length, 4);
    assert.equal({}.polluted, undefined);
  });
});

test('one student keeps at most the newest posts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  try {
    const store = openFocusStore(join(dir, 'focus-data.json'));
    for (let i = 0; i < MAX_POSTS_PER_STUDENT + 3; i += 1) {
      await store.putSummary(ME, { displayName: 'Mia', group: 'mock', summary: summary(`s${i}`, '2026-12-15', { minutes: 1 }) });
    }
    const { rows } = await store.leaderboard({ group: 'mock', date: '2026-12-15', student: ME });
    assert.equal(rows[0].minutesWorked, MAX_POSTS_PER_STUDENT);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the per-student limit answers 429', async () => {
  let calls = 0;
  await withServer({ allowStudent: () => (calls += 1) <= 2 }, async ({ api }) => {
    assert.equal((await api('GET', '/v1/focus/current')).status, 200);
    assert.equal((await api('GET', '/v1/focus/current')).status, 200);
    const limited = await api('GET', '/v1/focus/current');
    assert.equal(limited.status, 429);
    assert.equal(typeof limited.json.error, 'string');
  });
});

test('POST /v1/difficulty rates an assignment once and answers repeats from the cache', async () => {
  await withServer({}, async ({ api, calls }) => {
    const body = { assignment: { id: 'corvus:9', title: 'Essay', course: 'English', instructions: 'Write 500 words.', resources: ['Rubric'] } };
    const first = await api('POST', '/v1/difficulty', { body });
    assert.equal(first.status, 200);
    assert.deepEqual(first.json, { assignmentId: 'corvus:9', difficulty: 7, minutes: 45, reason: 'Long.', fallback: false, version: 2 });
    const again = await api('POST', '/v1/difficulty', { body, student: OTHER });
    assert.deepEqual(again.json, first.json);
    assert.equal(calls.difficulty.length, 1);
    assert.deepEqual(calls.difficulty[0].assignment, {
      id: 'corvus:9',
      title: 'Essay',
      course: 'English',
      instructions: 'Write 500 words.',
      resources: ['Rubric'],
    });
  });
});

test('old cached ratings are refreshed once and saved with a rating version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  const old = { assignmentId: 'old:1', difficulty: 1, minutes: 5, reason: 'Old.', fallback: false };
  await writeFile(file, JSON.stringify({ version: 1, students: {}, difficulty: { 'old:1': old } }));
  const { api, close, calls } = await setup({ store: openFocusStore(file) });
  try {
    const body = { assignment: { id: 'old:1', title: 'Worksheet', course: 'Math' } };
    const fresh = await api('POST', '/v1/difficulty', { body });
    assert.equal(fresh.json.difficulty, 7);
    assert.equal(fresh.json.version, 2);
    assert.deepEqual((await api('POST', '/v1/difficulty', { body })).json, fresh.json);
    assert.equal(calls.difficulty.length, 1);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).difficulty['old:1'].version, 2);
  } finally {
    await close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a difficulty that lands in the JSON file is still cached after a restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  try {
    const body = { assignment: { id: 'corvus:9', title: 'Essay', course: 'English' } };
    const first = await setup({ store: openFocusStore(file) });
    await first.api('POST', '/v1/difficulty', { body });
    await first.close();
    const second = await setup({ store: openFocusStore(file) });
    try {
      const reply = await second.api('POST', '/v1/difficulty', { body });
      assert.equal(reply.json.difficulty, 7);
      assert.equal(second.calls.difficulty.length, 0);
    } finally {
      await second.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a fallback difficulty is not cached, so the next request asks the model again', async () => {
  let asked = 0;
  const ai = {
    difficulty: async (assignment) => {
      asked += 1;
      return {
        status: 200,
        body: { assignmentId: assignment.id, difficulty: asked === 1 ? 5 : 8, minutes: 45, reason: 'r', fallback: asked === 1 },
      };
    },
  };
  await withServer({ ai }, async ({ api }) => {
    const body = { assignment: { id: 'a1', title: 'Quiz', course: 'Math' } };
    assert.equal((await api('POST', '/v1/difficulty', { body })).json.fallback, true);
    assert.equal((await api('POST', '/v1/difficulty', { body })).json.difficulty, 8);
    assert.equal((await api('POST', '/v1/difficulty', { body })).json.difficulty, 8);
    assert.equal(asked, 2);
  });
});

test('two requests for the same unrated assignment share one model call', async () => {
  let asked = 0;
  const ai = {
    difficulty: async (assignment) => {
      asked += 1;
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { status: 200, body: { assignmentId: assignment.id, difficulty: 6, minutes: 45, reason: 'r', fallback: false } };
    },
  };
  await withServer({ ai }, async ({ api }) => {
    const body = { assignment: { id: 'a1', title: 'Quiz', course: 'Math' } };
    const replies = await Promise.all([api('POST', '/v1/difficulty', { body }), api('POST', '/v1/difficulty', { body, student: OTHER })]);
    assert.deepEqual(replies.map((r) => r.json.difficulty), [6, 6]);
    assert.equal(asked, 1);
  });
});

test('POST /v1/difficulty bounds what it passes to the model and refuses a body without an assignment', async () => {
  await withServer({}, async ({ api, calls }) => {
    for (const body of ['nope', {}, { assignment: 'x' }, { assignment: { title: 'no id' } }, { assignment: { id: '  ' } }, { assignment: { id: 5 } }]) {
      assert.equal((await api('POST', '/v1/difficulty', { body })).status, 400, JSON.stringify(body));
    }
    await api('POST', '/v1/difficulty', {
      body: {
        assignment: {
          id: 'big',
          title: 'T'.repeat(1000),
          course: 'C'.repeat(1000),
          instructions: 'I'.repeat(20_000),
          resources: Array.from({ length: 40 }, (_, i) => `file-${i}-${'x'.repeat(300)}`),
        },
      },
    });
    const sent = calls.difficulty[0].assignment;
    assert.equal(sent.title.length, 200);
    assert.equal(sent.course.length, 80);
    assert.equal(sent.instructions.length, 4000);
    assert.equal(sent.resources.length, 20);
    assert.ok(sent.resources.every((resource) => resource.length <= 80));
  });
});

test('POST /v1/plan/event passes the cleaned message, date and time to the model and returns its reply', async () => {
  await withServer({}, async ({ api, calls }) => {
    const response = await api('POST', '/v1/plan/event', { body: { text: '  going to dinner for an hour  ', date: '2026-12-15', now: '18:05' } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, { event: { type: 'break', minutes: 60 }, explanation: 'Break for an hour.' });
    assert.deepEqual(calls.planEvent[0].input, { text: 'going to dinner for an hour', date: '2026-12-15', now: '18:05' });
    assert.equal(calls.planEvent[0].context.student, ME);
  });
});

test('POST /v1/plan/event refuses bodies without a message, a real date and a time', async () => {
  await withServer({}, async ({ api, calls }) => {
    for (const body of [
      'nope',
      {},
      { text: '', date: '2026-12-15', now: '18:00' },
      { text: '   ', date: '2026-12-15', now: '18:00' },
      { text: 5, date: '2026-12-15', now: '18:00' },
      { text: 'dinner', now: '18:00' },
      { text: 'dinner', date: '2026-02-30', now: '18:00' },
      { text: 'dinner', date: '2026-12-15' },
      { text: 'dinner', date: '2026-12-15', now: '25:00' },
      { text: 'dinner', date: '2026-12-15', now: 'evening' },
    ]) {
      assert.equal((await api('POST', '/v1/plan/event', { body })).status, 400, JSON.stringify(body));
    }
    assert.equal(calls.planEvent.length, 0);
    await api('POST', '/v1/plan/event', { body: { text: 'x'.repeat(5000), date: '2026-12-15', now: '18:00' } });
    assert.equal(calls.planEvent[0].input.text.length, 500);
  });
});

test('a model route that has no model still answers what the model route sent', async () => {
  const ai = {
    difficulty: async () => ({ status: 429, body: { error: 'Too many requests for now. Try again in a few minutes.' } }),
    planEvent: async () => ({ status: 200, body: { event: null, explanation: 'The plan helper is not set up yet.' } }),
  };
  await withServer({ ai }, async ({ api }) => {
    const limited = await api('POST', '/v1/difficulty', { body: { assignment: { id: 'a', title: 't', course: 'c' } } });
    assert.equal(limited.status, 429);
    const plan = await api('POST', '/v1/plan/event', { body: { text: 'dinner', date: '2026-12-15', now: '18:00' } });
    assert.deepEqual(plan.json, { event: null, explanation: 'The plan helper is not set up yet.' });
  });
});

test('a store or model that throws gives a 500 with an error message and nothing from the cause', async () => {
  const ai = { difficulty: async () => { throw new Error('secret provider detail'); }, planEvent: async () => { throw new Error('secret'); } };
  await withServer({ ai }, async ({ api }) => {
    const reply = await api('POST', '/v1/difficulty', { body: { assignment: { id: 'a', title: 't', course: 'c' } } });
    assert.equal(reply.status, 500);
    assert.equal(typeof reply.json.error, 'string');
    assert.ok(!reply.text.includes('secret'));
  });
});

test('the focus service answers 503 when the gateway has none', async () => {
  const server = createServer(createHandler({ teamToken: TOKEN, snapshot: async () => ({}), signIn: async () => ({}) }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/v1/focus/current`, {
      headers: { authorization: `Bearer ${TOKEN}`, 'x-talon-student': ME },
    });
    assert.equal(response.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('the focus routes are logged by name, without the query string, student or group', async () => {
  const lines = [];
  await withServer({ log: (entry) => lines.push(entry) }, async ({ api, post }) => {
    await post('a', '2026-12-15');
    await api('PUT', '/v1/focus/current', { body: { session: null } });
    await api('GET', '/v1/focus/current');
    await api('GET', '/v1/leaderboard?group=secret-group&date=2026-12-15');
    await api('POST', '/v1/difficulty', { body: { assignment: { id: 'a', title: 't', course: 'c' } } });
    await api('POST', '/v1/plan/event', { body: { text: 'dinner', date: '2026-12-15', now: '18:00' } });
    await api('GET', '/v1/focus/current', { token: 'wrong-team-code-0123456789abcdef' });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  assert.deepEqual(lines.map((l) => [l.method, l.route, l.status]), [
    ['POST', '/v1/focus/sessions', 204],
    ['PUT', '/v1/focus/current', 204],
    ['GET', '/v1/focus/current', 200],
    ['GET', '/v1/leaderboard', 200],
    ['POST', '/v1/difficulty', 200],
    ['POST', '/v1/plan/event', 200],
    ['GET', '/v1/focus/current', 401],
  ]);
  const text = JSON.stringify(lines);
  assert.ok(!text.includes('secret-group') && !text.includes(ME) && !text.includes(TOKEN));
  assert.equal(routeName('/v1/leaderboard?group=x&date=2026-12-15'), '/v1/leaderboard');
  assert.equal(routeName('/v1/focus/other'), 'other');
});

test('hosted: configured browsers can preflight the focus routes, and replies carry the allowed origin', async () => {
  await withServer({}, async ({ api }) => {
    for (const [path, method] of [
      ['/v1/focus/current', 'GET, PUT'],
      ['/v1/focus/sessions', 'POST'],
      ['/v1/leaderboard?group=mock&date=2026-12-15', 'GET'],
      ['/v1/difficulty', 'POST'],
      ['/v1/plan/event', 'POST'],
    ]) {
      const preflight = await api('OPTIONS', path, {
        token: null,
        student: null,
        headers: { origin: ORIGIN, 'access-control-request-method': method.split(', ')[0], 'access-control-request-headers': 'authorization, x-talon-student' },
      });
      assert.equal(preflight.status, 204, path);
      assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN);
      assert.equal(preflight.headers.get('access-control-allow-methods'), method);
      assert.equal(preflight.headers.get('access-control-allow-headers'), 'authorization, content-type, x-talon-student');
      const refused = await api('OPTIONS', path, { token: null, student: null, headers: { origin: 'https://other.example' } });
      assert.equal(refused.status, 403);
      assert.equal(refused.headers.get('access-control-allow-origin'), null);
    }
    const reply = await api('GET', '/v1/focus/current', { headers: { origin: ORIGIN } });
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get('access-control-allow-origin'), ORIGIN);
    const unauthorized = await api('GET', '/v1/focus/current', { token: null, headers: { origin: ORIGIN } });
    assert.equal(unauthorized.status, 401);
    assert.equal(unauthorized.headers.get('access-control-allow-origin'), ORIGIN);
    const stranger = await api('GET', '/v1/focus/current', { headers: { origin: 'https://other.example' } });
    assert.equal(stranger.headers.get('access-control-allow-origin'), null);
  });
});

const unlock = (overrides = {}) => ({ sessionId: 'session-1', id: 'ext-1', minutes: 10, startedAt: at('2026-12-15') + 5 * MIN, ...overrides });

test('POST /v1/focus/current/unlocks adds a laptop unlock to the running session, once per id', async () => {
  await withServer({}, async ({ api }) => {
    await api('PUT', '/v1/focus/current', { body: { session: session() } });
    const first = await api('POST', '/v1/focus/current/unlocks', { body: unlock() });
    assert.equal(first.status, 204);
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock() })).status, 204);
    await api('POST', '/v1/focus/current/unlocks', { body: unlock({ id: 'ext-2', minutes: 5 }) });
    const { json } = await api('GET', '/v1/focus/current');
    assert.deepEqual(json.session.extensionUnlocks, [
      { id: 'ext-1', minutes: 10, startedAt: at('2026-12-15') + 5 * MIN },
      { id: 'ext-2', minutes: 5, startedAt: at('2026-12-15') + 5 * MIN },
    ]);
    // Another student's session is untouched.
    assert.deepEqual((await api('GET', '/v1/focus/current', { student: OTHER })).json, { session: null });
  });
});

test('the laptop unlock route answers 404 with no session and 409 for another session', async () => {
  await withServer({}, async ({ api }) => {
    const none = await api('POST', '/v1/focus/current/unlocks', { body: unlock() });
    assert.equal(none.status, 404);
    assert.equal(typeof none.json.error, 'string');
    await api('PUT', '/v1/focus/current', { body: { session: session() } });
    const other = await api('POST', '/v1/focus/current/unlocks', { body: unlock({ sessionId: 'session-2' }) });
    assert.equal(other.status, 409);
    assert.equal(typeof other.json.error, 'string');
    assert.deepEqual((await api('GET', '/v1/focus/current')).json.session.extensionUnlocks, []);
  });
});

test('the laptop unlock route refuses bad bodies, needs the team code and the student header, and takes POST only', async () => {
  await withServer({}, async ({ api }) => {
    await api('PUT', '/v1/focus/current', { body: { session: session() } });
    const bad = [
      {},
      unlock({ sessionId: 5 }),
      unlock({ id: '' }),
      unlock({ minutes: 0 }),
      unlock({ minutes: 61 }),
      unlock({ minutes: 2.5 }),
      unlock({ minutes: '10' }),
      unlock({ startedAt: 'now' }),
    ];
    for (const body of bad) {
      const response = await api('POST', '/v1/focus/current/unlocks', { body });
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal(typeof response.json.error, 'string');
    }
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: '[]' })).status, 400);
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock(), token: null })).status, 401);
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock(), student: null })).status, 400);
    assert.equal((await api('GET', '/v1/focus/current/unlocks')).status, 405);
    assert.equal(routeName('/v1/focus/current/unlocks'), '/v1/focus/current/unlocks');
    // 60 minutes is the most.
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock({ minutes: 60 }) })).status, 204);
  });
});

test('a session keeps at most 50 laptop unlocks', async () => {
  await withServer({}, async ({ api }) => {
    await api('PUT', '/v1/focus/current', { body: { session: session() } });
    for (let i = 0; i < 50; i += 1) {
      assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock({ id: `e${i}` }) })).status, 204);
    }
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock({ id: 'e49' }) })).status, 204);
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock({ id: 'e50' }) })).status, 400);
    assert.equal((await api('GET', '/v1/focus/current')).json.session.extensionUnlocks.length, 50);
  });
});

test('a PUT for the same session keeps its laptop unlocks, and a new session drops them', async () => {
  await withServer({}, async ({ api }) => {
    await api('PUT', '/v1/focus/current', { body: { session: session() } });
    await api('POST', '/v1/focus/current/unlocks', { body: unlock() });
    const changed = session({ title: 'Renamed', endedAt: at('2026-12-15') + 30 * MIN, endReason: 'done' });
    await api('PUT', '/v1/focus/current', { body: { session: changed } });
    assert.deepEqual((await api('GET', '/v1/focus/current')).json.session.extensionUnlocks.map((u) => u.id), ['ext-1']);
    await api('PUT', '/v1/focus/current', { body: { session: session({ id: 'session-2' }) } });
    assert.deepEqual((await api('GET', '/v1/focus/current')).json.session.extensionUnlocks, []);
    await api('PUT', '/v1/focus/current', { body: { session: null } });
    assert.equal((await api('POST', '/v1/focus/current/unlocks', { body: unlock({ sessionId: 'session-2' }) })).status, 404);
  });
});

test('laptop unlocks survive a restart and are rate-limited like other writes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  try {
    const first = await setup({ store: openFocusStore(file) });
    await first.api('PUT', '/v1/focus/current', { body: { session: session() } });
    await first.api('POST', '/v1/focus/current/unlocks', { body: unlock() });
    await first.close();
    const second = await setup({ store: openFocusStore(file), allowStudent: () => false });
    try {
      assert.equal((await second.api('GET', '/v1/focus/current')).status, 429);
      assert.equal((await second.api('POST', '/v1/focus/current/unlocks', { body: unlock({ id: 'x' }) })).status, 429);
    } finally {
      await second.close();
    }
    const third = await setup({ store: openFocusStore(file) });
    try {
      assert.deepEqual((await third.api('GET', '/v1/focus/current')).json.session.extensionUnlocks.map((u) => u.id), ['ext-1']);
    } finally {
      await third.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

/** A student's submitted session on one assignment that took `focused` minutes. */
const submit = (api, student, assignmentId, focused, extra = {}) =>
  api('POST', '/v1/focus/sessions', {
    student,
    body: {
      displayName: `S-${student.slice(0, 2)}`,
      group: 'mock',
      summary: summary(`${student}-${assignmentId}-${focused}`, '2026-12-15', {
        minutes: focused + 10,
        t0: 48,
        focusedMinutes: focused,
        wastedMinutes: 0,
        assignmentId,
        endReason: 'submitted',
        ...extra,
      }),
    },
  });
const rate = (api, id = 'A1', student = ME) => api('POST', '/v1/difficulty', { student, body: { assignment: { id, title: 'Essay', course: 'English' } } });

test('difficulty stays the model rating until three students have submitted the assignment', async () => {
  await withServer({}, async ({ api, calls }) => {
    await submit(api, ME, 'A1', 100);
    await submit(api, OTHER, 'A1', 100);
    // A third post that is not submitted does not count either.
    await submit(api, THIRD, 'A1', 100, { endReason: 'done' });
    const { json } = await rate(api);
    assert.equal(json.difficulty, 7);
    assert.equal(json.minutes, 45);
    assert.equal(json.calibrated, undefined);
    assert.equal(json.students, undefined);
    assert.equal(calls.difficulty.length, 1);
  });
});

test('three submitted students pull D toward the median implied D, and the cached rating is unchanged', async () => {
  await withServer({}, async ({ api, calls, file }) => {
    // 48 minutes is D 5 (5 · 5^1.4 = 47.6). Totals sum a student's sessions on the assignment.
    await submit(api, ME, 'A1', 48);
    await submit(api, OTHER, 'A1', 48);
    await submit(api, THIRD, 'A1', 30);
    await submit(api, THIRD, 'A1', 18, { endReason: 'done' });
    const { json } = await rate(api);
    const implied = (48 / 5) ** (1 / 1.4);
    const expected = Math.round(((3 * 7 + 3 * implied) / 6) * 10) / 10;
    assert.equal(json.difficulty, expected);
    assert.equal(json.minutes, Math.round(5 * expected ** 1.4));
    assert.equal(json.calibrated, true);
    assert.equal(json.students, 3);
    assert.equal(json.assignmentId, 'A1');
    assert.equal(calls.difficulty.length, 1);
    // A repeat is served from the cache and calibrated again; the stored estimate is the model's.
    assert.equal((await rate(api)).json.difficulty, expected);
    assert.equal(calls.difficulty.length, 1);
    const stored = JSON.parse(await readFile(file, 'utf8')).difficulty.A1;
    assert.equal(stored.difficulty, 7);
    assert.equal(stored.calibrated, undefined);
  });
});

test('calibration weights the model as three students, clamps implied D to 1..10 and uses the median', () => {
  const estimate = { assignmentId: 'A', difficulty: 4, minutes: 31, fallback: false };
  assert.equal(calibrate(estimate, [10, 10]), estimate);
  // Tiny times imply D 1, huge ones D 10; the median of 1, 1, 10 is 1: (3·4 + 3·1)/6 = 2.5.
  assert.equal(calibrate(estimate, [1, 2, 5000]).difficulty, 2.5);
  // Four students: the median is the mean of the middle two. D = (12 + 4·5.5)/7 rounds to 4.9.
  const four = calibrate(estimate, [1, 5, 5000, 5000]);
  assert.equal(four.students, 4);
  assert.equal(four.calibrated, true);
  assert.equal(four.difficulty, Math.round(((12 + 4 * 5.5) / 7) * 10) / 10);
  assert.equal(four.minutes, Math.round(5 * four.difficulty ** 1.4));
});

test('old sessions without focused minutes, and an assignment fallback, are not calibrated', async () => {
  await withServer({}, async ({ api }) => {
    for (const student of [ME, OTHER, THIRD]) await submit(api, student, 'A1', 30, { focusedMinutes: null, wastedMinutes: null });
    assert.equal((await rate(api)).json.calibrated, undefined);
  });
  const ai = { difficulty: async (a) => ({ status: 200, body: { assignmentId: a.id, difficulty: 5, minutes: 48, reason: 'x', fallback: true } }), planEvent: async () => ({ status: 200, body: {} }) };
  await withServer({ ai }, async ({ api }) => {
    for (const student of [ME, OTHER, THIRD]) await submit(api, student, 'A1', 30);
    assert.equal((await rate(api)).json.calibrated, undefined);
  });
});

test('summaries that could not have happened are refused with a short message', async () => {
  await withServer({}, async ({ api, post }) => {
    const refused = async (options, expected) => {
      const response = await post(`r${Math.random()}`, '2026-12-15', options);
      assert.equal(response.status, 400, JSON.stringify(options));
      assert.match(response.json.error, expected);
      assert.ok(response.json.error.length < 80);
    };
    const now = Date.parse('2026-12-20T00:00:00Z');
    // Ends more than 5 minutes after the gateway's clock.
    await refused({ startedAt: now - 30 * MIN, endedAt: now + 6 * MIN }, /future/);
    // Over 8 hours of clock time.
    await refused({ minutes: 8 * 60 + 1, focusedMinutes: null, wastedMinutes: null }, /8 hours/);
    // More focused and wasted minutes than the clock plus 2.
    await refused({ minutes: 40, focusedMinutes: 38, wastedMinutes: 5 }, /longer than the session/);
    // T0 outside 0.25x to 2x of 5 · D^1.4 (47.6 for D 5), less a quarter of the low end for parts.
    await refused({ t0: 96 }, /planned time/);
    await refused({ t0: 2 }, /planned time/);
    assert.equal((await api('GET', '/v1/leaderboard?group=mock&date=2026-12-15')).json.rows.length, 0);

    // Edges that pass: 5 minutes ahead, exactly 8 hours, the clock plus 2 minutes, T0 at 2x and at the low bound.
    assert.equal((await post('e1', '2026-12-15', { startedAt: now - 30 * MIN, endedAt: now + 5 * MIN })).status, 204);
    assert.equal((await post('e2', '2026-12-14', { minutes: 8 * 60, focusedMinutes: null, wastedMinutes: null })).status, 204);
    assert.equal((await post('e3', '2026-12-13', { minutes: 40, focusedMinutes: 37, wastedMinutes: 5 })).status, 204);
    assert.equal((await post('e4', '2026-12-12', { t0: 95 })).status, 204);
    assert.equal((await post('e5', '2026-12-11', { t0: 4 })).status, 204);
  });
});

test('a student cannot log more than 16 hours of sessions in one day, and a repost replaces its own time', async () => {
  await withServer({}, async ({ post }) => {
    const long = { minutes: 8 * 60, focusedMinutes: null, wastedMinutes: null };
    assert.equal((await post('a', '2026-12-15', long)).status, 204);
    assert.equal((await post('b', '2026-12-15', long)).status, 204);
    const third = await post('c', '2026-12-15', { ...long, minutes: 10 });
    assert.equal(third.status, 400);
    assert.match(third.json.error, /16 hours/);
    // Reposting 'b' counts it once, not twice.
    assert.equal((await post('b', '2026-12-15', long)).status, 204);
    // Another day and another student have their own total.
    assert.equal((await post('d', '2026-12-14', long)).status, 204);
    assert.equal((await post('e', '2026-12-15', long, { student: OTHER })).status, 204);
  });
});

test('old-shape summaries with null t0 and times still pass the checks', async () => {
  await withServer({}, async ({ post }) => {
    assert.equal((await post('old', '2026-12-15', { t0: null, focusedMinutes: null, wastedMinutes: null })).status, 204);
  });
});

const survey = (overrides = {}, answers = {}) => ({
  cycle: '2026-12-16',
  displayName: 'Mia',
  answers: {
    sessions: '2-3',
    estimate: 'about-right',
    fair: 'Mostly fair.\u0007',
    honesty: 'mostly',
    push: 4,
    timing: '',
    confusing: 'The unlock count.',
    change: '',
    ...answers,
  },
  ...overrides,
});

test('POST /v1/survey answers 204, keeps the cleaned response, and a repost replaces it', async () => {
  await withServer({}, async ({ api, file }) => {
    const first = await api('POST', '/v1/survey', { body: survey() });
    assert.equal(first.status, 204);
    assert.equal(first.text, '');
    assert.equal((await api('POST', '/v1/survey', { body: survey({}, { push: 2, fair: 'Changed my mind.' }) })).status, 204);
    assert.equal((await api('POST', '/v1/survey', { body: survey({ displayName: 'Ben' }), student: OTHER })).status, 204);
    assert.equal((await api('POST', '/v1/survey', { body: survey({ cycle: '2026-12-17' }) })).status, 204);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(Object.keys(saved.surveys['2026-12-16']).sort(), [ME, OTHER].sort());
    assert.equal(saved.surveys['2026-12-16'][ME].answers.push, 2);
    assert.equal(saved.surveys['2026-12-16'][ME].answers.fair, 'Changed my mind.');
    assert.equal(saved.surveys['2026-12-16'][OTHER].displayName, 'Ben');
    assert.deepEqual(Object.keys(saved.surveys['2026-12-17']), [ME]);
    assert.equal(saved.version, 2);
  });
  await withServer({}, async ({ api, file }) => {
    await api('POST', '/v1/survey', { body: survey() });
    assert.equal(JSON.parse(await readFile(file, 'utf8')).surveys['2026-12-16'][ME].answers.fair, 'Mostly fair.');
  });
});

test('POST /v1/survey refuses bodies that are not the survey', async () => {
  const good = survey();
  const withAnswers = (changes) => survey({}, changes);
  const dropped = (key) => {
    const { [key]: _, ...answers } = good.answers;
    return { ...good, answers };
  };
  await withServer({}, async ({ api, file }) => {
    const bad = [
      '{ nope',
      '[]',
      {},
      { ...good, cycle: '2026-02-30' },
      { ...good, cycle: undefined },
      { ...good, displayName: '' },
      { ...good, displayName: ' \u0001 ' },
      { ...good, displayName: 'x'.repeat(41) },
      { ...good, displayName: 7 },
      { ...good, extra: 1 },
      { ...good, answers: [] },
      { ...good, answers: null },
      withAnswers({ sessions: '5' }),
      withAnswers({ sessions: 2 }),
      withAnswers({ estimate: 'about right' }),
      withAnswers({ honesty: 'never' }),
      withAnswers({ push: 0 }),
      withAnswers({ push: 6 }),
      withAnswers({ push: 3.5 }),
      withAnswers({ push: '3' }),
      withAnswers({ fair: 'x'.repeat(1001) }),
      withAnswers({ timing: null }),
      withAnswers({ confusing: 5 }),
      withAnswers({ change: undefined }),
      withAnswers({ surprise: 'x' }),
      dropped('honesty'),
      dropped('push'),
      dropped('fair'),
    ];
    for (const body of bad) {
      const response = await api('POST', '/v1/survey', { body });
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal(typeof response.json.error, 'string');
    }
    assert.equal((await api('POST', '/v1/survey', { body: survey({}, { fair: 'x'.repeat(1000) }) })).status, 204);
    assert.equal((await api('POST', '/v1/survey', { body: survey() })).status, 204);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(Object.keys(saved.surveys['2026-12-16']).length, 1);
  });
});

test('POST /v1/survey needs the team code and a student, takes POST only, and is rate-limited like other writes', async () => {
  await withServer({}, async ({ api }) => {
    assert.equal((await api('POST', '/v1/survey', { body: survey(), token: null })).status, 401);
    assert.equal((await api('POST', '/v1/survey', { body: survey(), student: null })).status, 400);
    assert.equal((await api('GET', '/v1/survey')).status, 405);
    assert.equal((await api('PUT', '/v1/survey', { body: survey() })).status, 405);
    assert.equal(routeName('/v1/survey'), '/v1/survey');
  });
  let calls = 0;
  await withServer({ allowStudent: () => (calls += 1) <= 1 }, async ({ api }) => {
    assert.equal((await api('POST', '/v1/survey', { body: survey() })).status, 204);
    const limited = await api('POST', '/v1/survey', { body: survey() });
    assert.equal(limited.status, 429);
    assert.equal(typeof limited.json.error, 'string');
  });
});

test('a cycle holds at most 500 responses, but a student in it can still replace theirs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  try {
    const surveys = { '2026-12-16': {} };
    for (let i = 0; i < 500; i += 1) {
      surveys['2026-12-16'][`s${i}`] = { displayName: 'S', answers: survey().answers, postedAt: 1 };
    }
    await writeFile(file, JSON.stringify({ version: 2, students: {}, difficulty: {}, surveys }));
    const gateway = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await gateway.api('POST', '/v1/survey', { body: survey() })).status, 400);
      assert.equal((await gateway.api('POST', '/v1/survey', { body: survey({ cycle: '2026-12-17' }) })).status, 204);
      await writeFile(file, JSON.stringify({ version: 2, students: {}, difficulty: {}, surveys: { '2026-12-16': { ...surveys['2026-12-16'], [ME]: { displayName: 'Mia', answers: survey().answers, postedAt: 1 } } } }));
    } finally {
      await gateway.close();
    }
    const again = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await again.api('POST', '/v1/survey', { body: survey({}, { push: 1 }) })).status, 204);
    } finally {
      await again.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a version 1 store is migrated: students and difficulty stay, surveys start empty, and the next write saves version 2', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-'));
  const file = join(dir, 'focus-data.json');
  try {
    const old = { id: 'A1', assignmentId: 'A1', difficulty: 6, minutes: 60, reason: 'Long.', fallback: false };
    const post = { displayName: 'Mia', group: 'mock', summary: summary('a', '2026-12-15', { minutes: 33 }), postedAt: 5 };
    await writeFile(file, JSON.stringify({ version: 1, students: { [ME]: { posts: [post], current: null } }, difficulty: { A1: old } }));
    const gateway = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await gateway.board()).json.rows[0].minutesWorked, 33);
      assert.equal((await gateway.api('POST', '/v1/survey', { body: survey() })).status, 204);
    } finally {
      await gateway.close();
    }
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(saved.version, 2);
    assert.deepEqual(saved.difficulty, { A1: old });
    assert.deepEqual(saved.students[ME].posts, [post]);
    assert.deepEqual(Object.keys(saved.surveys['2026-12-16']), [ME]);

    // A file with a newer or unknown version is still refused and left alone.
    await writeFile(file, JSON.stringify({ version: 3, students: {}, difficulty: {} }));
    const refused = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await refused.api('POST', '/v1/survey', { body: survey() })).status, 500);
    } finally {
      await refused.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('survey-results summarizes each cycle and never puts a name next to the honesty answer', () => {
  const answers = (extra) => ({ ...survey().answers, ...extra });
  const data = {
    surveys: {
      '2026-12-16': {
        a: { displayName: 'Mia', answers: answers({ honesty: 'rarely', push: 5, fair: 'Fair enough.', change: 'Fewer taps.' }) },
        b: { displayName: 'Ben', answers: answers({ sessions: '4+', honesty: 'always', push: 2, fair: '', confusing: 'Scores.' }) },
      },
      '2026-12-17': { c: { displayName: 'Cy', answers: answers({}) } },
    },
  };
  const text = summarize(data, '2026-12-16');
  assert.match(text, /Cycle 2026-12-16: 2 responses/);
  assert.match(text, /Sessions started\n {2}0: 0\n {2}1: 0\n {2}2-3: 1\n {2}4\+: 1/);
  assert.match(text, /always: 1\n {2}mostly: 0\n {2}sometimes: 0\n {2}rarely: 1/);
  assert.match(text, /Push \(1 to 5\): 3\.50/);
  assert.match(text, /Was the scoring fair\? \(1\)\n {2}Mia: Fair enough\./);
  assert.match(text, /What was confusing\? \(2\)/);
  assert.match(text, /Ben: Scores\./);
  assert.ok(!text.includes('Cy:'));
  assert.ok(!/honesty|always|rarely/i.test(text.split('\n').filter((line) => line.includes('Mia') || line.includes('Ben')).join('\n')));
  assert.ok(summarize(data).includes('Cycle 2026-12-17: 1 response\n'));
  assert.equal(summarize({}), 'No survey responses.');
  assert.match(summarize(data, '2030-01-01'), /0 responses/);
});

test('rating versions refresh old files without an HTTP listener', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'talon-focus-version-'));
  const file = join(dir, 'focus-data.json');
  const old = { assignmentId: 'a', difficulty: 1, minutes: 5, reason: 'Old.', fallback: false };
  await writeFile(file, JSON.stringify({ version: 1, students: {}, difficulty: { a: old } }));
  const store = openFocusStore(file);
  let calls = 0;
  const ai = { difficulty: async () => {
    calls += 1;
    return { status: 200, body: { ...old, difficulty: 5, minutes: 48 } };
  } };
  const focus = createFocus({ store, ai });
  const request = { method: 'POST', student: ME, body: JSON.stringify({ assignment: { id: 'a', title: 'Worksheet', course: 'Math' } }) };
  try {
    const first = await focus('/v1/difficulty', request);
    assert.equal(first.body.version, 2);
    assert.equal(first.body.difficulty, 5);
    assert.deepEqual(await focus('/v1/difficulty', request), first);
    assert.equal(calls, 1);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).difficulty.a.version, 2);
    const reopened = createFocus({ store: openFocusStore(file), ai });
    assert.deepEqual(await reopened('/v1/difficulty', request), first);
    assert.equal(calls, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
