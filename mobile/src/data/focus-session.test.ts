import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FORMULAS_PENDING, defaultMinutes } from './focus-formulas.ts';
import {
  addUnlock,
  allowanceUsed,
  endSession,
  isPaused,
  pauseSession,
  resumeSession,
  startSession,
  summarize,
} from './focus-session.ts';

const target = { assignmentId: 'a1', title: 'Lab report', course: 'Chemistry', difficulty: 6 };
// Built from local parts so the dates hold in any time zone.
const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

test('a new session starts open with no unlocks', () => {
  const now = at(2026, 12, 15, 16);
  const session = startSession(target, now, 's1');
  assert.deepEqual(session, {
    id: 's1',
    assignmentId: 'a1',
    title: 'Lab report',
    course: 'Chemistry',
    difficulty: 6,
    startedAt: now,
    unlocks: [],
    pauses: [],
  });
});

test('addUnlock appends without changing the original session', () => {
  const session = startSession(target, at(2026, 12, 15, 16), 's1');
  const one = addUnlock(session, 10, at(2026, 12, 15, 16, 20), 'u1');
  const two = addUnlock(one, 5, at(2026, 12, 15, 16, 40), 'u2', 'screen-time');
  assert.equal(session.unlocks.length, 0);
  assert.equal(one.unlocks.length, 1);
  assert.deepEqual(one.unlocks[0], { id: 'u1', startedAt: at(2026, 12, 15, 16, 20), minutes: 10, source: 'talon' });
  assert.deepEqual(
    two.unlocks.map((u) => [u.id, u.minutes, u.source]),
    [
      ['u1', 10, 'talon'],
      ['u2', 5, 'screen-time'],
    ],
  );
});

test('unlock minutes must be a whole number from 1 to 60', () => {
  const session = startSession(target, 1000, 's1');
  for (const bad of [0, -5, 61, 100, 2.5, NaN, Infinity]) {
    assert.throws(() => addUnlock(session, bad, 2000, 'u'), /minutes/, `minutes ${bad}`);
  }
  assert.equal(addUnlock(session, 1, 2000, 'u').unlocks[0].minutes, 1);
  assert.equal(addUnlock(session, 60, 2000, 'u').unlocks[0].minutes, 60);
});

test('an ended session takes no more unlocks', () => {
  const ended = endSession(startSession(target, 1000, 's1'), 5000, 'done');
  assert.throws(() => addUnlock(ended, 10, 6000, 'u'), /ended/);
});

test('endSession records the time and reason, and ending twice changes nothing', () => {
  const session = startSession(target, 1000, 's1');
  const ended = endSession(session, 5000, 'submitted');
  assert.equal(ended.endedAt, 5000);
  assert.equal(ended.endReason, 'submitted');
  assert.equal(session.endedAt, undefined);
  const again = endSession(ended, 9000, 'abandoned');
  assert.equal(again, ended);
  assert.equal(again.endedAt, 5000);
  assert.equal(again.endReason, 'submitted');
});

test('allowanceUsed sums unlock minutes for sessions that started on the date', () => {
  const monday = addUnlock(addUnlock(startSession(target, at(2026, 12, 14, 16), 'm'), 10, at(2026, 12, 14, 16, 5), 'u1'), 15, at(2026, 12, 14, 16, 30), 'u2');
  const tuesday = addUnlock(startSession(target, at(2026, 12, 15, 9), 't'), 20, at(2026, 12, 15, 9, 10), 'u3');
  const tuesdayLate = addUnlock(startSession(target, at(2026, 12, 15, 23, 50), 'l'), 5, at(2026, 12, 16, 0, 10), 'u4');
  const sessions = [monday, tuesday, tuesdayLate];
  assert.equal(allowanceUsed(sessions, '2026-12-14'), 25);
  // A session counts on the day it started, even when an unlock lands after midnight.
  assert.equal(allowanceUsed(sessions, '2026-12-15'), 25);
  assert.equal(allowanceUsed(sessions, '2026-12-16'), 0);
  assert.equal(allowanceUsed([], '2026-12-15'), 0);
});

test('allowanceUsed counts open and ended sessions alike', () => {
  const open = addUnlock(startSession(target, at(2026, 12, 15, 10), 'a'), 10, at(2026, 12, 15, 10, 5), 'u1');
  const ended = endSession(addUnlock(startSession(target, at(2026, 12, 15, 12), 'b'), 7, at(2026, 12, 15, 12, 5), 'u2'), at(2026, 12, 15, 13), 'done');
  assert.equal(allowanceUsed([open, ended], '2026-12-15'), 17);
});

test('summarize needs an ended session', () => {
  assert.throws(() => summarize(startSession(target, 1000, 's1')), /ended/);
});

test('summarize reports the local date, counts unlocks and fills in T̂, T_task and T_distracted', () => {
  assert.equal(FORMULAS_PENDING, false);
  const start = at(2026, 12, 15, 23, 30);
  let session = startSession(target, start, 's1');
  session = addUnlock(session, 10, start + 5 * 60_000, 'u1');
  session = addUnlock(session, 15, start + 20 * 60_000, 'u2');
  session = endSession(session, start + 90 * 60_000, 'submitted');
  const summary = summarize(session);
  assert.deepEqual(summary, {
    id: 's1',
    assignmentId: 'a1',
    course: 'Chemistry',
    date: '2026-12-15',
    difficulty: 6,
    // No finished assignments yet, so T̂ is T_default(6) = 5 * 6^1.4.
    t0: Math.round(defaultMinutes(6)),
    focusedMinutes: 65,
    wastedMinutes: 25,
    unlockCount: 2,
    unlockMinutes: 25,
    endReason: 'submitted',
    startedAt: start,
    endedAt: start + 90 * 60_000,
  });
  assert.equal(summary.t0, 61);
  for (const key of ['t0', 'focusedMinutes', 'wastedMinutes'] as const) {
    assert.ok(Number.isInteger(summary[key]), key);
  }
});

test('summarize uses the student history to set T̂', () => {
  const session = endSession(startSession(target, at(2026, 1, 2, 8), 's2'), at(2026, 1, 2, 9), 'done');
  const alone = summarize(session);
  // One finished assignment that took 3x the default pulls T̂ up by 1/6 of the gap.
  const slow = summarize(session, [{ difficulty: 6, taskMinutes: 3 * defaultMinutes(6) }]);
  assert.ok(slow.t0 > alone.t0);
  assert.equal(slow.t0, Math.round(defaultMinutes(6) * (1 + (1 / 6) * 2)));
});

test('summarize handles a session with no unlocks', () => {
  const session = endSession(startSession(target, at(2026, 1, 2, 8), 's2'), at(2026, 1, 2, 9), 'abandoned');
  const summary = summarize(session);
  assert.equal(summary.date, '2026-01-02');
  assert.equal(summary.unlockCount, 0);
  assert.equal(summary.unlockMinutes, 0);
  assert.equal(summary.focusedMinutes, 60);
  assert.equal(summary.wastedMinutes, 0);
  assert.equal(summary.endReason, 'abandoned');
});

test('pause and resume record a pause and leave unlocks alone', () => {
  const start = at(2026, 12, 15, 16);
  const running = startSession(target, start, 's1');
  assert.equal(isPaused(running), false);
  const paused = pauseSession(running, start + 10 * 60_000);
  assert.equal(isPaused(paused), true);
  assert.deepEqual(paused.pauses, [{ startedAt: start + 10 * 60_000 }]);
  assert.equal(paused.unlocks.length, 0);
  assert.equal(running.pauses.length, 0);
  // Pausing again changes nothing.
  assert.equal(pauseSession(paused, start + 11 * 60_000), paused);
  const resumed = resumeSession(paused, start + 25 * 60_000);
  assert.equal(isPaused(resumed), false);
  assert.deepEqual(resumed.pauses, [{ startedAt: start + 10 * 60_000, endedAt: start + 25 * 60_000 }]);
  assert.equal(resumeSession(resumed, start + 30 * 60_000), resumed);
});

test('an ended session takes no pause or resume', () => {
  const ended = endSession(startSession(target, 1000, 's1'), 5000, 'done');
  assert.throws(() => pauseSession(ended, 6000), /ended/);
  assert.throws(() => resumeSession(ended, 6000), /ended/);
});

test('ending while paused closes the pause, and paused time stays out of T_task', () => {
  const start = at(2026, 12, 15, 16);
  let session = startSession(target, start, 's1');
  session = pauseSession(session, start + 30 * 60_000);
  session = endSession(session, start + 50 * 60_000, 'done');
  assert.deepEqual(session.pauses, [{ startedAt: start + 30 * 60_000, endedAt: start + 50 * 60_000 }]);
  const summary = summarize(session);
  assert.equal(summary.focusedMinutes, 30);
  assert.equal(summary.wastedMinutes, 0);
  assert.equal(summary.unlockCount, 0);
});
