// Pure focus-session logic: no React, no network.

import { sessionFigures, type CompletedPoint } from './focus-formulas.ts';
import type { EndReason, FocusSession, SessionSummary, UnlockSource } from './focus-types.ts';

export type SessionTarget = { assignmentId: string; title: string; course: string; difficulty: number };

/** The longest single soft unlock, in minutes. */
const MAX_UNLOCK_MINUTES = 60;

export function startSession(target: SessionTarget, now: number, id: string): FocusSession {
  return {
    id,
    assignmentId: target.assignmentId,
    title: target.title,
    course: target.course,
    difficulty: target.difficulty,
    startedAt: now,
    unlocks: [],
    pauses: [],
  };
}

export function addUnlock(
  session: FocusSession,
  minutes: number,
  now: number,
  id: string,
  source: UnlockSource = 'talon',
): FocusSession {
  if (session.endedAt !== undefined) throw new Error('This session has already ended.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_UNLOCK_MINUTES) {
    throw new Error(`An unlock takes a whole number of minutes from 1 to ${MAX_UNLOCK_MINUTES}.`);
  }
  return { ...session, unlocks: [...session.unlocks, { id, startedAt: now, minutes, source }] };
}

/** True while the timer is stopped for a pause. */
export function isPaused(session: FocusSession): boolean {
  return session.pauses.some((p) => p.endedAt === undefined);
}

/** Stops the timer for a clean offline break. Pausing twice changes nothing. */
export function pauseSession(session: FocusSession, now: number): FocusSession {
  if (session.endedAt !== undefined) throw new Error('This session has already ended.');
  if (isPaused(session)) return session;
  return { ...session, pauses: [...session.pauses, { startedAt: now }] };
}

/** Restarts the timer after a pause. Resuming a running session changes nothing. */
export function resumeSession(session: FocusSession, now: number): FocusSession {
  if (session.endedAt !== undefined) throw new Error('This session has already ended.');
  if (!isPaused(session)) return session;
  return { ...session, pauses: session.pauses.map((p) => (p.endedAt === undefined ? { ...p, endedAt: now } : p)) };
}

export function endSession(session: FocusSession, now: number, reason: EndReason): FocusSession {
  if (session.endedAt !== undefined) return session;
  // A pause still open when the session ends stops there.
  const closed = resumeSession(session, now);
  return { ...closed, endedAt: now, endReason: reason };
}

/** The local calendar date of a timestamp, YYYY-MM-DD, in the device's time zone. */
function localDate(time: number): string {
  const d = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Unlock minutes already used on a local date (YYYY-MM-DD) across sessions. */
export function allowanceUsed(sessions: FocusSession[], date: string): number {
  let total = 0;
  for (const session of sessions) {
    if (localDate(session.startedAt) !== date) continue;
    for (const unlock of session.unlocks) total += unlock.minutes;
  }
  return total;
}

/**
 * Builds the summary to post for an ended session. `history` holds one point per
 * other finished assignment, which sets T̂ for this session.
 */
export function summarize(session: FocusSession, history: CompletedPoint[] = []): SessionSummary {
  if (session.endedAt === undefined || session.endReason === undefined) {
    throw new Error('Only an ended session can be summarized.');
  }
  const { endedAt, endReason, unlocks } = session;
  const figures = sessionFigures(session, history, endedAt);
  return {
    id: session.id,
    assignmentId: session.assignmentId,
    course: session.course,
    date: localDate(session.startedAt),
    difficulty: session.difficulty,
    ...figures,
    unlockCount: unlocks.length,
    unlockMinutes: unlocks.reduce((sum, unlock) => sum + unlock.minutes, 0),
    endReason,
    startedAt: session.startedAt,
    endedAt,
  };
}
