import { summarizeNight, nightReport } from './night.ts';
import { pickSuggestion, checkSuggestion, sentenceFor } from './suggestions.ts';
import { reportFacts, fillReport, type ReportReply } from './report.ts';
import { sortByDue } from './logic.ts';
import { endSession, mergeExtensionUnlocks, summarize } from './focus-session.ts';
import { nextRound, lastClosedRound } from './rounds.ts';
import { completedPoints, planningMinutes, sessionTimes } from './focus-formulas.ts';
import {
  MIN_PARTS,
  MAX_PARTS,
  RATING_VERSION,
  type ExtensionUnlock,
  type EndReason,
  type FocusSession,
  type DifficultyEstimate,
  type PlannerState,
  type SessionSummary,
} from './focus-types.ts';
import { hourProfile, hourQualityFor } from './focus-hours.ts';
import { planDay, splitTask } from './plan-engine.ts';
import type { Suggestion } from './suggestions.ts';
import type { CalendarSpan } from './calendar-spans.ts';
import type { Places } from './travel.ts';
import type { Assignment, StudyBlock } from './types.ts';

export const DEFAULT_DIFFICULTY = 5;
export const DEFAULT_GROUP = 'mock';
export const MAX_NAME_LENGTH = 24;
export const MAX_SESSIONS = 200;
export const PREFETCH_LIMIT = 10;
export const CLOCK_MS = 30_000;
export type DailyReport = {
  win: string;
  experiment: string | null;
  tonight: string | null;
  suggestion: Suggestion | null;
  tried: boolean | null;
  accepted?: boolean;
};
export type PendingSuggestion = { round: string; kind: Suggestion['kind']; tried: boolean };
export type PendingPost = { summary: SessionSummary; displayName: string; group: string };
export type PlanOverride = { more: Record<string, number>; bedtime?: string };

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date, YYYY-MM-DD. */
export function localDate(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local time, HH:MM. */
export function localTime(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function randomHex(bytes: number) {
  const values = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(values);
  } else {
    for (let i = 0; i < bytes; i += 1) values[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(values, (v) => v.toString(16).padStart(2, '0')).join('');
}

export function newInstallId() {
  const hex = randomHex(16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${randomHex(3)}`;

export function validSplits(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (value && typeof value === 'object') {
    for (const [id, count] of Object.entries(value)) {
      if (Number.isInteger(count) && count >= MIN_PARTS && count <= MAX_PARTS) out[id] = count;
    }
  }
  return out;
}

/** True once a session has been started on a part of the assignment. */
export function partStarted(sessions: FocusSession[], assignmentId: string) {
  return sessions.some((s) => s.assignmentId === assignmentId && s.part !== undefined);
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function usedOn(sessions: FocusSession[], now: number) {
  const round = nextRound(now);
  return sessions
    .filter((s) => s.startedAt >= round.opensAt && s.startedAt < round.closesAt)
    .flatMap((s) => s.unlocks)
    .reduce((sum, u) => sum + u.minutes, 0);
}

/** Minutes of a session that count as task time so far (T_task). */
export function sessionMinutes(session: FocusSession, now: number) {
  return sessionTimes(session, now).taskMinutes;
}

/** Assignments the student has finished: submitted at the LMS, or a session ended on submission. */
export function completedChecker(sessions: FocusSession[], assignments: Assignment[]) {
  const done = new Set(assignments.filter((a) => a.status !== 'open').map((a) => a.id));
  for (const s of sessions) if (s.endReason === 'submitted') done.add(s.assignmentId);
  return (assignmentId: string) => done.has(assignmentId);
}

type PlanInputs = {
  assignments: Assignment[];
  blocks: StudyBlock[];
  sessions: FocusSession[];
  planner: PlannerState;
  difficulty: Record<string, DifficultyEstimate>;
  splits: Record<string, number>;
  now: number;
  calendar: CalendarSpan[];
  places: Places;
  override?: { more: Record<string, number>; bedtime?: string };
};

export function buildPlan({
  assignments,
  blocks,
  sessions,
  planner,
  difficulty,
  splits,
  now,
  calendar,
  places,
  override,
}: PlanInputs) {
  try {
    const date = localDate(now);
    const round = nextRound(now);
    const history = completedPoints(sessions, completedChecker(sessions, assignments));
    const tasks = assignments
      .filter((a) => a.status === 'open')
      .flatMap((a) => {
        const own = sessions.filter((s) => s.assignmentId === a.id);
        const logged = own.reduce((sum, s) => sum + sessionMinutes(s, now), 0);
        const level = difficulty[a.id]?.difficulty ?? DEFAULT_DIFFICULTY;
        const expected = planningMinutes(level, history) + (override?.more?.[a.course] ?? 0);
        const base = { assignmentId: a.id, title: a.title, course: a.course, due: a.due, difficulty: level };
        const count = splits[a.id];
        if (count) {
          // Each part is T̂/count. A part marked done is finished; the rest show what is left.
          return splitTask(base, expected, count, (index) => {
            const mine = own.filter((s) => s.part?.index === index);
            return {
              logged: mine.reduce((sum, s) => sum + sessionMinutes(s, now), 0),
              done: mine.some((s) => s.endReason === 'done'),
            };
          });
        }
        return [{ ...base, remainingMinutes: Math.max(0, Math.round(expected - logged)) }];
      });
    const workedMinutesToday = Math.round(
      sessions
        .filter((s) => s.startedAt >= round.opensAt && s.startedAt < round.closesAt)
        .reduce((sum, s) => sum + sessionMinutes(s, now), 0),
    );
    const plan = planDay({
      date,
      now: localTime(now),
      eveningDate: round.id,
      tasks,
      pinned: blocks,
      state: override?.bedtime
        ? { ...planner, settings: { ...planner.settings, bedtime: override.bedtime } }
        : planner,
      workedMinutesToday,
      hourQuality: hourQualityFor(hourProfile(sessions)),
      calendar,
      places,
    });
    return { plan, error: null };
  } catch (caught) {
    return { plan: null, error: `Talon couldn't build today's plan (${describe(caught)}).` };
  }
}

export function ratingsNeeded(
  assignments: Assignment[],
  difficulty: Record<string, DifficultyEstimate>,
  attempted: ReadonlySet<string>,
) {
  return sortByDue(assignments.filter((a) => a.status === 'open'))
    .slice(0, PREFETCH_LIMIT)
    .filter((a) => {
      const known = difficulty[a.id];
      return !attempted.has(a.id) && (!known || known.fallback || known.version !== RATING_VERSION);
    });
}

export function finishSession(
  running: FocusSession,
  sessions: FocusSession[],
  assignments: Assignment[],
  laptop: ExtensionUnlock[],
  now: number,
  reason: EndReason,
) {
  const ended = endSession(mergeExtensionUnlocks(running, laptop), now, reason);
  const history = completedPoints(
    sessions.filter((s) => s.id !== running.id),
    completedChecker(sessions, assignments),
    running.assignmentId,
  );
  const summary = summarize(ended, history);
  return { ended: { ...ended, plannedMinutes: summary.t0 }, summary };
}

export function makeMorningReport(
  sessions: FocusSession[],
  reports: Record<string, DailyReport>,
  now: number,
  previewGuess = false,
) {
  const closed = lastClosedRound(now);
  const night = summarizeNight(closed, sessions, now);
  if (!night) return null;
  const beforeRound = lastClosedRound(closed.opensAt - 1);
  const before = summarizeNight(beforeRound, sessions, now);
  const prior =
    reports[beforeRound.id]?.suggestion ?? (previewGuess && before ? pickSuggestion([before]) : null);
  const checked = prior ? checkSuggestion(prior, night) : null;
  const olderRound = lastClosedRound(beforeRound.opensAt - 1);
  const older = summarizeNight(olderRound, sessions, now);
  const history = [
    night,
    ...(before ? [{ ...before, suggestion: reports[beforeRound.id]?.suggestion ?? null }] : []),
    ...(older ? [{ ...older, suggestion: reports[olderRound.id]?.suggestion ?? null }] : []),
  ];
  const suggestion = pickSuggestion(history);
  const local = nightReport(night);
  const report: DailyReport = {
    win: local.win,
    experiment: checked
      ? checked.tried
        ? 'You tried the experiment.'
        : 'The experiment was not tried yet.'
      : null,
    tonight: suggestion ? sentenceFor(suggestion) : null,
    suggestion,
    tried: checked?.tried ?? null,
  };
  const pending: PendingSuggestion | null =
    prior && checked ? { round: closed.id, kind: prior.kind, tried: checked.tried } : null;
  const { facts, labels } = reportFacts(night, before, prior);
  if (facts.suggestion && suggestion) {
    let label = Object.keys(labels).find((key) => labels[key] === suggestion.course) ?? null;
    if (!label && suggestion.course && Object.keys(labels).length < 8) {
      label = `{${String.fromCharCode(65 + Object.keys(labels).length)}}`;
      labels[label] = suggestion.course;
    }
    facts.suggestion = { kind: suggestion.kind, class: label, minutes: suggestion.minutes };
  } else if (!suggestion) facts.suggestion = null;
  return { round: closed.id, report, pending, facts, labels };
}

export function fillMorningReport(
  report: DailyReport,
  reply: ReportReply,
  labels: Record<string, string>,
): DailyReport {
  const filled = fillReport(reply, labels);
  return {
    ...report,
    win: filled.win ?? report.win,
    experiment: filled.experiment ?? report.experiment,
    tonight: filled.tonight ?? report.tonight,
  };
}

export function acceptMorningSuggestion(
  state: {
    reports: Record<string, DailyReport>;
    overrides: Record<string, PlanOverride>;
    splits: Record<string, number>;
    sessions: FocusSession[];
    difficulty: Record<string, DifficultyEstimate>;
  },
  assignments: Assignment[],
  now: number,
) {
  const id = lastClosedRound(now).id;
  const report = state.reports[id];
  if (!report?.suggestion || report.accepted) return null;
  const suggestion = report.suggestion;
  const round = nextRound(now).id;
  const old = state.overrides[round] ?? { more: {} };
  const override = { ...old, more: { ...old.more } };
  let splits = state.splits;
  if (suggestion.kind === 'more-time' && suggestion.course && suggestion.minutes)
    override.more[suggestion.course] = (override.more[suggestion.course] ?? 0) + suggestion.minutes;
  if (suggestion.kind === 'stop-earlier') {
    const m = Math.max(21 * 60, suggestion.before - 20) % 1440;
    override.bedtime = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  if (suggestion.kind === 'split') {
    const task = assignments
      .filter(
        (a) =>
          a.status === 'open' &&
          a.course === suggestion.course &&
          !state.splits[a.id] &&
          !state.sessions.some((s) => s.assignmentId === a.id),
      )
      .sort((a, b) => (state.difficulty[b.id]?.minutes ?? 0) - (state.difficulty[a.id]?.minutes ?? 0))[0];
    if (task) splits = { ...splits, [task.id]: 2 };
  }
  return {
    reports: { ...state.reports, [id]: { ...report, accepted: true } },
    overrides: { ...state.overrides, [round]: override },
    splits,
  };
}
