import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { planDay, initialPlannerState, DEFAULT_PLAN_SETTINGS } from '../src/index.ts';
import type { PlanInput, PlannedBlock } from '../src/index.ts';

const date = '2026-12-15';
const nextDate = '2026-12-16';
const time = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minute = (b: { date: string; start: string }) => (b.date === nextDate ? 1440 : 0) + Number(b.start.slice(0, 2)) * 60 + Number(b.start.slice(3));
const end = (b: PlannedBlock) => minute({ date: b.date, start: b.end });
const base = (): PlanInput => ({ date, now: '15:00', tasks: [], pinned: [], state: { ...initialPlannerState, protectedBlocks: [], skipped: [], settings: { ...DEFAULT_PLAN_SETTINGS } }, workedMinutesToday: 0 });

test('reports unplaced work, including skipped and pin-credited parts', () => {
  const i = base();
  i.tasks = [{ assignmentId: 'a', title: 'A', remainingMinutes: 100 }, { assignmentId: 'b', title: 'B', remainingMinutes: 35 }];
  i.pinned = [{ id: 'p', assignmentId: 'a', date, start: '16:00', end: '16:30' }];
  i.state.skipped = ['b'];
  i.state.settings.dailyCapMinutes = 20;
  const p = planDay(i);
  assert.deepEqual(p.unplaced, [{ assignmentId: 'a', title: 'A', minutes: 50, reason: 'not-fit' }, { assignmentId: 'b', title: 'B', minutes: 35, reason: 'skipped' }]);
});

test('overlapping fixed blocks and pins remain busy and displayed blocks do not overlap', () => {
  const i = base();
  i.tasks = [{ assignmentId: 'a', title: 'A', remainingMinutes: 90 }];
  i.pinned = [{ id: 'p', date, start: '15:30', end: '16:00' }];
  i.state.protectedBlocks = [{ id: 'x', date, start: '15:00', end: '16:30', label: 'Fixed' }];
  i.calendar = [{ id: 'c', title: 'Event', start: '16:00', end: '17:00' }];
  const p = planDay(i);
  for (let n = 1; n < p.blocks.length; n++) assert.ok(end(p.blocks[n - 1]) <= minute(p.blocks[n]));
  assert.ok(p.blocks.filter(b => b.kind === 'work').every(b => minute(b) >= 17 * 60));
});

test('seeded schedules conserve minutes, avoid collisions, and respect limits', () => {
  let seed = 18479;
  const rand = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  for (let run = 0; run < 500; run++) {
    const i = base();
    const overnight = run % 3 === 0;
    const start = overnight ? 22 * 60 + rand(90) : 12 * 60 + rand(240);
    const finish = overnight ? 1440 + 30 + rand(150) : start + 60 + rand(Math.max(1, 23 * 60 + 59 - start - 60));
    i.now = time(start); i.state.settings.workStart = time(start); i.state.settings.bedtime = time(finish);
    i.state.settings.dailyCapMinutes = rand(241); i.workedMinutesToday = rand(61);
    i.state.settings.minBlockMinutes = 15 + rand(16); i.state.settings.maxBlockMinutes = 35 + rand(31); i.state.settings.shortBreakMinutes = rand(11);
    i.tasks = Array.from({ length: 1 + rand(6) }, (_, n) => ({ assignmentId: `t${n}`, title: `Task ${n}`, remainingMinutes: 1 + rand(140) }));
    for (let n = 0; n < 3; n++) {
      const from = start + rand(Math.max(1, finish - start - 30));
      const to = Math.min(from + 10 + rand(50), from < 1440 ? 1439 : finish, finish);
      if (to <= from) continue;
      const day = from >= 1440 ? nextDate : date;
      if (n === 0) i.pinned.push({ id: 'pin', date: day, start: time(from), end: time(to) });
      if (n === 1) i.state.protectedBlocks.push({ id: 'fixed', date: day, start: time(from), end: time(to), label: 'Fixed' });
      if (n === 2) i.calendar = [{ id: 'event', date: day, start: time(from), end: time(to), title: 'Event' }];
    }
    if (run % 2) i.hourQuality = { 12: 1, 15: 3, 23: 2, 0: 4, 1: 1 };
    const plan = planDay(i);
    const work = plan.blocks.filter(b => b.kind === 'work');
    for (let n = 1; n < plan.blocks.length; n++) assert.ok(end(plan.blocks[n - 1]) <= minute(plan.blocks[n]));
    for (const b of work) {
      assert.ok(minute(b) >= start);
      assert.ok(end(b) <= finish);
      for (const pin of i.pinned) assert.ok(end(b) <= minute(pin) || minute(b) >= minute({ date: pin.date, start: pin.end }));
    }
    const placed = work.reduce((sum, b) => sum + end(b) - minute(b), 0);
    const missing = plan.unplaced.reduce((sum, t) => sum + t.minutes, 0);
    assert.ok(placed <= Math.max(0, i.state.settings.dailyCapMinutes - i.workedMinutesToday));
    assert.equal(placed + missing, i.tasks.reduce((sum, t) => sum + t.remainingMinutes, 0));
  }
});

test('fixed spans and pins crossing midnight block the next day', () => {
  const i = base();
  i.now = '23:00'; i.state.settings.bedtime = '02:00';
  i.pinned = [{ id: 'pin', date, start: '23:30', end: '00:30' }];
  i.state.protectedBlocks = [{ id: 'fixed', date, start: '00:40', end: '01:00', label: 'Earlier' }, { id: 'overnight', date, start: '23:45', end: '01:00', label: 'Overnight' }];
  i.tasks = [{ assignmentId: 'a', title: 'A', remainingMinutes: 60 }];
  const p = planDay(i);
  const work = p.blocks.filter(b => b.kind === 'work');
  assert.ok(work.every(b => end(b) <= 1410 || minute(b) >= 1500));
  for (let n = 1; n < p.blocks.length; n++) assert.ok(end(p.blocks[n - 1]) <= minute(p.blocks[n]));
});

test('fractional task minutes round up after pin credit', () => {
  const i = base();
  i.tasks = [{ assignmentId: 'a', title: 'A', remainingMinutes: 30.4 }];
  i.state.settings.dailyCapMinutes = 10;
  const p = planDay(i);
  assert.equal(p.unplaced[0].minutes, 21);
});
