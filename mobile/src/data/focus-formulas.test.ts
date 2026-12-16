import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_BASE,
  DEFAULT_SCALING,
  MAX_SCALING,
  MIN_SCALING,
  averageDifficulty,
  completedPoints,
  dailyRating,
  defaultMinutes,
  difficultyOf,
  expectedMinutes,
  fitPersonal,
  formatDifficulty,
  personalMinutes,
  scaleFocus,
  sessionResult,
  sessionScore,
  sessionTimes,
} from './focus-formulas.ts';
import { addUnlock, endSession, pauseSession, resumeSession, startSession } from './focus-session.ts';

const near = (actual: number, expected: number, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`);

const MIN = 60_000;
const target = { assignmentId: 'a1', title: 'Lab report', course: 'Chemistry', difficulty: 6 };

test('difficulty is 0.6 C + 0.4 V to one decimal', () => {
  assert.equal(difficultyOf(7, 5), 6.2);
  assert.equal(difficultyOf(8, 4), 6.4);
  assert.equal(difficultyOf(1, 1), 1);
  assert.equal(difficultyOf(10, 10), 10);
  assert.equal(formatDifficulty(6.4), '6.4');
  assert.equal(formatDifficulty(6), '6.0');
});

test('T_default is 5 D^1.4', () => {
  assert.equal(DEFAULT_BASE, 5);
  assert.equal(DEFAULT_SCALING, 1.4);
  assert.equal(Math.round(defaultMinutes(2)), 13);
  assert.equal(Math.round(defaultMinutes(5)), 48);
  assert.equal(Math.round(defaultMinutes(8)), 92);
  near(defaultMinutes(1), 5);
  near(defaultMinutes(6.4), 5 * Math.pow(6.4, 1.4));
});

test('the regression recovers base and scaling from exact power-law data', () => {
  const points = [2, 4, 6, 9].map((difficulty) => ({ difficulty, taskMinutes: 7 * Math.pow(difficulty, 1.1) }));
  const fit = fitPersonal(points);
  assert.ok(fit);
  near(fit.base, 7, 1e-6);
  near(fit.scaling, 1.1, 1e-9);
  near(personalMinutes(5, points) ?? NaN, 7 * Math.pow(5, 1.1), 1e-6);
});

test('the fit clamps scaling to [0.5, 2.5] and keeps the line through the means', () => {
  const steep = [2, 4, 8].map((difficulty) => ({ difficulty, taskMinutes: Math.pow(difficulty, 3.5) }));
  const high = fitPersonal(steep);
  assert.ok(high);
  assert.equal(high.scaling, MAX_SCALING);
  const flat = [2, 4, 8].map((difficulty) => ({ difficulty, taskMinutes: 30 }));
  const low = fitPersonal(flat);
  assert.ok(low);
  assert.equal(low.scaling, MIN_SCALING);
  assert.ok(low.base > 0);
});

test('the base stays inside a sane positive range', () => {
  const tiny = fitPersonal([{ difficulty: 5, taskMinutes: 0.001 }]);
  const huge = fitPersonal([{ difficulty: 5, taskMinutes: 1e9 }]);
  assert.ok(tiny && tiny.base >= 0.5);
  assert.ok(huge && huge.base <= 60);
});

test('with fewer than two points the scaling is 1.4 and the base is the geometric mean', () => {
  assert.equal(fitPersonal([]), null);
  assert.equal(personalMinutes(5, []), null);
  const one = fitPersonal([{ difficulty: 4, taskMinutes: 30 }]);
  assert.ok(one);
  assert.equal(one.scaling, 1.4);
  near(one.base, 30 / Math.pow(4, 1.4));
});

test('when every D is equal the fit falls back to scaling 1.4 and the geometric mean', () => {
  const points = [
    { difficulty: 5, taskMinutes: 20 },
    { difficulty: 5, taskMinutes: 80 },
  ];
  const fit = fitPersonal(points);
  assert.ok(fit);
  assert.equal(fit.scaling, 1.4);
  const geometric = Math.sqrt((20 / Math.pow(5, 1.4)) * (80 / Math.pow(5, 1.4)));
  near(fit.base, geometric);
});

test('T̂ blends personal and default by n/(n+5)', () => {
  const D = 5;
  // No history: all default.
  near(expectedMinutes(D, []), defaultMinutes(D));
  // One point at D=5 taking 100 minutes: personal passes through it.
  const one = [{ difficulty: 5, taskMinutes: 100 }];
  near(expectedMinutes(D, one), (1 / 6) * 100 + (5 / 6) * defaultMinutes(D), 1e-6);
  // Five exact points: half and half.
  const five = [1, 2, 3, 4, 5].map((difficulty) => ({ difficulty, taskMinutes: 10 * Math.pow(difficulty, 1.2) }));
  near(expectedMinutes(6, five), 0.5 * 10 * Math.pow(6, 1.2) + 0.5 * defaultMinutes(6), 1e-6);
  // Twenty exact points: 20/25 personal.
  const twenty = Array.from({ length: 20 }, (_, i) => ({ difficulty: 1 + (i % 10), taskMinutes: 10 * Math.pow(1 + (i % 10), 1.2) }));
  near(expectedMinutes(6, twenty), 0.8 * 10 * Math.pow(6, 1.2) + 0.2 * defaultMinutes(6), 1e-6);
});

test('T_active drops pauses, T_task drops unlocks, T_leaderboard adds 2 per unlock', () => {
  const start = 1_000_000;
  let s = startSession(target, start, 's1');
  s = addUnlock(s, 10, start + 5 * MIN, 'u1');
  s = addUnlock(s, 5, start + 30 * MIN, 'u2');
  s = pauseSession(s, start + 40 * MIN);
  s = resumeSession(s, start + 50 * MIN);
  s = endSession(s, start + 70 * MIN, 'done');
  const t = sessionTimes(s, s.endedAt ?? 0);
  near(t.activeMinutes, 60);
  near(t.distractedMinutes, 15);
  near(t.taskMinutes, 45);
  assert.equal(t.unlockCount, 2);
  // T_leaderboard = T_task + T_distracted + 2 per unlock = T_active + 2 per unlock.
  near(t.leaderboardMinutes, 45 + 15 + 4);
  near(t.leaderboardMinutes, t.activeMinutes + 4);
});

test('an unlock still open at the end only counts up to the end, and a pause inside one is not counted twice', () => {
  const start = 0;
  let s = startSession(target, start, 's1');
  s = addUnlock(s, 15, start + 10 * MIN, 'u1');
  s = pauseSession(s, start + 12 * MIN);
  s = resumeSession(s, start + 14 * MIN);
  s = endSession(s, start + 20 * MIN, 'done');
  const t = sessionTimes(s, s.endedAt ?? 0);
  near(t.activeMinutes, 18);
  // 10 minutes inside the unlock window, less the 2 paused.
  near(t.distractedMinutes, 8);
  near(t.taskMinutes, 10);
});

test('a running session counts to now, and an open pause stops the clock', () => {
  const start = 0;
  let s = startSession(target, start, 's1');
  s = pauseSession(s, start + 10 * MIN);
  near(sessionTimes(s, start + 30 * MIN).activeMinutes, 10);
  near(sessionTimes(s, start + 90 * MIN).activeMinutes, 10);
});

test('time away from the app is not distraction', () => {
  const s = endSession(startSession(target, 0, 's1'), 40 * MIN, 'done');
  const t = sessionTimes(s, s.endedAt ?? 0);
  near(t.distractedMinutes, 0);
  near(t.taskMinutes, 40);
});

test('scale_focus is 1 - 0.1 per unlock with a floor of 0.4', () => {
  near(scaleFocus(0), 1);
  near(scaleFocus(1), 0.9);
  near(scaleFocus(4), 0.6);
  near(scaleFocus(6), 0.4);
  near(scaleFocus(7), 0.4);
  near(scaleFocus(20), 0.4);
});

test('the score is T̂ (1 + 0.25 D/D_avg) scale_focus clamp(2 - T_lb/T̂)', () => {
  // On pace (T_lb = T̂): pace factor 1.
  near(sessionScore({ expectedMinutes: 60, difficulty: 6, averageDifficulty: 6, unlockCount: 0, leaderboardMinutes: 60 }), 60 * 1.25);
  // Harder than average raises the bonus.
  near(sessionScore({ expectedMinutes: 60, difficulty: 8, averageDifficulty: 4, unlockCount: 0, leaderboardMinutes: 60 }), 60 * 1.5);
  // Unlocks lower scale_focus.
  near(sessionScore({ expectedMinutes: 60, difficulty: 6, averageDifficulty: 6, unlockCount: 2, leaderboardMinutes: 60 }), 60 * 1.25 * 0.8);
  // Pace factor between the clamps: T_lb = 1.2 T̂ gives 0.8.
  near(sessionScore({ expectedMinutes: 50, difficulty: 5, averageDifficulty: 5, unlockCount: 0, leaderboardMinutes: 60 }), 50 * 1.25 * 0.8);
});

test('the pace factor clamps at 0.5 and 1.5', () => {
  const base = { expectedMinutes: 60, difficulty: 5, averageDifficulty: 5, unlockCount: 0 };
  // Very fast: 2 - 10/60 = 1.83, clamped to 1.5.
  near(sessionScore({ ...base, leaderboardMinutes: 10 }), 60 * 1.25 * 1.5);
  // Exactly at the upper edge: T_lb = 0.5 T̂ gives 1.5.
  near(sessionScore({ ...base, leaderboardMinutes: 30 }), 60 * 1.25 * 1.5);
  // Very slow: 2 - 200/60 is negative, clamped to 0.5.
  near(sessionScore({ ...base, leaderboardMinutes: 200 }), 60 * 1.25 * 0.5);
  // Exactly at the lower edge: T_lb = 1.5 T̂ gives 0.5.
  near(sessionScore({ ...base, leaderboardMinutes: 90 }), 60 * 1.25 * 0.5);
});

test('rating is 1000 ΣScore / ΣT̂', () => {
  assert.equal(dailyRating([]), null);
  near(dailyRating([{ score: 75, expectedMinutes: 60 }]) ?? NaN, 1250);
  near(
    dailyRating([
      { score: 75, expectedMinutes: 60 },
      { score: 30, expectedMinutes: 40 },
    ]) ?? NaN,
    1050,
  );
  assert.equal(dailyRating([{ score: 0, expectedMinutes: 0 }]), null);
});

test('averageDifficulty averages D over sessions', () => {
  near(averageDifficulty([4, 6, 8]), 6);
  assert.equal(averageDifficulty([]), 0);
});

test('sessionResult scores an ended session from its whole-minute figures', () => {
  const start = 0;
  let s = startSession(target, start, 's1');
  s = addUnlock(s, 10, start + 5 * MIN, 'u1');
  s = endSession(s, start + 60 * MIN, 'submitted');
  assert.equal(sessionResult(s, [s]), null, 'needs T̂ first');
  const ended = { ...s, plannedMinutes: 60 };
  const result = sessionResult(ended, [ended]);
  assert.ok(result);
  assert.equal(result.taskMinutes, 50);
  assert.equal(result.distractedMinutes, 10);
  // T_lb = 60 + 2 = 62, so pace = 2 - 62/60.
  near(result.leaderboardMinutes, 62);
  near(result.score, 60 * 1.25 * 0.9 * (2 - 62 / 60));
});

test('completedPoints gives one point per completed assignment with T_task summed over its sessions', () => {
  const make = (assignmentId: string, difficulty: number, from: number, to: number) =>
    endSession(startSession({ ...target, assignmentId, difficulty }, from * MIN, `s-${assignmentId}-${from}`), to * MIN, 'done');
  const sessions = [make('a', 4, 0, 30), make('a', 4, 100, 120), make('b', 7, 0, 90), make('c', 3, 0, 10), startSession({ ...target, assignmentId: 'd' }, 0, 'open')];
  const done = new Set(['a', 'b', 'd']);
  const points = completedPoints(sessions, (id) => done.has(id));
  assert.deepEqual(points, [
    { difficulty: 4, taskMinutes: 50 },
    { difficulty: 7, taskMinutes: 90 },
  ]);
  assert.deepEqual(completedPoints(sessions, (id) => done.has(id), 'b'), [{ difficulty: 4, taskMinutes: 50 }]);
});
