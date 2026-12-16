// The mock competition's survey: which day it reviews, what counts as answered, and the retry queue.

import type {
  FocusSession,
  SurveyAnswers,
  SurveyEstimate,
  SurveyHonesty,
  SurveySessions,
} from './focus-types.ts';

export const MAX_SURVEY_TEXT = 1000;
/** Answered cycles and queued surveys kept on the phone. */
const MAX_KEPT = 60;

export type PendingSurvey = { cycle: string; displayName: string; answers: SurveyAnswers };

const pad = (n: number) => String(n).padStart(2, '0');

function dayOf(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day before `now`, local, YYYY-MM-DD. */
export function yesterdayOf(now: number) {
  const d = new Date(now);
  return dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12).getTime());
}

/**
 * The day the survey reviews: the latest date before today with an ended session on this phone.
 * With none it is yesterday, and `hasSessions` is false.
 */
export function pickCycle(
  sessions: Pick<FocusSession, 'startedAt' | 'endedAt'>[],
  now: number,
): { cycle: string; hasSessions: boolean } {
  const today = dayOf(now);
  let best: string | null = null;
  for (const s of sessions) {
    if (s.endedAt === undefined) continue;
    const date = dayOf(s.startedAt);
    if (date < today && (best === null || date > best)) best = date;
  }
  return best ? { cycle: best, hasSessions: true } : { cycle: yesterdayOf(now), hasSessions: false };
}

/** Whether a cycle was answered. A queued survey counts, since it is on its way. */
export function isAnswered(state: { surveysAnswered: string[]; surveyPending: PendingSurvey[] }, cycle: string) {
  return state.surveysAnswered.includes(cycle) || state.surveyPending.some((p) => p.cycle === cycle);
}

/** The cycle to prompt for on Home, or null when it has no sessions here or is already answered. */
export function surveyDue(
  state: { sessions: Pick<FocusSession, 'startedAt' | 'endedAt'>[]; surveysAnswered: string[]; surveyPending: PendingSurvey[] },
  now: number,
): string | null {
  const { cycle, hasSessions } = pickCycle(state.sessions, now);
  return hasSessions && !isAnswered(state, cycle) ? cycle : null;
}

/** Marks the cycle answered and queues the survey to send. A second survey for a cycle replaces the first. */
export function enqueueSurvey(
  state: { surveysAnswered: string[]; surveyPending: PendingSurvey[] },
  item: PendingSurvey,
) {
  return {
    surveysAnswered: [...state.surveysAnswered.filter((c) => c !== item.cycle), item.cycle].slice(-MAX_KEPT),
    surveyPending: [...state.surveyPending.filter((p) => p.cycle !== item.cycle), item].slice(-MAX_KEPT),
  };
}

/** Drops a sent survey from the queue. The cycle stays answered. */
export function dequeueSurvey(pending: PendingSurvey[], sent: PendingSurvey) {
  return pending.filter((p) => p !== sent);
}

/** What the survey form holds while it is being filled in. */
export type SurveyDraft = {
  sessions?: SurveySessions;
  estimate?: SurveyEstimate;
  honesty?: SurveyHonesty;
  push?: SurveyAnswers['push'];
  fair: string;
  timing: string;
  confusing: string;
  change: string;
};

export const emptyDraft: SurveyDraft = { fair: '', timing: '', confusing: '', change: '' };

/** The answers once every choice question has one, or null. Free text is trimmed and cut to 1000 characters. */
export function completeAnswers(draft: SurveyDraft): SurveyAnswers | null {
  const { sessions, estimate, honesty, push } = draft;
  if (!sessions || !estimate || !honesty || !push) return null;
  const text = (value: string) => value.trim().slice(0, MAX_SURVEY_TEXT);
  return {
    sessions,
    estimate,
    fair: text(draft.fair),
    honesty,
    push,
    timing: text(draft.timing),
    confusing: text(draft.confusing),
    change: text(draft.change),
  };
}

const SESSIONS = ['0', '1', '2-3', '4+'];
const ESTIMATES = ['much-shorter', 'bit-short', 'about-right', 'bit-long', 'much-longer'];
const HONESTY = ['always', 'mostly', 'sometimes', 'rarely'];

/** Reads a saved queue, dropping anything malformed. */
export function readPending(value: unknown): PendingSurvey[] {
  if (!Array.isArray(value)) return [];
  const out: PendingSurvey[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { cycle, displayName, answers: a } = item as Partial<PendingSurvey>;
    if (typeof cycle !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(cycle) || typeof displayName !== 'string') continue;
    if (!a || typeof a !== 'object') continue;
    const ok =
      SESSIONS.includes(a.sessions) &&
      ESTIMATES.includes(a.estimate) &&
      HONESTY.includes(a.honesty) &&
      Number.isInteger(a.push) &&
      a.push >= 1 &&
      a.push <= 5 &&
      [a.fair, a.timing, a.confusing, a.change].every((t) => typeof t === 'string');
    if (ok) out.push({ cycle, displayName, answers: a });
  }
  return out.slice(-MAX_KEPT);
}

export function readCycles(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((c): c is string => typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c)).slice(-MAX_KEPT)
    : [];
}
