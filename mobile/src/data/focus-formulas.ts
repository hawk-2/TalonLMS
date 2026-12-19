// Scoring and time formulas. The server computes the official rating from the
// summaries the phone posts; the phone mirrors the same math for local display.
//
// Every coefficient is subject to change, so each one is a named constant here.

import { MAX_PAUSE_MINUTES, type FocusSession, type SessionPart } from './focus-types.ts';

/** Kept for callers that still check it. The formulas are final. */
export const FORMULAS_PENDING = false;

// Difficulty: D = COMPLEXITY_WEIGHT·C + VOLUME_WEIGHT·V, from 1 to 10.
export const COMPLEXITY_WEIGHT = 0.6;
export const VOLUME_WEIGHT = 0.4;
// Default time: T_default = DEFAULT_BASE·D^DEFAULT_SCALING.
export const DEFAULT_BASE = 5;
export const DEFAULT_SCALING = 1.4;
// Personal fit limits.
export const MIN_SCALING = 0.5;
export const MAX_SCALING = 2.5;
export const MIN_BASE = 0.5;
export const MAX_BASE = 60;
/** Weight of the default curve in the blend: T̂ = n/(n+PRIOR_WEIGHT)·personal + PRIOR_WEIGHT/(n+PRIOR_WEIGHT)·default. */
export const PRIOR_WEIGHT = 5;
export const MIN_PLANNED_MINUTES = 15;
// Score = T̂·(1 + DIFFICULTY_BONUS·D/D_avg)·scale_focus·clamp(PACE_OFFSET − T_leaderboard/T̂).
export const DIFFICULTY_BONUS = 0.25;
export const PACE_OFFSET = 2;
export const PACE_MIN = 0.5;
export const PACE_MAX = 1.5;
// scale_focus = max(MIN_FOCUS_SCALE, 1 − UNLOCK_SCALE_STEP·#unlocks)
export const UNLOCK_SCALE_STEP = 0.1;
export const MIN_FOCUS_SCALE = 0.4;
/** Minutes added to T_leaderboard for each soft unlock. */
export const UNLOCK_PENALTY_MINUTES = 2;
// Anti-sandbagging: the t0 posted for scoring is T_default(D) until the student has
// SCORING_WARMUP completed assignments. After that it is T̂ clamped to
// [SCORING_MIN_RATIO, SCORING_MAX_RATIO] × T_default(D). Planning uses its own floor.
export const SCORING_WARMUP = 5;
export const SCORING_MIN_RATIO = 0.67;
export const SCORING_MAX_RATIO = 1.5;
/** Rating = RATING_SCALE·ΣScore/ΣT̂. */
export const RATING_SCALE = 1000;

const MS_PER_MINUTE = 60_000;
const MAX_PAUSE_MS = MAX_PAUSE_MINUTES * MS_PER_MINUTE;
const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 10;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Rounds to one decimal place. */
export const roundTenth = (value: number) => Math.round(value * 10) / 10;

/** Difficulty shown to the student: one decimal, as in 6.4. */
export function formatDifficulty(difficulty: number): string {
  return difficulty.toFixed(1);
}

/** D from the complexity and volume ratings (each 1 to 10), to one decimal place. */
export function difficultyOf(complexity: number, volume: number): number {
  return clamp(roundTenth(COMPLEXITY_WEIGHT * complexity + VOLUME_WEIGHT * volume), MIN_DIFFICULTY, MAX_DIFFICULTY);
}

/** T_default: minutes a typical student needs for difficulty D. */
export function defaultMinutes(difficulty: number): number {
  return DEFAULT_BASE * Math.pow(difficulty, DEFAULT_SCALING);
}

/** One finished assignment: its difficulty and the total T_task over its sessions. */
export type CompletedPoint = { difficulty: number; taskMinutes: number };

export type PersonalFit = { base: number; scaling: number };

/**
 * Fits T = base·D^scaling by least squares on ln T = ln base + scaling·ln D.
 * With fewer than two points, or when every D is the same, the scaling is
 * DEFAULT_SCALING and the base is the geometric mean of T/D^scaling.
 * Returns null when there is no usable point.
 */
export function fitPersonal(points: CompletedPoint[]): PersonalFit | null {
  const usable = points.filter((p) => p.difficulty > 0 && p.taskMinutes > 0 && Number.isFinite(p.taskMinutes));
  const n = usable.length;
  if (n === 0) return null;
  const x = usable.map((p) => Math.log(p.difficulty));
  const y = usable.map((p) => Math.log(p.taskMinutes));
  const meanX = x.reduce((a, b) => a + b, 0) / n;
  const meanY = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    sxx += (x[i] - meanX) ** 2;
    sxy += (x[i] - meanX) * (y[i] - meanY);
  }
  let scaling = DEFAULT_SCALING;
  let logBase: number;
  if (n < 2 || sxx < 1e-9) {
    logBase = y.reduce((sum, yi, i) => sum + yi - DEFAULT_SCALING * x[i], 0) / n;
  } else {
    scaling = clamp(sxy / sxx, MIN_SCALING, MAX_SCALING);
    // Refit the intercept after clamping so the line still passes through the means.
    logBase = meanY - scaling * meanX;
  }
  return { base: clamp(Math.exp(logBase), MIN_BASE, MAX_BASE), scaling };
}

/** T_personal for a difficulty, or null with no history. */
export function personalMinutes(difficulty: number, points: CompletedPoint[]): number | null {
  const fit = fitPersonal(points);
  return fit ? fit.base * Math.pow(difficulty, fit.scaling) : null;
}

/** T̂: the personal curve blended with the default one, weighted by how many assignments are finished. */
export function expectedMinutes(difficulty: number, points: CompletedPoint[]): number {
  const fit = fitPersonal(points);
  const fallback = defaultMinutes(difficulty);
  if (!fit) return fallback;
  const n = completedCount(points);
  const personal = fit.base * Math.pow(difficulty, fit.scaling);
  return (n / (n + PRIOR_WEIGHT)) * personal + (PRIOR_WEIGHT / (n + PRIOR_WEIGHT)) * fallback;
}

/** Time reserved in the plan, protected from short test sessions. */
export function planningMinutes(difficulty: number, points: CompletedPoint[]): number {
  const floor = Math.max(MIN_PLANNED_MINUTES, 0.6 * defaultMinutes(difficulty));
  const estimate = expectedMinutes(difficulty, points.filter((point) => point.taskMinutes >= 5));
  return Math.max(Math.ceil(floor / 5) * 5, Math.round(estimate / 5) * 5);
}

const isUsable = (p: CompletedPoint) => p.difficulty > 0 && p.taskMinutes > 0 && Number.isFinite(p.taskMinutes);

/** Number of completed assignments that carry a usable point. Each assignment is one point however many parts it had. */
export function completedCount(points: CompletedPoint[]): number {
  return points.filter(isUsable).length;
}

/**
 * The t0 for scoring a whole assignment. T_default(D) while the student has fewer
 * than SCORING_WARMUP completed assignments, then T̂ clamped to 0.67 to 1.5 times T_default(D).
 */
export function scoringMinutes(difficulty: number, points: CompletedPoint[]): number {
  const fallback = defaultMinutes(difficulty);
  if (completedCount(points) < SCORING_WARMUP) return fallback;
  return clamp(expectedMinutes(difficulty, points), SCORING_MIN_RATIO * fallback, SCORING_MAX_RATIO * fallback);
}

/** A part's share of the assignment's scoring minutes, in whole minutes and at least 1. */
export function partMinutes(minutes: number, part?: SessionPart): number {
  const count = part && part.count >= 1 ? part.count : 1;
  return Math.max(1, Math.round(minutes / count));
}

export type SessionTimes = {
  /** T_active: clock time from start to end minus pauses. */
  activeMinutes: number;
  /** T_distracted: minutes spent in soft unlocks. */
  distractedMinutes: number;
  /** T_task = T_active − T_distracted. */
  taskMinutes: number;
  /** T_leaderboard = T_task + T_distracted + 2·#unlocks. */
  leaderboardMinutes: number;
  unlockCount: number;
};

type Interval = [number, number];

const overlap = (a: Interval, b: Interval) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));

/** Pauses clipped to the session. A pause never lasts past MAX_PAUSE_MINUTES, and an open one runs to `end` at most. */
function pausedIntervals(session: FocusSession, end: number): Interval[] {
  return (session.pauses ?? [])
    .map((p): Interval => [
      Math.max(p.startedAt, session.startedAt),
      Math.min(p.endedAt ?? end, p.startedAt + MAX_PAUSE_MS, end),
    ])
    .filter(([from, to]) => to > from);
}

/**
 * The time totals for a session. A running session counts up to `now`.
 * Time away from the app is never subtracted; only pauses and soft unlocks are.
 */
export function sessionTimes(session: FocusSession, now: number): SessionTimes {
  const end = session.endedAt ?? now;
  const pauses = pausedIntervals(session, end);
  const wall = Math.max(0, end - session.startedAt);
  const paused = pauses.reduce((sum, [from, to]) => sum + (to - from), 0);
  const activeMs = Math.max(0, wall - paused);

  // An unlock cut short by the end of the session counts only up to the end.
  // Overlapping unlocks (phone and laptop) count once, and a pause inside an unlock isn't counted twice.
  const spans = session.unlocks
    .map((unlock): Interval => [
      Math.max(unlock.startedAt, session.startedAt),
      Math.min(unlock.startedAt + unlock.minutes * MS_PER_MINUTE, end),
    ])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([span[0], span[1]]);
  }
  let distractedMs = 0;
  for (const span of merged) {
    distractedMs += span[1] - span[0] - pauses.reduce((sum, p) => sum + overlap(span, p), 0);
  }
  distractedMs = clamp(distractedMs, 0, activeMs);

  const activeMinutes = activeMs / MS_PER_MINUTE;
  const distractedMinutes = distractedMs / MS_PER_MINUTE;
  const taskMinutes = activeMinutes - distractedMinutes;
  const unlockCount = session.unlocks.length;
  return {
    activeMinutes,
    distractedMinutes,
    taskMinutes,
    leaderboardMinutes: taskMinutes + distractedMinutes + UNLOCK_PENALTY_MINUTES * unlockCount,
    unlockCount,
  };
}

/** scale_focus: each unlock costs a tenth, down to a floor. */
export function scaleFocus(unlockCount: number): number {
  return Math.max(MIN_FOCUS_SCALE, 1 - UNLOCK_SCALE_STEP * unlockCount);
}

/** The student's mean D over their sessions. */
export function averageDifficulty(difficulties: number[]): number {
  if (difficulties.length === 0) return 0;
  return difficulties.reduce((a, b) => a + b, 0) / difficulties.length;
}

export type ScoreInput = {
  /** T̂ in minutes. */
  expectedMinutes: number;
  difficulty: number;
  averageDifficulty: number;
  unlockCount: number;
  /** T_leaderboard in minutes. */
  leaderboardMinutes: number;
};

/** Score = T̂·(1 + 0.25·D/D_avg)·scale_focus·clamp[0.5, 1.5](2 − T_leaderboard/T̂). */
export function sessionScore(input: ScoreInput): number {
  const { expectedMinutes: tHat, difficulty, averageDifficulty: avg, unlockCount, leaderboardMinutes } = input;
  if (!(tHat > 0)) return 0;
  const ratio = avg > 0 ? difficulty / avg : 1;
  const pace = clamp(PACE_OFFSET - leaderboardMinutes / tHat, PACE_MIN, PACE_MAX);
  return tHat * (1 + DIFFICULTY_BONUS * ratio) * scaleFocus(unlockCount) * pace;
}

/** Rating = 1000·ΣScore/ΣT̂, or null when the day has no expected time. */
export function dailyRating(sessions: { score: number; expectedMinutes: number }[]): number | null {
  const expected = sessions.reduce((sum, s) => sum + s.expectedMinutes, 0);
  if (!(expected > 0)) return null;
  return (RATING_SCALE * sessions.reduce((sum, s) => sum + s.score, 0)) / expected;
}

/** Whole-minute figures the phone posts for an ended session. */
export type SessionFigures = { t0: number; focusedMinutes: number; wastedMinutes: number };

/**
 * The scoring t0, T_task and T_distracted in whole minutes. `history` holds the student's other
 * finished assignments. A part posts its share of the assignment's scoring minutes.
 */
export function sessionFigures(session: FocusSession, history: CompletedPoint[], now = Date.now()): SessionFigures {
  const times = sessionTimes(session, now);
  return {
    t0: partMinutes(scoringMinutes(session.difficulty, history), session.part),
    focusedMinutes: Math.round(times.taskMinutes),
    wastedMinutes: Math.round(times.distractedMinutes),
  };
}

export type SessionResult = SessionTimes & {
  /** T̂ in whole minutes. */
  expectedMinutes: number;
  scaleFocus: number;
  score: number;
};

/**
 * The local score for an ended session. It uses the whole-minute figures the
 * server receives (T̂, T_task, T_distracted), so both sides agree.
 */
export function sessionResult(session: FocusSession, allSessions: FocusSession[]): SessionResult | null {
  if (session.endedAt === undefined || session.plannedMinutes === undefined) return null;
  const times = sessionTimes(session, session.endedAt);
  const task = Math.round(times.taskMinutes);
  const distracted = Math.round(times.distractedMinutes);
  const leaderboardMinutes = task + distracted + UNLOCK_PENALTY_MINUTES * times.unlockCount;
  const avg = averageDifficulty(allSessions.filter((s) => s.endedAt !== undefined).map((s) => s.difficulty));
  const score = sessionScore({
    expectedMinutes: session.plannedMinutes,
    difficulty: session.difficulty,
    averageDifficulty: avg,
    unlockCount: times.unlockCount,
    leaderboardMinutes,
  });
  return {
    ...times,
    taskMinutes: task,
    distractedMinutes: distracted,
    leaderboardMinutes,
    expectedMinutes: session.plannedMinutes,
    scaleFocus: scaleFocus(times.unlockCount),
    score,
  };
}

/**
 * One point per completed assignment: its latest difficulty and the sum of T_task
 * over its ended sessions. `isComplete` says which assignments count as finished.
 */
export function completedPoints(
  sessions: FocusSession[],
  isComplete: (assignmentId: string) => boolean,
  excludeAssignmentId?: string,
): CompletedPoint[] {
  const byAssignment = new Map<string, CompletedPoint>();
  for (const s of sessions) {
    if (s.endedAt === undefined || s.assignmentId === excludeAssignmentId || !isComplete(s.assignmentId)) continue;
    const task = sessionTimes(s, s.endedAt).taskMinutes;
    const known = byAssignment.get(s.assignmentId);
    byAssignment.set(s.assignmentId, { difficulty: s.difficulty, taskMinutes: (known?.taskMinutes ?? 0) + task });
  }
  return [...byAssignment.values()];
}
