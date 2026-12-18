import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assignments, DEMO_TODAY, initialBlocks } from './demo.ts';
import { planDay, initialPlannerState } from './plan-engine.ts';
import type { StudyBlock } from './types.ts';
import { agendaFor, blockProblem, freeStart, parseTime, weekDays, weekLabel, withoutBlock } from './planner.ts';

const draft = { date: DEMO_TODAY, start: '17:00', end: '17:40' };

test('parses the ways people type a time', () => {
  assert.equal(parseTime('5:00 PM'), '17:00');
  assert.equal(parseTime(' 5pm '), '17:00');
  assert.equal(parseTime('12:15 am'), '00:15');
  assert.equal(parseTime('12 PM'), '12:00');
  assert.equal(parseTime('17:30'), '17:30');
  assert.equal(parseTime('05:30'), '05:30');
});

test('rejects times that are ambiguous or impossible', () => {
  for (const text of ['', '5:00', '12:30', '25:00', '5:75 PM', '13 PM', '0 AM', 'soon']) {
    assert.equal(parseTime(text), null, text);
  }
});

test('a free slot has no problem, and touching blocks do not overlap', () => {
  assert.equal(blockProblem(draft, initialBlocks, assignments), null);
  assert.equal(
    blockProblem({ date: DEMO_TODAY, start: '16:45', end: '17:00' }, initialBlocks, assignments),
    null,
  );
});

test('overlaps and backwards ranges are reported', () => {
  assert.equal(
    blockProblem({ date: DEMO_TODAY, start: '16:30', end: '17:15' }, initialBlocks, assignments),
    'Overlaps Lab report: energy transfer, 4:00 to 4:45 pm.',
  );
  assert.equal(
    blockProblem({ date: DEMO_TODAY, start: '17:00', end: '17:00' }, initialBlocks, assignments),
    'End time must be after the start time.',
  );
});

test('the week starts on Monday', () => {
  const days = weekDays(DEMO_TODAY);
  assert.deepEqual(days.map((d) => d.number), [14, 15, 16, 17, 18, 19, 20]);
  assert.equal(days[0].letter, 'M');
  assert.equal(weekDays('2026-12-20')[0].date, '2026-12-14');
  assert.equal(weekLabel(DEMO_TODAY), 'December 14–20, 2026');
  assert.equal(weekLabel('2026-12-30'), 'December 28, 2026 – January 3, 2027');
});

test('a day agenda holds blocks and deadlines in time order, unknown times last', () => {
  assert.deepEqual(
    agendaFor(DEMO_TODAY, initialBlocks, assignments).map((e) => [e.time, e.kind, e.title]),
    [
      ['16:00', 'block', 'Lab report: energy transfer'],
      ['23:59', 'deadline', 'Lab report: energy transfer'],
      ['23:59', 'deadline', 'Chapter 6 problem set'],
    ],
  );
  assert.deepEqual(
    agendaFor('2026-12-15', initialBlocks, assignments).map((e) => [e.time, e.kind]),
    [
      ['16:00', 'block'],
      [undefined, 'deadline'],
    ],
  );
  assert.deepEqual(agendaFor('2026-12-19', initialBlocks, assignments), []);
});

test('the suggested start moves past saved blocks', () => {
  assert.equal(freeStart(initialBlocks, DEMO_TODAY, '17:00', 45), '17:00');
  // Blocks may touch, so the slot right after the saved one is free.
  assert.equal(freeStart(initialBlocks, DEMO_TODAY, '16:00', 45), '16:45');
  const all = [{ id: 'x', title: 'Busy', date: DEMO_TODAY, start: '16:00', end: '23:00' }];
  assert.equal(freeStart(all, DEMO_TODAY, '16:00', 45), '16:00');
});

test('removing a block takes it off the agenda and frees its time for the plan', () => {
  const left = withoutBlock(initialBlocks, 'block-lab');
  assert.deepEqual(left.map((b) => b.id), ['block-history', 'block-outline']);
  assert.equal(agendaFor(DEMO_TODAY, left, assignments).some((e) => e.key === 'block-lab'), false);
  assert.equal(withoutBlock(initialBlocks, 'nothing').length, initialBlocks.length);

  const held = [{ id: 'held', date: DEMO_TODAY, start: '15:00', end: '15:45', title: 'Held' }];
  const plan = (blocks: StudyBlock[]) =>
    planDay({
      date: DEMO_TODAY,
      now: '15:00',
      tasks: [{ assignmentId: 'a', title: 'A', course: 'C', remainingMinutes: 30 }],
      pinned: blocks,
      state: initialPlannerState,
      workedMinutesToday: 0,
    });
  // The plan works around a held block; once it is removed, that time is free again.
  assert.notEqual(plan(held).blocks.find((b) => b.kind === 'work')?.start, '15:00');
  assert.equal(plan(withoutBlock(held, 'held')).blocks.find((b) => b.kind === 'work')?.start, '15:00');
});
