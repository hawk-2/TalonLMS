import assert from 'node:assert/strict';
import { test } from 'node:test';

import { askChat, AccountError } from './account.ts';
import { citedSources, pickSources, toRequestMessages, type LiveMessage } from './chat-live.ts';
import type { Announcement, Assignment } from './types.ts';

const today = '2026-12-14';
const mk = (id: string, title: string, course: string, extra: Partial<Assignment> = {}): Assignment => ({
  id,
  title,
  course,
  source: 'Blackbaud',
  status: 'open',
  ...extra,
});
const assignments = [
  mk('lab', 'Energy transfer lab', 'Physics', { due: { date: '2026-12-16' }, instructions: 'Graph velocity against time.', points: 20 }),
  mk('read', 'Chapter 4 reading', 'Physics', { due: { date: '2026-12-30' } }),
  mk('old', 'Old quiz', 'Physics', { due: { date: '2026-09-01' }, status: 'returned' }),
  mk('essay', 'Essay on energy', 'History', { due: { date: '2026-12-15' }, instructions: 'About energy policy.' }),
];
const news: Announcement[] = [
  { id: 'n1', course: 'Physics', text: 'Bring goggles for the energy lab.' },
  { id: 'n2', course: 'History', text: 'Library closed.' },
];

test('only the asked class is searched, ranked by shared words then by what is due soon', () => {
  const picked = pickSources('How do I graph the energy lab?', 'Physics', assignments, news, today);
  assert.deepEqual(picked.map((p) => p.title), ['Energy transfer lab', 'Announcement']);
  assert.ok(picked.every((p) => p.course === 'Physics'));
  assert.match(picked[0].body, /Due: Wed, Dec 16/);
  assert.match(picked[0].body, /Instructions: Graph velocity against time\./);
  assert.equal(picked[0].ref, 'lab');
});

test('a question with no overlap and nothing due soon sends nothing', () => {
  assert.deepEqual(pickSources('hello', 'History', [assignments[1]], [], today), []);
});

test('open work due within two weeks is offered even without shared words', () => {
  const picked = pickSources('what should I do first', 'Physics', assignments, [], today);
  assert.deepEqual(picked.map((p) => p.ref), ['lab']);
});

test('at most six records are sent', () => {
  const many = Array.from({ length: 12 }, (_, i) => mk(`a${i}`, `Energy task ${i}`, 'Physics'));
  assert.equal(pickSources('energy', 'Physics', many, [], today).length, 6);
});

test('history keeps the last four answered exchanges and drops unanswered ones', () => {
  const history: LiveMessage[] = Array.from({ length: 6 }, (_, i) => ({ id: i, question: `q${i}`, answer: `a${i}`, sources: [] }));
  history.push({ id: 9, question: 'failed', error: 'x', sources: [] });
  const out = toRequestMessages(history, 'next');
  assert.equal(out.length, 9);
  assert.deepEqual(out[0], { role: 'user', content: 'q2' });
  assert.deepEqual(out.at(-1), { role: 'user', content: 'next' });
});

test('citations map back to the records sent, and unknown ones are dropped', () => {
  const sent = [{ title: 'Lab', course: 'Physics', body: 'b', ref: 'lab' }, { title: 'Note', course: 'Physics', body: 'b' }];
  assert.deepEqual(citedSources([{ id: 'S2' }, { id: 'S1' }, { id: 'S9' }, { id: 'nope' }], sent), [
    { id: 'S2', title: 'Note', course: 'Physics', ref: undefined },
    { id: 'S1', title: 'Lab', course: 'Physics', ref: 'lab' },
  ]);
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test('a question carries the team code and device, and never the Blackbaud session', async () => {
  let sent: { headers: Record<string, string>; body: { sources: Record<string, unknown>[] } } | undefined;
  const fetchFn = async (_url: string, init?: RequestInit) => {
    sent = { headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) };
    return json(200, { reply: 'Due Friday [S1].', sources: [{ id: 'S1' }], model: 'm' });
  };
  const answer = await askChat(fetchFn, 'https://x', 'TEAM', 'device-12345678', [{ role: 'user', content: 'q' }], [
    { title: 'Lab', course: 'Physics', body: 'b', ref: 'lab' },
  ]);
  assert.deepEqual(answer, { reply: 'Due Friday [S1].', sources: [{ id: 'S1' }] });
  assert.equal(sent?.headers.authorization, 'Bearer TEAM');
  assert.equal(sent?.headers['x-talon-device'], 'device-12345678');
  assert.equal(sent?.headers['x-talon-blackbaud-session'], undefined);
  assert.deepEqual(Object.keys(sent?.body.sources[0] ?? {}), ['title', 'course', 'body'], 'the local ref stays on the phone');
});

test('chat failures are told apart and use the service\'s own fixed messages', async () => {
  const kind = async (reply: Response | Error) => {
    try {
      await askChat(async () => { if (reply instanceof Error) throw reply; return reply; }, 'https://x', 'T', 'device-12345678', [{ role: 'user', content: 'q' }], []);
      return 'none';
    } catch (error) {
      assert.ok(error instanceof AccountError);
      return `${error.kind}: ${error.message}`;
    }
  };
  assert.match(await kind(json(401, { error: 'unauthorized' })), /^bad-code/);
  assert.equal(await kind(json(429, { error: 'Too many questions for now. Try again in a few minutes.' })), 'unavailable: Too many questions for now. Try again in a few minutes.');
  assert.match(await kind(json(502, { error: 'The study helper is unavailable. Try again.' })), /^unavailable: The study helper/);
  assert.match(await kind(json(503, { error: 'The study helper is not set up yet.' })), /not set up/);
  assert.match(await kind(json(200, { reply: '' })), /^unavailable/);
  assert.match(await kind(new Error('offline')), /^unavailable: Talon could not reach/);
});
