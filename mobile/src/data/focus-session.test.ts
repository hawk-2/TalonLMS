import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FORMULAS_PENDING, defaultMinutes, sessionTimes } from './focus-formulas.ts';
import { DAILY_ALLOWANCE_MINUTES, MAX_PAUSE_MINUTES, MAX_PAUSES } from './focus-types.ts';
import {
  addUnlock,
  allowanceLeft,
  allowanceUsed,
  endSession,
  fitsAllowance,
  isPaused,
  mergeExtensionUnlocks,
  pauseEndsAt,
  pauseSession,
  pausesLeft,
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
    round: '2026-12-15',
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
  // Under the warmup the history doesn't move t0.
  const few = summarize(session, [{ difficulty: 6, taskMinutes: 3 * defaultMinutes(6) }]);
  assert.equal(few.t0, alone.t0);
  // Five assignments at 3x the default: T̂ = 5/10 personal + 5/10 default = 2x, inside the 1.5x cap.
  const slowHistory = Array.from({ length: 5 }, () => ({ difficulty: 6, taskMinutes: 3 * defaultMinutes(6) }));
  const slow = summarize(session, slowHistory);
  assert.equal(slow.t0, Math.round(defaultMinutes(6) * 1.5));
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
  assert.equal(isPaused(running, start), false);
  const paused = pauseSession(running, start + 10 * 60_000);
  assert.equal(isPaused(paused, start + 11 * 60_000), true);
  assert.deepEqual(paused.pauses, [{ startedAt: start + 10 * 60_000 }]);
  assert.equal(paused.unlocks.length, 0);
  assert.equal(running.pauses.length, 0);
  // Pausing again changes nothing.
  assert.equal(pauseSession(paused, start + 11 * 60_000), paused);
  const resumed = resumeSession(paused, start + 25 * 60_000);
  assert.equal(isPaused(resumed, start + 26 * 60_000), false);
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

const MIN = 60_000;

test('a session allows two pauses, and a third throws', () => {
  assert.equal(MAX_PAUSES, 2);
  const start = at(2026, 12, 15, 16);
  let s = startSession(target, start, 's1');
  assert.equal(pausesLeft(s), 2);
  s = pauseSession(s, start + 5 * MIN);
  s = resumeSession(s, start + 10 * MIN);
  assert.equal(pausesLeft(s), 1);
  s = pauseSession(s, start + 20 * MIN);
  s = resumeSession(s, start + 25 * MIN);
  assert.equal(pausesLeft(s), 0);
  assert.throws(() => pauseSession(s, start + 30 * MIN), /pauses/);
  assert.equal(s.pauses.length, 2);
});

test('a pause ends by itself after 30 minutes, computed from timestamps', () => {
  assert.equal(MAX_PAUSE_MINUTES, 30);
  const start = 0;
  const s = pauseSession(startSession(target, start, 's1'), 10 * MIN);
  assert.equal(pauseEndsAt(s), 40 * MIN);
  assert.equal(isPaused(s, 39 * MIN), true);
  assert.equal(isPaused(s, 40 * MIN), false);
  // 10 min before the pause, 30 min paused, then the clock runs again.
  assert.equal(sessionTimes(s, 39 * MIN).activeMinutes, 10);
  assert.equal(sessionTimes(s, 40 * MIN).activeMinutes, 10);
  assert.equal(sessionTimes(s, 55 * MIN).activeMinutes, 25);
});

test('resuming or ending after the auto-end keeps the pause at 30 minutes', () => {
  const s = pauseSession(startSession(target, 0, 's1'), 10 * MIN);
  const resumed = resumeSession(s, 90 * MIN);
  assert.deepEqual(resumed.pauses, [{ startedAt: 10 * MIN, endedAt: 40 * MIN }]);
  const ended = endSession(s, 100 * MIN, 'done');
  assert.deepEqual(ended.pauses, [{ startedAt: 10 * MIN, endedAt: 40 * MIN }]);
  assert.equal(summarize(ended).focusedMinutes, 70);
});

test('a new pause after an auto-ended one counts as the second', () => {
  const s1 = pauseSession(startSession(target, 0, 's1'), 10 * MIN);
  const s2 = pauseSession(s1, 50 * MIN);
  assert.equal(s2.pauses.length, 2);
  assert.deepEqual(s2.pauses[0], { startedAt: 10 * MIN, endedAt: 40 * MIN });
  assert.equal(pausesLeft(s2), 0);
  assert.throws(() => pauseSession(resumeSession(s2, 60 * MIN), 70 * MIN), /pauses/);
});

test('an unlock fits only while the day total stays within 30 minutes', () => {
  assert.equal(DAILY_ALLOWANCE_MINUTES, 30);
  const day = at(2026, 12, 15, 16);
  let s = startSession(target, day, 's1');
  s = addUnlock(s, 15, day + 10 * MIN, 'u1');
  assert.equal(allowanceLeft([s], '2026-12-15'), 15);
  assert.equal(fitsAllowance([s], '2026-12-15', 15), true);
  s = addUnlock(s, 10, day + 40 * MIN, 'u2');
  assert.equal(allowanceLeft([s], '2026-12-15'), 5);
  assert.equal(fitsAllowance([s], '2026-12-15', 5), true);
  assert.equal(fitsAllowance([s], '2026-12-15', 10), false);
  assert.equal(fitsAllowance([s], '2026-12-16', 15), true);
});

test('laptop unlocks merge as soft unlocks, deduped by id, and count toward the allowance', () => {
  const day = at(2026, 12, 15, 16);
  let s = startSession(target, day, 's1');
  s = addUnlock(s, 10, day + 5 * MIN, 'u1');
  const laptop = [
    { id: 'x1', minutes: 15, startedAt: day + 30 * MIN },
    { id: 'u1', minutes: 99, startedAt: day },
  ];
  const merged = mergeExtensionUnlocks(s, laptop);
  assert.equal(merged.unlocks.length, 2);
  assert.deepEqual(merged.unlocks[1], { id: 'x1', startedAt: day + 30 * MIN, minutes: 15, source: 'extension' });
  assert.equal(merged.unlocks[0].source, 'talon');
  // A second merge adds nothing and returns the same object.
  assert.equal(mergeExtensionUnlocks(merged, laptop), merged);
  assert.equal(allowanceUsed([merged], '2026-12-15'), 25);
  assert.equal(fitsAllowance([merged], '2026-12-15', 10), false);
  assert.equal(fitsAllowance([merged], '2026-12-15', 5), true);
});

test('merged laptop unlocks reach the summary and overlapping unlocks count once', () => {
  const day = at(2026, 12, 15, 16);
  let s = startSession(target, day, 's1');
  s = addUnlock(s, 10, day + 10 * MIN, 'u1');
  s = mergeExtensionUnlocks(s, [
    { id: 'x1', minutes: 10, startedAt: day + 15 * MIN },
    { id: 'x2', minutes: 5, startedAt: day + 40 * MIN },
  ]);
  const summary = summarize(endSession(s, day + 60 * MIN, 'done'));
  assert.equal(summary.unlockCount, 3);
  assert.equal(summary.unlockMinutes, 25);
  // 10-20 and 15-25 overlap: 15 minutes, plus 5 minutes.
  assert.equal(summary.wastedMinutes, 20);
  assert.equal(summary.focusedMinutes, 40);
});

test('a part is recorded on the session and validated', () => {
  const s = startSession({ ...target, part: { index: 2, count: 3 } }, 0, 's1');
  assert.deepEqual(s.part, { index: 2, count: 3 });
  assert.equal('part' in startSession(target, 0, 's2'), false);
  for (const part of [{ index: 1, count: 1 }, { index: 1, count: 5 }, { index: 0, count: 3 }, { index: 4, count: 3 }, { index: 1.5, count: 2 }]) {
    assert.throws(() => startSession({ ...target, part }, 0, 'x'), /part|split/i);
  }
});

test('each part posts its share of t0', () => {
  const end = (index: number) =>
    summarize(endSession(startSession({ ...target, part: { index, count: 2 } }, index * 1000 * MIN, `p${index}`), index * 1000 * MIN + 30 * MIN, 'done'));
  assert.equal(end(1).t0, Math.round(defaultMinutes(6) / 2));
  assert.equal(end(2).t0, end(1).t0);
});
