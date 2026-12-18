// Last night's round, told from the sessions on this phone. The numbers come from the
// formulas in focus-formulas.ts; the sentences here only arrange them.

import {
  dailyRating,
  sessionResult,
  sessionTimes,
  type SessionResult,
  type SessionTimes,
} from './focus-formulas.ts';
import { pickSuggestion, sentenceFor, type Suggestion } from './suggestions.ts';
import type { FocusSession } from './focus-types.ts';
import { lastClosedRound, type Round } from './rounds.ts';

export type NightSession = {
  id: string;
  title: string;
  course: string;
  startedAt: number;
  /** The end, or now for a session still running. */
  endedAt: number;
  /** Whole task minutes. */
  minutes: number;
  plannedMinutes: number | null;
  unlocks: number;
  /** Where each unlock falls, from 0 at the start to 1 at the end of the session's active time. */
  splits: number[];
  score: number | null;
};

export type Night = {
  round: Round;
  suggestion?: Suggestion | null;
  sessions: NightSession[];
  minutes: number;
  unlocks: number;
  /** Task minutes as a share of active minutes, 0 to 100. Null with no active time. */
  focusPercent: number | null;
  rating: number | null;
  /** Rounds in a row, ending with this one, with a counted session. */
  streak: number;
};

export type NightReport = { headline: string; win: string; tonight: string | null };

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
/** A streak can't be longer than this many rounds, whatever the sessions say. */
const MAX_STREAK = 400;
/** An abandoned session this short was a slip, not work. */
const ABANDONED_KEEP_MINUTES = 1;
/** One session under this length makes a short night. */
const SHORT_NIGHT_MINUTES = 15;
/** A plan counts as met when the work came within this many minutes of it. */
const PLAN_TOLERANCE_MINUTES = 3;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const inRound = (session: FocusSession, round: Round) =>
  session.startedAt >= round.opensAt && session.startedAt < round.closesAt;

const isIgnored = (session: FocusSession) =>
  session.endReason === 'abandoned' &&
  sessionTimes(session, session.endedAt ?? session.startedAt).taskMinutes < ABANDONED_KEEP_MINUTES;

/** Ended sessions of the round that count as work. */
function counted(sessions: FocusSession[], round: Round): FocusSession[] {
  return sessions.filter((s) => s.endedAt !== undefined && inRound(s, round) && !isIgnored(s));
}

/** Pause time inside the session before `at`. An open pause runs to `at`. */
function pausedBefore(session: FocusSession, at: number): number {
  return (session.pauses ?? []).reduce(
    (sum, pause) => sum + Math.max(0, Math.min(pause.endedAt ?? at, at) - Math.max(pause.startedAt, session.startedAt)),
    0,
  );
}

type Measured = { session: NightSession; activeMinutes: number };

function measure(session: FocusSession, now: number, all: FocusSession[]): Measured {
  const result = sessionResult(session, all);
  const times: SessionResult | SessionTimes = result ?? sessionTimes(session, now);
  const activeMs = times.activeMinutes * MS_PER_MINUTE;
  const splits = session.unlocks.map((unlock) =>
    activeMs > 0
      ? clamp((unlock.startedAt - session.startedAt - pausedBefore(session, unlock.startedAt)) / activeMs, 0, 1)
      : 0,
  );
  return {
    session: {
      id: session.id,
      title: session.title,
      course: session.course,
      startedAt: session.startedAt,
      endedAt: session.endedAt ?? now,
      minutes: Math.round(times.taskMinutes),
      plannedMinutes: session.plannedMinutes ?? null,
      unlocks: session.unlocks.length,
      splits,
      score: result?.score ?? null,
    },
    activeMinutes: times.activeMinutes,
  };
}

function streakFrom(round: Round, sessions: FocusSession[]): number {
  let streak = 0;
  let current: Round | null = round;
  // Each step back lands on the round before; a round without work ends the streak.
  while (current && streak < MAX_STREAK && counted(sessions, current).length > 0) {
    streak += 1;
    const before = lastClosedRound(current.opensAt - 1);
    current = before.id === current.id ? null : before;
  }
  return streak;
}

function build(round: Round, sessions: FocusSession[], now: number, running: FocusSession | undefined): Night {
  const measured: Measured[] = counted(sessions, round)
    .map((s) => measure(s, s.endedAt ?? now, sessions))
    .concat(running ? [measure(running, now, sessions)] : [])
    .sort((a, b) => a.session.startedAt - b.session.startedAt);

  const minutes = measured.reduce((sum, m) => sum + m.session.minutes, 0);
  const active = measured.reduce((sum, m) => sum + m.activeMinutes, 0);
  const scored = measured
    .map((m) => m.session)
    .flatMap((s) => (s.score !== null && s.plannedMinutes !== null ? [{ score: s.score, expectedMinutes: s.plannedMinutes }] : []));

  return {
    round,
    sessions: measured.map((m) => m.session),
    minutes,
    unlocks: measured.reduce((sum, m) => sum + m.session.unlocks, 0),
    focusPercent: active > 0 ? Math.round((100 * minutes) / active) : null,
    rating: dailyRating(scored),
    streak: measured.length ? streakFrom(round, running ? [...sessions, { ...running, endedAt: now }] : sessions) : 0,
  };
}

/** The round as it ended. Null when no session in it counts as work. */
export function summarizeNight(round: Round, sessions: FocusSession[], now: number): Night | null {
  if (counted(sessions, round).length === 0) return null;
  return build(round, sessions, now, undefined);
}

/** The round so far, counting a session that is still running up to now. */
export function currentNight(round: Round, sessions: FocusSession[], now: number): Night {
  const running = sessions.find((s) => s.endedAt === undefined && inRound(s, round));
  return build(round, sessions, now, running);
}

/** Up to `count` rounds that had work, newest first. */
export function recentNights(sessions: FocusSession[], now: number, count: number): Night[] {
  const nights: Night[] = [];
  const earliest = Math.min(...sessions.map((s) => s.startedAt), now);
  let round: Round | null = lastClosedRound(now);
  while (round && nights.length < count && round.opensAt >= earliest - MS_PER_DAY) {
    const night = summarizeNight(round, sessions, now);
    if (night) nights.push(night);
    const before = lastClosedRound(round.opensAt - 1);
    round = before.id === round.id ? null : before;
  }
  return nights;
}

/** "2 h 56 min", "45 min", "1 h". */
export function durationText(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const minuteWord = (count: number) => `${count} ${count === 1 ? 'minute' : 'minutes'}`;
const unlockWord = (count: number) => `${count} ${count === 1 ? 'unlock' : 'unlocks'}`;

/** Unlocks a minute; a session with no minutes counts as one minute for this. */
const unlockRate = (session: NightSession) => session.unlocks / Math.max(session.minutes, 1);

/** The session that went best: fewest unlocks a minute, then the longest, then the earliest. */
function bestSession(sessions: NightSession[]): NightSession | null {
  if (sessions.length === 0) return null;
  return [...sessions].sort(
    (a, b) =>
      unlockRate(a) - unlockRate(b) ||
      b.minutes - a.minutes ||
      a.startedAt - b.startedAt ||
      a.id.localeCompare(b.id),
  )[0];
}

/** The plan is worth a mention only when there was one and the work missed it by a few minutes. */
function planClause(session: NightSession): string {
  const { plannedMinutes: planned, minutes } = session;
  if (planned === null || Math.abs(planned - minutes) < PLAN_TOLERANCE_MINUTES) return '';
  const difference = minuteWord(Math.abs(planned - minutes));
  return minutes < planned ? `, and you finished ${difference} early` : `, and you went ${difference} over`;
}

function winFor(best: NightSession | null): string {
  if (!best) return '';
  const length = minuteWord(best.minutes);
  const start =
    best.unlocks === 0
      ? `${best.course} ran ${length} without an unlock`
      : `${best.course} had ${unlockWord(best.unlocks)} in ${length}`;
  return `${start}${planClause(best)}.`;
}

/** The report of one night, written from its numbers. */
export function nightReport(night: Night): NightReport {
  const sessions = night.sessions;
  if (sessions.length === 0) return { headline: 'A quiet night', win: 'Nothing has been worked on yet.', tonight: null };
  const best = bestSession(sessions);
  const short = sessions.length === 1 && sessions[0].minutes < SHORT_NIGHT_MINUTES;
  let headline: string;
  if (short) headline = 'A short night';
  else if (sessions.every((s) => s.unlocks > 0)) headline = `You put in ${durationText(night.minutes)}`;
  else headline = `${best?.course ?? sessions[0].course} was your cleanest block`;
  const suggestion = pickSuggestion([night]);
  return { headline, win: winFor(best), tonight: suggestion ? sentenceFor(suggestion) : null };
}
