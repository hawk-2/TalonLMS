import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  compareRows,
  createFocus,
  FORMULAS_PENDING,
  isDate,
  leaderboard,
  MAX_POSTS_PER_STUDENT,
  openFocusStore,
  parseSession,
  parseSummary,
  rateDay,
  streak,
} from './focus.mjs';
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
async function setup({ ai, store, webOrigins = [ORIGIN], log, allowStudent } = {}) {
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
  const focus = createFocus({ store: store ?? openFocusStore(file), ai: fakeAi, ...(allowStudent ? { allowStudent } : {}) });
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
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: session() });
    assert.deepEqual((await api('GET', '/v1/focus/current', { student: OTHER })).json, { session: null });

    const changed = session({ title: 'Lab report, part 2', endedAt: at('2026-12-15') + 30 * MIN, endReason: 'done' });
    await api('PUT', '/v1/focus/current', { body: { session: changed } });
    assert.deepEqual((await api('GET', '/v1/focus/current')).json, { session: changed });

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
    assert.deepEqual(response.json, { group: 'nobody', date: '2026-12-15', rows: [], formulasPending: true });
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
    assert.equal(mine.formulasPending, true);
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

test('rating and focusPercent are null and formulasPending is true until the formulas land', async () => {
  assert.equal(FORMULAS_PENDING, true);
  assert.deepEqual(rateDay([summary('a', '2026-12-15')]), { rating: null, focusPercent: null });
  await withServer({}, async ({ post, board }) => {
    await post('a', '2026-12-15', { t0: 48 });
    const { json } = await board();
    assert.equal(json.formulasPending, true);
    assert.equal(json.rows[0].rating, null);
    assert.equal(json.rows[0].focusPercent, null);
    assert.equal(json.rows[0].qualifies, true);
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
    assert.equal(JSON.parse(await readFile(file, 'utf8')).version, 1);

    const second = await setup({ store: openFocusStore(file) });
    try {
      assert.equal((await second.board()).json.rows[0].minutesWorked, 33);
      assert.deepEqual((await second.api('GET', '/v1/focus/current')).json, { session: session() });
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
    assert.deepEqual(first.json, { assignmentId: 'corvus:9', difficulty: 7, minutes: 45, reason: 'Long.', fallback: false });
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
