import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyPlanEvent, DEFAULT_PLAN_SETTINGS, initialPlannerState, planDay, splitTask } from './plan-engine.ts';
import type { PlanInput } from './plan-engine.ts';
import type { PlanTask, PlannedBlock, PlannerState } from './focus-types.ts';
import { DEFAULT_PLACES, type Places } from './travel.ts';

const DATE = '2026-12-15';

function task(id: string, remainingMinutes: number, due?: PlanTask['due']): PlanTask {
  return { assignmentId: id, title: `Task ${id}`, course: 'Course', due, remainingMinutes };
}

function input(overrides: Partial<PlanInput> = {}): PlanInput {
  return { date: DATE, now: '15:00', tasks: [], pinned: [], state: initialPlannerState, workedMinutesToday: 0, ...overrides };
}

function stateWith(settings: Partial<PlannerState['settings']>, rest: Partial<PlannerState> = {}): PlannerState {
  return { ...initialPlannerState, ...rest, settings: { ...DEFAULT_PLAN_SETTINGS, ...settings } };
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const length = (b: PlannedBlock) => minutes(b.end) - minutes(b.start);
const work = (blocks: PlannedBlock[], id?: string) =>
  blocks.filter((b) => b.kind === 'work' && (!id || b.assignmentId === id));
const workTotal = (blocks: PlannedBlock[], id?: string) => work(blocks, id).reduce((sum, b) => sum + length(b), 0);

function assertNoOverlap(blocks: PlannedBlock[]) {
  const sorted = [...blocks].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i - 1].end <= sorted[i].start, `${sorted[i - 1].id} overlaps ${sorted[i].id}`);
  }
}

test('orders tasks by due date, then by least slack', () => {
  const plan = planDay(
    input({
      tasks: [
        task('later', 30, { date: '2026-12-17' }),
        task('loose', 30, { date: '2026-12-16', time: '23:00' }),
        task('tight', 90, { date: '2026-12-16', time: '23:00' }),
        task('none', 30),
        task('soonest', 30, { date: '2026-12-15', time: '21:00' }),
      ],
      state: stateWith({ dailyCapMinutes: 600 }),
    }),
  );
  const order = [...new Set(work(plan.blocks).map((b) => b.assignmentId))];
  assert.deepEqual(order, ['soonest', 'tight', 'loose', 'later', 'none']);
});

test('a due with no time counts as 23:59 when ordering', () => {
  const plan = planDay(
    input({ tasks: [task('noTime', 30, { date: DATE }), task('evening', 30, { date: DATE, time: '23:30' })] }),
  );
  assert.deepEqual(work(plan.blocks).map((b) => b.assignmentId), ['evening', 'noTime']);
});

test('drops tasks with nothing left and skipped tasks', () => {
  const plan = planDay(
    input({
      tasks: [task('done', 0), task('negative', -5), task('skip', 30), task('keep', 30)],
      state: stateWith({}, { skipped: ['skip'] }),
    }),
  );
  assert.deepEqual([...new Set(work(plan.blocks).map((b) => b.assignmentId))], ['keep']);
});

test('splits a 120-minute task into blocks of 25 to 50 minutes with breaks between', () => {
  const plan = planDay(input({ tasks: [task('essay', 120, { date: '2026-12-16' })], state: stateWith({ dailyCapMinutes: 300 }) }));
  const blocks = work(plan.blocks);
  assert.equal(workTotal(plan.blocks), 120);
  assert.ok(blocks.length >= 3);
  for (const b of blocks) assert.ok(length(b) >= 25 && length(b) <= 50, `${b.id} is ${length(b)} min`);
  const breaks = plan.blocks.filter((b) => b.kind === 'break');
  assert.equal(breaks.length, blocks.length - 1);
  for (const b of breaks) assert.equal(length(b), 5);
  // Work, break, work, with no gaps in between.
  for (let i = 1; i < plan.blocks.length; i++) assert.equal(plan.blocks[i - 1].end, plan.blocks[i].start);
});

test('does not leave a short remainder when it can be rebalanced', () => {
  const plan = planDay(input({ tasks: [task('a', 60)] }));
  assert.deepEqual(work(plan.blocks).map(length), [30, 30]);
  const plan2 = planDay(input({ tasks: [task('a', 55)] }));
  for (const b of work(plan2.blocks)) assert.ok(length(b) >= 25);
  assert.equal(workTotal(plan2.blocks), 55);
});

test('a task shorter than the minimum block still gets a block', () => {
  const plan = planDay(input({ tasks: [task('quick', 10)] }));
  assert.deepEqual(work(plan.blocks).map(length), [10]);
});

test('block ids are stable across re-plans', () => {
  const i = input({ tasks: [task('a', 90), task('b', 40)] });
  const ids = (p: ReturnType<typeof planDay>) => p.blocks.map((b) => b.id);
  assert.deepEqual(ids(planDay(i)), ids(planDay(i)));
  assert.equal(new Set(ids(planDay(i))).size, planDay(i).blocks.length);
});

test('never plans more work than the daily cap leaves', () => {
  const plan = planDay(
    input({ tasks: [task('a', 120, { date: DATE, time: '21:00' }), task('b', 120)], state: stateWith({ dailyCapMinutes: 180 }), workedMinutesToday: 60 }),
  );
  assert.equal(workTotal(plan.blocks), 120);
  assert.equal(workTotal(plan.blocks, 'a'), 120);
  assert.equal(workTotal(plan.blocks, 'b'), 0);
});

test('a spent cap plans no work and flags what is due today', () => {
  const plan = planDay(
    input({ tasks: [task('a', 60, { date: DATE, time: '21:00' }), task('b', 60, { date: '2026-12-20' })], workedMinutesToday: 180 }),
  );
  assert.equal(work(plan.blocks).length, 0);
  assert.deepEqual(plan.atRisk, ['a']);
});

test('works around pinned blocks and never straddles them', () => {
  const plan = planDay(
    input({
      tasks: [task('a', 150)],
      pinned: [{ id: 'p', assignmentId: 'other', date: DATE, start: '15:30', end: '16:30' }],
      state: stateWith({ dailyCapMinutes: 300 }),
    }),
  );
  assert.equal(workTotal(plan.blocks), 150);
  for (const b of work(plan.blocks)) {
    assert.ok(b.end <= '15:30' || b.start >= '16:30', `${b.id} touches the pinned block`);
  }
  assertNoOverlap(plan.blocks);
  // A pinned block on another date doesn't matter.
  const other = planDay(input({ tasks: [task('a', 30)], pinned: [{ id: 'p', date: '2026-12-16', start: '15:00', end: '16:00', title: 'x' }] }));
  assert.equal(work(other.blocks)[0].start, '15:00');
});

test('skips a gap that is too small for a minimum block', () => {
  const plan = planDay(
    input({
      tasks: [task('a', 60)],
      pinned: [{ id: 'p', date: DATE, start: '15:20', end: '16:00', title: 'Practice' }],
    }),
  );
  // 15:00 to 15:20 is only 20 minutes, so the first block waits until 16:00.
  assert.equal(work(plan.blocks)[0].start, '16:00');
});

test('protected blocks are avoided and appear in the plan', () => {
  const state = stateWith({}, { protectedBlocks: [{ id: 'dinner', date: DATE, start: '18:00', end: '19:00', label: 'Dinner' }] });
  const plan = planDay(input({ now: '17:00', tasks: [task('a', 120)], state }));
  const protectedBlocks = plan.blocks.filter((b) => b.kind === 'protected');
  assert.deepEqual(protectedBlocks.map((b) => [b.id, b.title, b.start, b.end]), [['dinner', 'Dinner', '18:00', '19:00']]);
  for (const b of work(plan.blocks)) assert.ok(b.end <= '18:00' || b.start >= '19:00', `${b.id} touches dinner`);
  assert.equal(workTotal(plan.blocks), 120);
  assertNoOverlap(plan.blocks);
});

test('protected blocks on other dates are ignored', () => {
  const state = stateWith({}, { protectedBlocks: [{ id: 'x', date: '2026-12-16', start: '15:00', end: '23:00', label: 'Trip' }] });
  const plan = planDay(input({ tasks: [task('a', 30)], state }));
  assert.equal(plan.blocks.filter((b) => b.kind === 'protected').length, 0);
  assert.equal(work(plan.blocks)[0].start, '15:00');
});

test('never plans past bedtime', () => {
  const plan = planDay(input({ now: '21:30', tasks: [task('a', 120, { date: '2026-12-16' })], state: stateWith({ bedtime: '22:30' }) }));
  assert.ok(plan.blocks.length > 0);
  for (const b of plan.blocks) assert.ok(b.end <= '22:30');
  assert.ok(workTotal(plan.blocks) <= 60);
  const late = planDay(input({ now: '23:00', tasks: [task('a', 30)] }));
  assert.equal(workTotal(late.blocks), 30);
});

test('never runs past midnight when bedtime is late', () => {
  const plan = planDay(input({ now: '23:00', tasks: [task('a', 120)], state: stateWith({ bedtime: '23:59', dailyCapMinutes: 300 }) }));
  for (const b of plan.blocks) assert.ok(b.end <= '23:59');
});

test('re-plans after finishing early: later now, less remaining', () => {
  const tasks = [task('a', 100, { date: DATE, time: '20:00' }), task('b', 50, { date: DATE, time: '22:00' })];
  const before = planDay(input({ now: '15:00', tasks }));
  assert.equal(workTotal(before.blocks, 'a'), 100);
  const after = planDay(
    input({ now: '16:10', tasks: [task('a', 45, tasks[0].due), tasks[1]], workedMinutesToday: 55 }),
  );
  assert.equal(workTotal(after.blocks, 'a'), 45);
  assert.equal(workTotal(after.blocks, 'b'), 50);
  assert.ok(after.blocks.every((b) => b.start >= '16:10'));
  assert.equal(after.now?.start, '16:10');
  assert.deepEqual(after.atRisk, []);
});

test('a dinner break from applyPlanEvent moves the work around it', () => {
  const tasks = [task('a', 120, { date: '2026-12-16' })];
  const state = applyPlanEvent(initialPlannerState, { type: 'break', minutes: 60, label: 'Dinner' }, { date: DATE, now: '18:00' });
  assert.equal(state.protectedBlocks.length, 1);
  assert.deepEqual(
    [state.protectedBlocks[0].date, state.protectedBlocks[0].start, state.protectedBlocks[0].end, state.protectedBlocks[0].label],
    [DATE, '18:00', '19:00', 'Dinner'],
  );
  const plan = planDay(input({ now: '18:00', tasks, state }));
  assert.equal(plan.now?.kind, 'protected');
  assert.equal(plan.now?.title, 'Dinner');
  assert.equal(plan.next?.start, '19:00');
  for (const b of work(plan.blocks)) assert.ok(b.start >= '19:00');
  assert.equal(workTotal(plan.blocks), 120);
});

test('a missed block just re-plans from now', () => {
  const tasks = [task('a', 60, { date: DATE, time: '21:00' })];
  const planned = planDay(input({ now: '15:00', tasks }));
  const oldStart = work(planned.blocks)[0].start;
  assert.equal(oldStart, '15:00');
  const replanned = planDay(input({ now: '15:20', tasks }));
  assert.equal(replanned.now?.start, '15:20');
  assert.equal(workTotal(replanned.blocks), 60);
  assert.ok(replanned.blocks.every((b) => b.start >= '15:20'));
  assert.deepEqual(replanned.atRisk, []);
});

test('flags an assignment that cannot fit before it is due', () => {
  const plan = planDay(
    input({ now: '19:00', tasks: [task('big', 120, { date: DATE, time: '21:00' }), task('fine', 30, { date: '2026-12-20' })] }),
  );
  assert.deepEqual(plan.atRisk, ['big']);
  assert.ok(workTotal(plan.blocks, 'big') < 120);
  for (const b of work(plan.blocks, 'big')) assert.ok(b.end <= '21:00');
  assert.equal(workTotal(plan.blocks, 'fine'), 30);
});

test('flags a due-today task that got no time at all', () => {
  const state = stateWith({}, { protectedBlocks: [{ id: 'n', date: DATE, start: '15:00', end: '22:30', label: 'Out' }] });
  const plan = planDay(input({ tasks: [task('a', 30, { date: DATE, time: '20:00' })], state }));
  assert.deepEqual(plan.atRisk, ['a']);
});

test('an overdue task is flagged but still planned; later due dates are not flagged', () => {
  const plan = planDay(input({ tasks: [task('late', 30, { date: '2026-12-14' }), task('far', 600, { date: '2026-12-30' })] }));
  assert.deepEqual(plan.atRisk, ['late']);
  assert.equal(workTotal(plan.blocks, 'late'), 30);
});

test('now is the block under the clock and next is the first work block after it', () => {
  const plan = planDay(input({ now: '15:10', tasks: [task('a', 40), task('b', 40)] }));
  assert.equal(plan.now?.assignmentId, 'a');
  assert.equal(plan.now?.start, '15:10');
  assert.equal(plan.next?.assignmentId, 'b');
  assert.equal(plan.next?.kind, 'work');
  assert.ok(plan.next!.start >= plan.now!.end);
});

test('with nothing to do there is no now or next', () => {
  const plan = planDay(input());
  assert.deepEqual(plan, { blocks: [], atRisk: [], now: undefined, next: undefined });
});

test('next is undefined when now is the last work block', () => {
  const plan = planDay(input({ tasks: [task('a', 30)] }));
  assert.equal(plan.now?.assignmentId, 'a');
  assert.equal(plan.next, undefined);
});

test('applyPlanEvent: protect uses the event date or today', () => {
  const at = { date: DATE, now: '12:00' };
  const today = applyPlanEvent(initialPlannerState, { type: 'protect', start: '19:00', end: '20:00', label: 'Game' }, at);
  assert.equal(today.protectedBlocks[0].date, DATE);
  const other = applyPlanEvent(today, { type: 'protect', date: '2026-12-18', start: '19:00', end: '20:00', label: 'Recital' }, at);
  assert.equal(other.protectedBlocks.length, 2);
  assert.equal(other.protectedBlocks[1].date, '2026-12-18');
  assert.equal(other.protectedBlocks[1].label, 'Recital');
});

test('applyPlanEvent: break defaults its label and stops at midnight', () => {
  const at = { date: DATE, now: '23:30' };
  const state = applyPlanEvent(initialPlannerState, { type: 'break', minutes: 60 }, at);
  assert.equal(state.protectedBlocks[0].label, 'Break');
  assert.equal(state.protectedBlocks[0].end, '23:59');
});

test('applyPlanEvent: skip adds an ID once', () => {
  const at = { date: DATE, now: '12:00' };
  const once = applyPlanEvent(initialPlannerState, { type: 'skip', assignmentId: 'a' }, at);
  const twice = applyPlanEvent(once, { type: 'skip', assignmentId: 'a' }, at);
  assert.deepEqual(twice.skipped, ['a']);
  const plan = planDay(input({ tasks: [task('a', 30), task('b', 30)], state: twice }));
  assert.deepEqual([...new Set(work(plan.blocks).map((b) => b.assignmentId))], ['b']);
});

test('applyPlanEvent: cap clamps to 0..720', () => {
  const at = { date: DATE, now: '12:00' };
  assert.equal(applyPlanEvent(initialPlannerState, { type: 'cap', minutes: 90 }, at).settings.dailyCapMinutes, 90);
  assert.equal(applyPlanEvent(initialPlannerState, { type: 'cap', minutes: -20 }, at).settings.dailyCapMinutes, 0);
  assert.equal(applyPlanEvent(initialPlannerState, { type: 'cap', minutes: 5000 }, at).settings.dailyCapMinutes, 720);
});

test('does not mutate its inputs', () => {
  const tasks = [task('a', 90, { date: DATE, time: '21:00' }), task('b', 40)];
  const pinned = [{ id: 'p', date: DATE, start: '17:00', end: '17:30', title: 'Lesson' }];
  const state = stateWith({}, { protectedBlocks: [{ id: 'd', date: DATE, start: '18:00', end: '19:00', label: 'Dinner' }], skipped: ['z'] });
  const i = input({ tasks, pinned, state });
  const snapshot = structuredClone(i);
  planDay(i);
  assert.deepEqual(i, snapshot);

  const stateSnapshot = structuredClone(state);
  const events = [
    { type: 'break', minutes: 30 },
    { type: 'protect', start: '20:00', end: '21:00', label: 'Call' },
    { type: 'skip', assignmentId: 'a' },
    { type: 'cap', minutes: 60 },
  ] as const;
  for (const event of events) {
    const out = applyPlanEvent(state, event, { date: DATE, now: '16:00' });
    assert.notEqual(out, state);
    assert.deepEqual(state, stateSnapshot);
  }
  const initialSnapshot = structuredClone(initialPlannerState);
  applyPlanEvent(initialPlannerState, { type: 'skip', assignmentId: 'q' }, { date: DATE, now: '16:00' });
  assert.deepEqual(initialPlannerState, initialSnapshot);
});

// workStart, parts and best hours

const hours = (blocks: PlannedBlock[]) => work(blocks).map((b) => b.start.slice(0, 2));

test('defaults to an afternoon window and never plans before it', () => {
  assert.equal(DEFAULT_PLAN_SETTINGS.workStart, '15:00');
  const plan = planDay(input({ now: '09:00', tasks: [task('a', 60)] }));
  assert.equal(work(plan.blocks)[0].start, '15:00');
  assert.equal(plan.next?.start, '15:00');
});

test('plans from now when now is later than workStart', () => {
  const plan = planDay(input({ now: '17:20', tasks: [task('a', 60)] }));
  assert.equal(work(plan.blocks)[0].start, '17:20');
});

test('a custom workStart moves the window', () => {
  const plan = planDay(input({ now: '08:00', tasks: [task('a', 30)], state: stateWith({ workStart: '16:30' }) }));
  assert.equal(work(plan.blocks)[0].start, '16:30');
});

test('splitTask makes equal parts with the same difficulty, and drops done ones', () => {
  const base = { assignmentId: 'essay', title: 'Essay', course: 'ENG', difficulty: 7 };
  const parts = splitTask(base, 120, 3, (i) => (i === 1 ? { logged: 0, done: true } : i === 2 ? { logged: 15, done: false } : { logged: 0, done: false }));
  assert.deepEqual(parts.map((p) => p.part), [{ index: 1, count: 3 }, { index: 2, count: 3 }, { index: 3, count: 3 }]);
  assert.deepEqual(parts.map((p) => p.remainingMinutes), [0, 25, 40]);
  assert.ok(parts.every((p) => p.difficulty === 7));
});

test('schedules each part as its own task, in order, with split minutes', () => {
  const base = { assignmentId: 'essay', title: 'Essay', course: 'ENG', difficulty: 6 };
  const parts = splitTask(base, 120, 3, () => ({ logged: 0, done: false }));
  const plan = planDay(
    input({ tasks: [task('other', 30, { date: '2026-12-17' }), ...parts.reverse()], state: stateWith({ dailyCapMinutes: 600 }) }),
  );
  const essay = work(plan.blocks, 'essay');
  assert.equal(workTotal(plan.blocks, 'essay'), 120);
  for (const index of [1, 2, 3]) {
    const mine = essay.filter((b) => b.part?.index === index);
    assert.equal(mine.reduce((sum, b) => sum + length(b), 0), 40);
    assert.ok(mine.every((b) => b.part?.count === 3));
  }
  const order = essay.map((b) => b.part?.index);
  assert.deepEqual(order, [...order].sort());
  assertNoOverlap(plan.blocks);
});

const evening = (quality: Record<number, number>) => quality;
const hardEasy = [
  { ...task('easy', 50, { date: '2026-12-16' }), difficulty: 2 },
  { ...task('hard', 50, { date: '2026-12-16' }), difficulty: 9 },
];

test('puts the hardest work into the best hour of the planned stretch', () => {
  const plan = planDay(
    input({ tasks: hardEasy, hourQuality: evening({ 15: 1, 16: 2, 17: 1, 18: 1, 19: 1, 20: 1, 21: 1, 22: 1 }) }),
  );
  const hard = work(plan.blocks, 'hard')[0];
  const easy = work(plan.blocks, 'easy')[0];
  assert.ok(easy.start < hard.start, 'easy work fills the weaker hour first');
  assert.equal(hard.start >= '15:30' && hard.start < '17:00', true);
  assert.equal(workTotal(plan.blocks, 'hard'), 50);
  assert.equal(workTotal(plan.blocks, 'easy'), 50);
  assertNoOverlap(plan.blocks);
});

test('keeps parts in order when they chase the best hours', () => {
  const parts = splitTask({ assignmentId: 'essay', title: 'Essay', course: 'ENG', difficulty: 8 }, 100, 2, () => ({ logged: 0, done: false }));
  const plan = planDay(
    input({
      tasks: [...parts],
      state: stateWith({ dailyCapMinutes: 600 }),
      hourQuality: evening({ 15: 1, 16: 1, 17: 1, 18: 1, 19: 1, 20: 1, 21: 2, 22: 1 }),
    }),
  );
  const [first, second] = [1, 2].map((i) => work(plan.blocks).filter((b) => b.part?.index === i));
  assert.ok(first.at(-1)!.end <= second[0].start);
  assert.equal(workTotal(plan.blocks), 100);
});

test('best hours never leave the student idle now', () => {
  const plan = planDay(
    input({ tasks: [{ ...task('only', 50), difficulty: 9 }], hourQuality: evening({ 15: 1, 16: 1, 17: 1, 18: 1, 19: 3, 20: 1, 21: 1, 22: 1 }) }),
  );
  const first = work(plan.blocks)[0];
  assert.equal(first.start, '15:00');
});

test('best hours never push a task past its due time', () => {
  const plan = planDay(
    input({
      tasks: [{ ...task('due', 50, { date: DATE, time: '17:00' }), difficulty: 9 }],
      hourQuality: evening({ 15: 1, 16: 1, 17: 1, 18: 1, 19: 3, 20: 1, 21: 1, 22: 1 }),
    }),
  );
  assert.ok(work(plan.blocks).every((b) => b.end <= '17:00'));
  assert.deepEqual(plan.atRisk, []);
});

test('with no hour data the plan equals today\'s', () => {
  const tasks = [
    { ...task('a', 90, { date: '2026-12-16' }), difficulty: 3 },
    { ...task('b', 60, { date: '2026-12-17' }), difficulty: 9 },
  ];
  const plain = planDay(input({ tasks }));
  assert.deepEqual(planDay(input({ tasks, hourQuality: {} })), plain);
  assert.deepEqual(planDay(input({ tasks, hourQuality: { 19: 1, 20: 1 } })), plain);
  assert.deepEqual(hours(plain.blocks)[0], '15');
});

test('calendar events are never planned over, and show on the day', () => {
  const plan = planDay(
    input({
      tasks: [task('a', 120)],
      calendar: [{ id: 'practice', title: 'Swim practice', start: '15:30', end: '17:00' }],
    }),
  );
  const event = plan.blocks.find((b) => b.kind === 'event');
  assert.equal(event?.title, 'Swim practice');
  for (const b of work(plan.blocks)) {
    assert.ok(b.end <= '15:30' || b.start >= '17:00', `${b.start}-${b.end} runs into practice`);
  }
  assert.equal(workTotal(plan.blocks, 'a'), 120);
  assertNoOverlap(plan.blocks.filter((b) => b.kind !== 'break'));
});

test('a calendar event that already ended is left off the day', () => {
  const plan = planDay(input({ now: '18:00', calendar: [{ id: 'e', title: 'Club', start: '15:00', end: '16:00' }] }));
  assert.equal(plan.blocks.filter((b) => b.kind === 'event').length, 0);
});

test('plans Sunday evening into Monday without crossing midnight', () => {
  const plan = planDay(input({ date: '2026-12-20', now: '23:30', tasks: [task('a', 70)], state: stateWith({ bedtime: '01:30', dailyCapMinutes: 120 }) }));
  assert.equal(workTotal(plan.blocks), 70);
  assert.ok(work(plan.blocks).some((b) => b.date === '2026-12-21'));
  assert.ok(plan.blocks.every((b) => b.end > b.start));
  assert.equal(plan.next?.date, '2026-12-21');
});

test('respects deadlines before and after midnight and the remaining cap', () => {
  const plan = planDay(input({ now: '23:20', tasks: [task('tonight', 60, { date: DATE }), task('morning', 60, { date: '2026-12-16', time: '00:40' })], state: stateWith({ bedtime: '01:00', dailyCapMinutes: 100 }), workedMinutesToday: 20 }));
  assert.ok(work(plan.blocks, 'tonight').every((b) => b.date === DATE && b.end <= '23:59'));
  assert.ok(work(plan.blocks, 'morning').every((b) => b.date === DATE || b.end <= '00:40'));
  assert.ok(workTotal(plan.blocks) <= 80);
  assert.ok(plan.atRisk.includes('tonight'));
});

test('uses the evening date after midnight and avoids next-day pinned, protected and calendar blocks', () => {
  const date = '2026-12-16';
  const state = stateWith({ bedtime: '03:00' }, { protectedBlocks: [{ id: 'd', date, start: '00:30', end: '01:30', label: 'Dinner' }] });
  const plan = planDay(input({ date, eveningDate: DATE, now: '00:30', tasks: [task('a', 30)], state, pinned: [{ id: 'p', date, start: '01:30', end: '02:00' }], calendar: [{ id: 'c', date, title: 'Event', start: '02:00', end: '02:30' }] }));
  assert.equal(plan.now?.title, 'Dinner');
  assert.equal(plan.next?.start, '02:30');
  assert.equal(plan.next?.date, date);
});

test('a five-minute sliver before the round closes is left empty', () => {
  const plan = planDay(input({ date: '2026-12-16', eveningDate: DATE, now: '07:55', tasks: [task('a', 30)], state: stateWith({ bedtime: '08:00' }) }));
  assert.deepEqual(work(plan.blocks), []);
});

test('a change at 00:30 starts immediately and a late change spans both dates', () => {
  const state = applyPlanEvent(stateWith({ bedtime: '03:00' }), { type: 'break', minutes: 60, label: 'Dinner' }, { date: '2026-12-16', now: '00:30' });
  const plan = planDay(input({ date: '2026-12-16', eveningDate: DATE, now: '00:30', tasks: [task('a', 30)], state }));
  assert.equal(plan.now?.title, 'Dinner');
  assert.equal(plan.next?.start, '01:30');
  const crossing = applyPlanEvent(state, { type: 'break', minutes: 60 }, { date: DATE, now: '23:30' });
  assert.ok(crossing.protectedBlocks.some((b) => b.date === '2026-12-16' && b.start === '00:00' && b.end === '00:30'));
});

test('hour quality uses the clock hour after midnight', () => {
  const plan = planDay(input({ now: '23:00', tasks: [{ ...task('easy', 50), difficulty: 1 }, { ...task('hard', 50), difficulty: 9 }], state: stateWith({ bedtime: '02:00' }), hourQuality: { 23: 1, 0: 3, 1: 1 } }));
  assert.equal(work(plan.blocks, 'hard')[0].date, '2026-12-16');
});

test('the default bedtime is midnight and a break stays reserved across it', () => {
  assert.equal(DEFAULT_PLAN_SETTINGS.bedtime, '00:00');
  const plan = planDay(input({ now: '23:29', tasks: [task('a', 60)], state: stateWith({ bedtime: '01:00', maxBlockMinutes: 30, shortBreakMinutes: 5 }) }));
  const blocks = work(plan.blocks);
  assert.equal(blocks[0].end, '23:59');
  assert.equal(blocks[1].start, '00:04');
});

test('pins replace only the assignment minutes they cover', () => {
  const pinned = [{ id: 'essay', assignmentId: 'a', date: DATE, start: '17:00', end: '17:35' }];
  const plan = planDay(input({ tasks: [task('a', 60), task('b', 25)], pinned }));
  assert.equal(workTotal(plan.blocks, 'a'), 25);
  assert.equal(workTotal(plan.blocks, 'b'), 25);
  assert.ok(plan.blocks.every((block) => block.id !== 'essay'));
  const finished = planDay(input({ tasks: [task('a', 20, { date: DATE })], pinned }));
  assert.equal(workTotal(finished.blocks, 'a'), 0);
  assert.deepEqual(finished.atRisk, []);
});

test('next morning pins count before midnight, even beyond bedtime, and stop at 8 am', () => {
  const date = '2026-12-16';
  const pins = [
    { id: 'early', assignmentId: 'a', date, start: '01:00', end: '01:25' },
    { id: 'late', assignmentId: 'a', date, start: '08:00', end: '08:20' },
    { id: 'previous-evening', assignmentId: 'a', date: DATE, start: '07:00', end: '07:20' },
  ];
  const before = planDay(input({ tasks: [task('a', 50)], pinned: pins }));
  assert.equal(workTotal(before.blocks, 'a'), 25);
  const after = planDay(input({
    date,
    eveningDate: DATE,
    now: '01:00',
    state: stateWith({ bedtime: '03:00' }),
    tasks: [task('a', 50)],
    pinned: pins,
  }));
  assert.equal(workTotal(after.blocks, 'a'), 25);
  assert.equal(work(after.blocks)[0].start, '01:25');
});

test('a labeled pin credits its own part before an unlabeled pin', () => {
  const tasks = splitTask({ assignmentId: 'essay', title: 'Essay', course: 'ENG' }, 120, 3,
    () => ({ logged: 0, done: false }));
  const pinned = [
    { id: 'generic', assignmentId: 'essay', date: DATE, start: '18:00', end: '18:15' },
    { id: 'part', assignmentId: 'essay', title: 'Essay, part 2 of 3', date: DATE, start: '18:15', end: '18:55' },
  ];
  const plan = planDay(input({ tasks, pinned }));
  assert.deepEqual(work(plan.blocks).map((block) => [block.part?.index, length(block)]), [[1, 25], [3, 40]]);
  assert.deepEqual(tasks.map((part) => part.remainingMinutes), [40, 40, 40]);
});

test('counts a pin that ends at midnight without occupying the following date', () => {
  const state = stateWith({ bedtime: '02:00' });
  const pinned = [{ id: 'midnight', date: DATE, start: '23:30', end: '00:00', assignmentId: 'a' }];
  const plan = planDay(input({ now: '23:30', tasks: [task('a', 50)], pinned, state }));
  const mine = work(plan.blocks, 'a');
  assert.equal(workTotal(mine), 20);
  assert.equal(mine[0].date, '2026-12-16');
  assert.equal(mine[0].start, '00:00');
});

// Places and trips

const placesWith = (changes: Partial<Places> = {}): Places => ({ ...DEFAULT_PLACES, schoolEnd: { ...DEFAULT_PLACES.schoolEnd }, saved: {}, ...changes });
const GYM = { id: 'gym', title: 'Practice', start: '18:00', end: '20:00', location: 'Riverside Gym, 900 Riverside Ave' };
const fixed = (blocks: PlannedBlock[]) => blocks.filter((b) => b.kind === 'event').map((b) => [b.id, b.title, b.start, b.end]);

test('no work is planned before the student is home from school, and the trip is a fixed block', () => {
  const plan = planDay(input({ tasks: [task('a', 60)], places: placesWith() }));
  assert.deepEqual(fixed(plan.blocks), [['travel-home-school', 'Head home', '15:00', '15:40']]);
  assert.equal(work(plan.blocks)[0].start, '15:40');
  assert.equal(plan.next?.start, '15:40');
});

test('a later school end and a longer commute move the start', () => {
  const schoolEnd = { mon: '14:00', tue: '16:30', wed: '15:00', thu: '15:00', fri: '15:00' };
  const plan = planDay(input({ tasks: [task('a', 60)], places: placesWith({ commute: 60, schoolEnd }) }));
  assert.equal(work(plan.blocks)[0].start, '17:45');
  // Monday ends early: the trip still runs past 3 pm, so work waits for it.
  const monday = planDay(input({ date: '2026-12-14', tasks: [task('a', 60)], places: placesWith({ commute: 60, schoolEnd }) }));
  assert.equal(work(monday.blocks)[0].start, '15:15');
  assert.deepEqual(fixed(monday.blocks), [['travel-home-school', 'Head home', '14:00', '15:15']]);
});

test('a day off has no trip and keeps the usual start', () => {
  const schoolEnd = { mon: '15:00', tue: null, wed: '15:00', thu: '15:00', fri: '15:00' };
  const plan = planDay(input({ tasks: [task('a', 60)], places: placesWith({ schoolEnd }) }));
  assert.equal(work(plan.blocks)[0].start, '15:00');
  assert.deepEqual(plan.blocks.filter((b) => b.kind === 'event'), []);
});

test('weekends start at 9 am with no school trip', () => {
  const plan = planDay(input({ date: '2026-12-20', now: '08:00', tasks: [task('a', 60)], places: placesWith() }));
  assert.equal(work(plan.blocks)[0].start, '09:00');
  assert.equal(plan.blocks.filter((b) => b.kind === 'event').length, 0);
  const without = planDay(input({ date: '2026-12-19', now: '08:00', tasks: [task('a', 60)] }));
  assert.equal(work(without.blocks)[0].start, '09:00');
});

test('trips to an event are busy time, end when it starts, and are never planned over', () => {
  const plan = planDay(
    input({ tasks: [task('a', 150)], calendar: [GYM], state: stateWith({ dailyCapMinutes: 300 }), places: placesWith() }),
  );
  assert.deepEqual(fixed(plan.blocks), [
    ['travel-home-school', 'Head home', '15:00', '15:40'],
    ['travel-gym', 'Go to Riverside Gym', '17:20', '18:00'],
    ['cal-gym-2026-12-15', 'Practice', '18:00', '20:00'],
    ['travel-home-gym', 'Head home', '20:00', '20:40'],
  ]);
  assert.equal(workTotal(plan.blocks), 150);
  for (const b of work(plan.blocks)) assert.ok(b.start >= '15:40' && (b.end <= '17:20' || b.start >= '20:40'), `${b.start}-${b.end} runs into a trip`);
  assertNoOverlap(plan.blocks.filter((b) => b.kind !== 'break'));
});

test('trips that already ended are left off the day, like events', () => {
  const plan = planDay(input({ date: '2026-12-16', eveningDate: DATE, now: '00:10', tasks: [task('a', 60)], state: stateWith({ bedtime: '02:00' }), places: placesWith() }));
  assert.deepEqual(plan.blocks.filter((b) => b.kind === 'event'), []);
  assert.equal(work(plan.blocks)[0].start, '00:10');
});

test('without places the planner plans no trips and school sets no start', () => {
  const plan = planDay(input({ tasks: [task('a', 60)], calendar: [GYM] }));
  assert.equal(work(plan.blocks)[0].start, '15:00');
  assert.deepEqual(plan.blocks.filter((b) => b.kind === 'event').map((b) => b.id), ['cal-gym-2026-12-15']);
});

test('an event at home or online adds no trip', () => {
  const home = placesWith({ home: '12 Oak St' });
  const plan = planDay(
    input({ tasks: [task('a', 60)], places: home, calendar: [{ ...GYM, location: '12 Oak Street' }, { ...GYM, id: 'call', title: 'Call', start: '20:00', end: '20:30', location: 'Zoom' }] }),
  );
  assert.deepEqual(fixed(plan.blocks).filter(([id]) => id.startsWith('travel-')), [
    ['travel-home-school', 'Head home', '15:00', '15:40'],
    ['travel-gym', 'Head home', '17:50', '18:00'],
  ]);
});
