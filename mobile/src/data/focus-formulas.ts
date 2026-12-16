// Scoring and time formulas. The teammate fills these in by hand from the
// design doc. Until then each one returns a neutral placeholder, scoring
// functions return null, and FORMULAS_PENDING tells the UI to say so.

import { DEFAULT_ESTIMATE } from './intelligence.ts';
import type { SoftUnlock } from './focus-types.ts';

export const FORMULAS_PENDING = true;

export type SessionHistoryItem = { course: string; t0: number; focusedMinutes: number };

/** T0: population minutes for a difficulty from 1 to 10. Used for scoring. */
export function populationMinutes(difficulty: number): number {
  void difficulty;
  return DEFAULT_ESTIMATE;
}

/** m: the student's speed multiplier from finished sessions. */
export function speedMultiplier(history: SessionHistoryItem[], course?: string): number {
  void history;
  void course;
  return 1;
}

/** T̂: minutes the scheduler plans for. */
export function personalMinutes(difficulty: number, history: SessionHistoryItem[], course?: string): number {
  return Math.round(populationMinutes(difficulty) * speedMultiplier(history, course));
}

/** A: focused minutes in a session. */
export function focusedMinutes(startedAt: number, endedAt: number, unlocks: SoftUnlock[]): number | null {
  void startedAt;
  void endedAt;
  void unlocks;
  return null;
}

/** W: wasted minutes in a session, given what's left of the day's allowance when it started. */
export function wastedMinutes(unlocks: SoftUnlock[], allowanceLeft: number): number | null {
  void unlocks;
  void allowanceLeft;
  return null;
}

/** score_i for one session. */
export function sessionScore(t0: number, focused: number, wasted: number): number | null {
  void t0;
  void focused;
  void wasted;
  return null;
}

/** The daily rating from the day's sessions. */
export function dailyRating(sessions: { t0: number; score: number }[]): number | null {
  void sessions;
  return null;
}
