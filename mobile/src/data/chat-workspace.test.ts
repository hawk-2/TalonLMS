import assert from 'node:assert/strict';
import { test } from 'node:test';

import { askChat } from './account.ts';
import { initialContext, type ChatContext } from './chat-context.ts';
import { toRequestMessages } from './chat-live.ts';
import { citedFrom, workspaceFor } from './chat-workspace.ts';
import type { Announcement, Assignment, Material } from './types.ts';

const today = '2026-12-15';
const mk = (id: string, title: string, course: string, extra: Partial<Assignment> = {}): Assignment => ({
  id,
  title,
  course,
  source: 'Blackbaud',
  status: 'open',
  ...extra,
});
const assignments = [
  mk('lab', 'Energy transfer lab', 'Physics', { due: { date: '2026-12-16', time: '08:00' }, instructions: 'Graph velocity against time.', points: 20, resources: ['Lab handout'] }),
  mk('read', 'Chapter 4 reading', 'Physics', { due: { date: '2026-12-30' } }),
  mk('recent', 'Quiz 3', 'Physics', { due: { date: '2026-12-01' }, status: 'returned' }),
  mk('old', 'Old quiz', 'Physics', { due: { date: '2026-09-01' }, status: 'returned' }),
  mk('essay', 'Essay on energy', 'History', { due: { date: '2026-12-17' }, instructions: 'About energy policy.' }),
  mk('proof', 'Proofs', 'Math'),
];
const news: Announcement[] = [
  { id: 'n1', course: 'Physics', text: 'Bring goggles for the energy lab.', postedAt: '2026-12-14T09:30:00' },
  { id: 'n2', course: 'History', text: 'Library closed.' },
];
const courses = ['Physics', 'History', 'Math'];
const all = initialContext;

test('every chosen class is included, with open work and only recent finished work', () => {
  const { workspace } = workspaceFor(all, courses, assignments, news, today, 'Physics');
  const titles = workspace.items.filter((i) => i.kind === 'assignment').map((i) => i.title);
  assert.deepEqual(titles, ['Quiz 3', 'Energy transfer lab', 'Chapter 4 reading', 'Essay on energy', 'Proofs']);
  assert.ok(!titles.includes('Old quiz'), 'months-old finished work stays on the phone');
  assert.equal(workspace.today, today);
  assert.equal(workspace.focus, 'Physics');
});

test('the chat\'s own class comes first, and the ids are the same on every question', () => {
  const a = workspaceFor(all, courses, assignments, news, today, 'History').workspace.items.filter((i) => i.kind === 'assignment');
  assert.deepEqual(a.map((i) => [i.id, i.course]), [['A1', 'History'], ['A2', 'Math'], ['A3', 'Physics'], ['A4', 'Physics'], ['A5', 'Physics']]);
  const again = workspaceFor(all, courses, [...assignments].reverse(), news, today, 'History').workspace.items.filter((i) => i.kind === 'assignment');
  assert.deepEqual(again.map((i) => i.id + i.title), a.map((i) => i.id + i.title));
});

test('an assignment carries its due date and time, points, status, text and materials', () => {
  const lab = workspaceFor(all, courses, assignments, news, today, 'Physics').workspace.items.find((i) => i.title === 'Energy transfer lab');
  assert.deepEqual(lab, {
    id: 'A2', kind: 'assignment', course: 'Physics', title: 'Energy transfer lab', due: '2026-12-16 08:00', status: 'open', points: 20,
    text: 'Graph velocity against time.', resources: ['Lab handout'],
  });
});

test('only the chosen classes leave the phone', () => {
  const only: ChatContext = { all: false, courses: ['History'], pins: [] };
  const { workspace } = workspaceFor(only, courses, assignments, news, today, 'History');
  assert.ok(workspace.items.every((i) => i.course === 'History'));
  assert.equal(workspace.items.length, 2);
});

test('announcements are newest class first, shortened, and dated', () => {
  const items = workspaceFor(all, courses, assignments, news, today, 'Physics').workspace.items.filter((i) => i.kind === 'announcement');
  assert.deepEqual(items.map((i) => [i.id, i.course, i.posted]), [['N1', 'Physics', '2026-12-14'], ['N2', 'History', undefined]]);
});

test('pinned notes and files travel as readable records; a pinned assignment from another class still does', () => {
  const context: ChatContext = {
    all: false,
    courses: ['Physics'],
    pins: [
      { id: 'note:1', kind: 'note', title: 'My note', course: '', body: 'Remember the goggles.' },
      { id: 'file:1', kind: 'file', title: 'notes.txt', course: '', body: 'Velocity is displacement over time.' },
      { id: 'assignment:essay', kind: 'assignment', title: 'Essay on energy', course: 'History', body: 'x', ref: 'essay' },
    ],
  };
  const { workspace, refs } = workspaceFor(context, courses, assignments, news, today, 'Physics');
  assert.deepEqual(workspace.items.filter((i) => i.kind === 'note' || i.kind === 'file').map((i) => [i.id, i.kind, i.text]), [
    ['P1', 'note', 'Remember the goggles.'],
    ['P2', 'file', 'Velocity is displacement over time.'],
  ]);
  assert.ok(workspace.items.some((i) => i.title === 'Essay on energy'));
  assert.equal(refs.P1.title, 'My note');
});

test('references map ids back to the assignments, and unknown ids are dropped', () => {
  const { refs } = workspaceFor(all, courses, assignments, news, today, 'Physics');
  assert.deepEqual(citedFrom([{ id: 'A2' }, { id: 'N1' }, { id: 'A99' }, { id: 'toString' }], refs), [
    { id: 'A2', title: 'Energy transfer lab', course: 'Physics', ref: 'lab' },
    { id: 'N1', title: 'Announcement', course: 'Physics' },
  ]);
});

test('a big class shrinks to fit: shorter text first, then open work only', () => {
  const huge = Array.from({ length: 240 }, (_, i) => mk(`a${i}`, `Task ${i}`, 'Physics', { due: { date: '2026-12-20' }, instructions: 'word '.repeat(400), status: i % 2 ? 'returned' : 'open' }));
  const { workspace } = workspaceFor(all, courses, huge, [], today, 'Physics');
  assert.ok(JSON.stringify(workspace).length <= 150_000);
  assert.ok(workspace.items.length <= 250);
  assert.ok(workspace.items.some((i) => i.status === 'open'));
});

test('earlier answers go back shortened, so context costs less on every question', () => {
  const long = 'x'.repeat(2000);
  const out = toRequestMessages([{ id: 1, question: 'q', answer: long, sources: [] }], 'next');
  assert.equal(out[1].content.length, 600);
  assert.equal(out[1].content.at(-1), '…');
  assert.equal(toRequestMessages([{ id: 1, question: 'q', answer: 'short', sources: [] }], 'n')[1].content, 'short');
});

test('a question sends the workspace, not a list of picked records', async () => {
  let body: Record<string, unknown> = {};
  const fetchFn = async (_url: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ reply: 'Due Wednesday [A2].', sources: [{ id: 'A2' }] }), { status: 200 });
  };
  const { workspace } = workspaceFor(all, courses, assignments, news, today, 'Physics');
  const answer = await askChat(fetchFn, 'https://x', 'TEAM', 'device-12345678', [{ role: 'user', content: 'q' }], workspace);
  assert.deepEqual(answer, { reply: 'Due Wednesday [A2].', sources: [{ id: 'A2' }] });
  assert.deepEqual(Object.keys(body).sort(), ['messages', 'workspace']);
  assert.equal((body.workspace as { focus: string }).focus, 'Physics');
  assert.ok(!JSON.stringify(body).includes('x-talon-blackbaud-session'));
});

const unitWork = [
  mk('lab', 'Energy transfer lab', 'Physics', { due: { date: '2026-12-16' }, topic: 'Energy', instructions: 'Graph it.' }),
  mk('quiz', 'Energy quiz', 'Physics', {
    due: { date: '2026-12-01' },
    status: 'returned',
    topic: 'Energy',
    grade: { display: '8/10', feedback: 'Show units on every line.' },
    submittedText: 'KE = 1/2 m v^2 = 4 J',
  }),
  mk('essay', 'Essay on energy', 'History', { due: { date: '2026-12-17' } }),
];
const shared: Material[] = [
  { id: 'corvus:m1', course: 'Physics', title: 'Energy notes', topic: 'Energy', text: 'Kinetic energy is half mass times speed squared.' },
  { id: 'corvus:m2', course: 'Physics', title: 'Motion notes', topic: 'Motion' },
  { id: 'corvus:m3', course: 'History', title: 'Timeline' },
];

test('an assignment carries its unit, grade, feedback and earlier submission', () => {
  const { workspace } = workspaceFor(all, courses, unitWork, [], today, 'Physics', shared);
  const quiz = workspace.items.find((i) => i.title === 'Energy quiz');
  assert.deepEqual(quiz, {
    id: 'A1', kind: 'assignment', course: 'Physics', title: 'Energy quiz', due: '2026-12-01', status: 'returned',
    points: undefined, text: undefined, resources: undefined, topic: 'Energy', grade: '8/10', feedback: 'Show units on every line.', submitted: 'KE = 1/2 m v^2 = 4 J',
  });
  const lab = workspace.items.find((i) => i.title === 'Energy transfer lab');
  assert.equal(lab?.topic, 'Energy');
  assert.ok(!('grade' in lab!) && !('feedback' in lab!) && !('submitted' in lab!), 'nothing is sent that the record lacks');
});

test('materials are records of their own, the chat\'s class first and the current unit before the rest', () => {
  const { workspace, refs } = workspaceFor(all, courses, unitWork, [], today, 'Physics', shared);
  const items = workspace.items.filter((i) => i.kind === 'material');
  assert.deepEqual(items.map((i) => [i.id, i.title, i.topic]), [['M1', 'Energy notes', 'Energy'], ['M2', 'Motion notes', 'Motion'], ['M3', 'Timeline', undefined]]);
  assert.equal(items[0].text, 'Kinetic energy is half mass times speed squared.');
  assert.ok(!('text' in items[1]));
  assert.deepEqual(refs.M1, { id: 'M1', title: 'Energy notes', course: 'Physics' });
  assert.deepEqual(citedFrom([{ id: 'M1' }], refs), [refs.M1]);
});

test('only the chosen classes\' materials leave the phone, and none are needed', () => {
  const only: ChatContext = { all: false, courses: ['History'], pins: [] };
  const { workspace } = workspaceFor(only, courses, unitWork, [], today, 'History', shared);
  assert.deepEqual(workspace.items.filter((i) => i.kind === 'material').map((i) => i.title), ['Timeline']);
  assert.ok(!workspaceFor(all, courses, unitWork, [], today, 'Physics').workspace.items.some((i) => i.kind === 'material'));
});

test('feedback, earlier work and materials shrink and go before instructions or assignments do', () => {
  const heavy = Array.from({ length: 60 }, (_, i) =>
    mk(`a${i}`, `Task ${i}`, 'Physics', {
      due: { date: '2026-12-20' },
      topic: 'Energy',
      instructions: 'word '.repeat(400),
      grade: { display: '9/10', feedback: 'comment '.repeat(200) },
      submittedText: 'answer '.repeat(250),
    }),
  );
  const notes: Material[] = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, course: 'Physics', title: `Notes ${i}`, topic: 'Energy', text: 'note '.repeat(300) }));
  const { workspace } = workspaceFor(all, courses, heavy, [], today, 'Physics', notes);
  const size = JSON.stringify(workspace).length;
  assert.ok(size <= 150_000);
  const work = workspace.items.filter((i) => i.kind === 'assignment');
  assert.equal(work.length, 60, 'every assignment is still there');
  assert.ok(work.every((i) => i.grade === '9/10'), 'the grade is a few characters and stays');
  const full = workspaceFor(all, courses, heavy.slice(0, 2), [], today, 'Physics', notes.slice(0, 1)).workspace;
  assert.equal(full.items.find((i) => i.id === 'A1')?.feedback?.length, 1000);
  assert.equal(full.items.find((i) => i.id === 'A1')?.submitted?.length, 1000);
  const longest = (key: 'text' | 'feedback' | 'submitted') => Math.max(...work.map((i) => i[key]?.length ?? 0));
  assert.ok(longest('feedback') < 1000 && longest('submitted') < 1000, 'the extras were shortened first');
  assert.ok(longest('text') >= longest('feedback'));
});

test('the workspace never holds more records than the service takes, materials dropping first', () => {
  const many = Array.from({ length: 240 }, (_, i) => mk(`a${i}`, `Task ${i}`, 'Physics', { due: { date: '2026-12-20' } }));
  const notes: Material[] = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, course: 'Physics', title: `Notes ${i}` }));
  const { workspace } = workspaceFor(all, courses, many, news, today, 'Physics', notes);
  assert.ok(workspace.items.length <= 250);
  assert.equal(workspace.items.filter((i) => i.kind === 'assignment').length, 240);
  assert.ok(workspace.items.filter((i) => i.kind === 'material').length <= 10);
});
