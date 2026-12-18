import { nextRound } from './rounds.ts';
// Pure focus-session logic: no React, no network.

import { sessionFigures, type CompletedPoint } from './focus-formulas.ts';
import {
  DAILY_ALLOWANCE_MINUTES,
  MAX_PARTS,
  MAX_PAUSE_MINUTES,
  MAX_PAUSES,
  MIN_PARTS,
  type EndReason,
  type ExtensionUnlock,
  type FocusSession,
  type SessionPart,
  type SessionSummary,
  type UnlockSource,
} from './focus-types.ts';

export type SessionTarget = {
  assignmentId: string;
  title: string;
  course: string;
  difficulty: number;
  /** Set when the student split the assignment into equal parts. */
  part?: SessionPart;
};

/** The longest single soft unlock, in minutes. */
const MAX_UNLOCK_MINUTES = 60;

const MS_PER_MINUTE = 60_000;
const MAX_PAUSE_MS = MAX_PAUSE_MINUTES * MS_PER_MINUTE;

function checkPart(part: SessionPart) {
  const { index, count } = part;
  if (!Number.isInteger(count) || count < MIN_PARTS || count > MAX_PARTS) {
    throw new Error(`An assignment splits into ${MIN_PARTS} to ${MAX_PARTS} parts.`);
  }
  if (!Number.isInteger(index) || index < 1 || index > count) {
    throw new Error(`Part ${index} isn't one of the ${count} parts.`);
  }
}

export function startSession(target: SessionTarget, now: number, id: string): FocusSession {
  if (target.part) checkPart(target.part);
  return {
    id,
    assignmentId: target.assignmentId,
    title: target.title,
    course: target.course,
    difficulty: target.difficulty,
    startedAt: now,
    unlocks: [],
    pauses: [],
    ...(target.part ? { part: { index: target.part.index, count: target.part.count } } : {}),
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

/** When an open pause ends by itself, or null when no pause is open. */
export function pauseEndsAt(session: FocusSession): number | null {
  const open = session.pauses.find((p) => p.endedAt === undefined);
  return open ? open.startedAt + MAX_PAUSE_MS : null;
}

/** True while the timer is stopped for a pause. A pause older than MAX_PAUSE_MINUTES has already ended. */
export function isPaused(session: FocusSession, now: number = Date.now()): boolean {
  const ends = pauseEndsAt(session);
  return ends !== null && now < ends;
}

/** Pauses the student can still take in this session. */
export function pausesLeft(session: FocusSession): number {
  return Math.max(0, MAX_PAUSES - session.pauses.length);
}

/** Closes any pause that has run its full length, at the moment it ran out. */
function settlePauses(session: FocusSession, now: number): FocusSession {
  if (!session.pauses.some((p) => p.endedAt === undefined && now >= p.startedAt + MAX_PAUSE_MS)) return session;
  return {
    ...session,
    pauses: session.pauses.map((p) =>
      p.endedAt === undefined && now >= p.startedAt + MAX_PAUSE_MS ? { ...p, endedAt: p.startedAt + MAX_PAUSE_MS } : p,
    ),
  };
}

/** Stops the timer for a clean offline break. Pausing twice changes nothing; a third pause throws. */
export function pauseSession(session: FocusSession, now: number): FocusSession {
  if (session.endedAt !== undefined) throw new Error('This session has already ended.');
  const settled = settlePauses(session, now);
  if (isPaused(settled, now)) return settled;
  if (pausesLeft(settled) <= 0) {
    throw new Error(`A session allows ${MAX_PAUSES} pauses of up to ${MAX_PAUSE_MINUTES} minutes. Both are used.`);
  }
  return { ...settled, pauses: [...settled.pauses, { startedAt: now }] };
}

/** Restarts the timer after a pause. Resuming a running session changes nothing. */
export function resumeSession(session: FocusSession, now: number): FocusSession {
  if (session.endedAt !== undefined) throw new Error('This session has already ended.');
  const settled = settlePauses(session, now);
  if (!isPaused(settled, now)) return settled;
  return { ...settled, pauses: settled.pauses.map((p) => (p.endedAt === undefined ? { ...p, endedAt: now } : p)) };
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

/** Minutes of allowance left on a local date, never below zero. */
export function allowanceLeft(sessions: FocusSession[], date: string): number {
  return Math.max(0, DAILY_ALLOWANCE_MINUTES - allowanceUsed(sessions, date));
}

/** True when `minutes` more of unlocks would still fit the day's allowance. */
export function fitsAllowance(sessions: FocusSession[], date: string, minutes: number): boolean {
  return allowanceUsed(sessions, date) + minutes <= DAILY_ALLOWANCE_MINUTES;
}

/**
 * Adds laptop unlocks the extension reported as soft unlocks of this session. An unlock already
 * present (same id) is left alone. Returns the same session when nothing is new.
 */
export function mergeExtensionUnlocks(session: FocusSession, incoming: ExtensionUnlock[]): FocusSession {
  const known = new Set(session.unlocks.map((u) => u.id));
  const added = [];
  for (const item of incoming) {
    if (known.has(item.id)) continue;
    known.add(item.id);
    const minutes = Math.min(MAX_UNLOCK_MINUTES, Math.max(1, Math.round(item.minutes)));
    added.push({ id: item.id, startedAt: item.startedAt, minutes, source: 'extension' as const });
  }
  return added.length === 0 ? session : { ...session, unlocks: [...session.unlocks, ...added] };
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
    round: nextRound(session.startedAt).id,
    difficulty: session.difficulty,
    ...figures,
    unlockCount: unlocks.length,
    unlockMinutes: unlocks.reduce((sum, unlock) => sum + unlock.minutes, 0),
    endReason,
    startedAt: session.startedAt,
    endedAt,
  };
}
