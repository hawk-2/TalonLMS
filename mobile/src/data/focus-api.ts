import type { ReportFacts, ReportReply } from './report.ts';
import type { Suggestion } from './suggestions.ts';
// Gateway client for focus sessions, the leaderboard, difficulty and plan events.

import type { Assignment } from './types.ts';
import type {
  DifficultyEstimate,
  ExtensionUnlock,
  FocusSession,
  Leaderboard,
  LeaderboardRow,
  PlanEvent,
  PlanEventReply,
  SessionSummary,
  SurveyBody,
} from './focus-types.ts';
import { PREVIEW, previewReply } from './preview.ts';

export type FocusApiConfig = {
  gateway: string;
  teamCode: string;
  /** Install ID that names this student on the leaderboard. Sent as X-Talon-Student. */
  studentId: string;
  fetch?: typeof fetch;
};

const TIMEOUT_MS = 10_000;
const UNREACHABLE = 'Talon could not reach its service. Check your connection and try again.';
const TIMED_OUT = "Talon's service took too long to answer. Try again.";
const UNEXPECTED = "Talon's service sent an unexpected answer.";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Complexity and volume are optional, and when present are integers from 1 to 10. */
const isOptionalRating = (value: unknown) =>
  value === undefined || (isNumber(value) && Number.isInteger(value) && value >= 1 && value <= 10);

function unexpected(what: string): never {
  throw new Error(`${UNEXPECTED} (${what})`);
}

/** One call to the gateway. Returns the parsed reply, or undefined when `expectBody` is false. */
async function call(
  config: FocusApiConfig,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  expectBody = true,
  timeoutMs = TIMEOUT_MS,
): Promise<unknown> {
  // Preview mode never reaches the service: it gets a made-up answer instead.
  if (PREVIEW) return previewReply(method, path, body);
  const fetchFn = config.fetch ?? globalThis.fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetchFn(`${config.gateway.replace(/\/+$/, '')}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${config.teamCode}`,
          'x-talon-student': config.studentId,
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
    } catch {
      throw new Error(timedOut ? TIMED_OUT : UNREACHABLE);
    }

    if (!response.ok) {
      let message: string | undefined;
      try {
        const data: unknown = await response.json();
        if (isObject(data) && isString(data.error) && data.error) message = data.error;
      } catch {
        // The reply wasn't JSON; the status is all there is to report.
      }
      throw new Error(message ?? `Talon's service answered ${response.status}.`);
    }
    if (!expectBody) return undefined;

    try {
      return await response.json();
    } catch (error) {
      throw new Error(timedOut ? TIMED_OUT : UNEXPECTED, { cause: error });
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function putProfile(config: FocusApiConfig, displayName: string): Promise<void> {
  await call(config, 'PUT', '/v1/focus/profile', { displayName }, false);
}

export async function postSession(
  config: FocusApiConfig,
  summary: SessionSummary,
  displayName: string,
  group: string,
): Promise<void> {
  await call(config, 'POST', '/v1/focus/sessions', { summary, displayName, group }, false);
}

export async function postSurvey(config: FocusApiConfig, body: SurveyBody): Promise<void> {
  await call(config, 'POST', '/v1/survey', body, false);
}

export async function setCurrentSession(config: FocusApiConfig, session: FocusSession | null): Promise<void> {
  await call(config, 'PUT', '/v1/focus/current', { session }, false);
}

/** The running session as the gateway holds it, with the laptop unlocks the extension logged. */
export type CurrentSession = { id: string; extensionUnlocks: ExtensionUnlock[] };

/** Laptop unlocks are asked for with a short timeout so ending a session never waits long. */
const CURRENT_TIMEOUT_MS = 3_000;

function readExtensionUnlock(value: unknown): ExtensionUnlock | null {
  if (!isObject(value) || !isString(value.id) || !value.id || !isNumber(value.minutes) || !isNumber(value.startedAt)) {
    return null;
  }
  if (value.minutes <= 0) return null;
  return { id: value.id, minutes: value.minutes, startedAt: value.startedAt };
}

/** GET /v1/focus/current. Null when no session is running. */
export async function getCurrentSession(config: FocusApiConfig, timeoutMs = CURRENT_TIMEOUT_MS): Promise<CurrentSession | null> {
  const data = await call(config, 'GET', '/v1/focus/current', undefined, true, timeoutMs);
  if (!isObject(data) || !('session' in data)) return unexpected('current session');
  if (data.session === null) return null;
  const session = data.session;
  if (!isObject(session) || !isString(session.id)) return unexpected('current session');
  const list = session.extensionUnlocks;
  if (list !== undefined && !Array.isArray(list)) return unexpected('current session');
  const extensionUnlocks = (list ?? []).map(readExtensionUnlock).filter((u): u is ExtensionUnlock => u !== null);
  return { id: session.id, extensionUnlocks };
}

/** Laptop unlocks logged for `sessionId`, or an empty list when the gateway can't say. Never throws. */
export async function fetchExtensionUnlocks(config: FocusApiConfig, sessionId: string): Promise<ExtensionUnlock[]> {
  try {
    const current = await getCurrentSession(config);
    return current && current.id === sessionId ? current.extensionUnlocks : [];
  } catch {
    return [];
  }
}

function readRow(value: unknown): LeaderboardRow {
  if (
    !isObject(value) ||
    !isNumber(value.rank) ||
    !isString(value.name) ||
    !(value.rating === null || isNumber(value.rating)) ||
    !(value.focusPercent === null || isNumber(value.focusPercent)) ||
    !isNumber(value.minutesWorked) ||
    !isNumber(value.streak) ||
    typeof value.qualifies !== 'boolean'
  ) {
    return unexpected('leaderboard row');
  }
  return value as unknown as LeaderboardRow;
}

export async function getLeaderboard(config: FocusApiConfig, group: string, date: string, round?: string): Promise<Leaderboard> {
  const data = await call(
    config,
    'GET',
    `/v1/leaderboard?group=${encodeURIComponent(group)}&date=${encodeURIComponent(date)}${round ? `&round=${encodeURIComponent(round)}&tz=${new Date().getTimezoneOffset()}` : ''}`,
  );
  if (!isObject(data) || !isString(data.group) || !isString(data.date) || !Array.isArray(data.rows)) {
    return unexpected('leaderboard');
  }
  if (typeof data.formulasPending !== 'boolean') return unexpected('leaderboard');
  return { group: data.group, date: data.date, rows: data.rows.map(readRow), formulasPending: data.formulasPending, ...(isString(data.round) && typeof data.final === 'boolean' ? { round: data.round, final: data.final } : {}) };
}

export async function estimateDifficulty(config: FocusApiConfig, assignment: Assignment): Promise<DifficultyEstimate> {
  const { id, title, course, instructions, resources } = assignment;
  const data = await call(config, 'POST', '/v1/difficulty', {
    assignment: {
      id,
      title,
      course,
      ...(instructions === undefined ? {} : { instructions }),
      ...(resources === undefined ? {} : { resources }),
    },
  });
  if (
    !isObject(data) ||
    !isString(data.assignmentId) ||
    !isNumber(data.difficulty) ||
    data.difficulty < 1 ||
    data.difficulty > 10 ||
    !isNumber(data.minutes) ||
    !isString(data.reason) ||
    typeof data.fallback !== 'boolean' ||
    !isOptionalRating(data.complexity) ||
    !isOptionalRating(data.volume) ||
    !(data.version === undefined || (isNumber(data.version) && Number.isInteger(data.version) && data.version > 0))
  ) {
    return unexpected('difficulty estimate');
  }
  return {
    assignmentId: data.assignmentId,
    ...(data.version === undefined ? {} : { version: data.version as number }),
    difficulty: data.difficulty,
    minutes: data.minutes,
    ...(data.complexity === undefined ? {} : { complexity: data.complexity as number }),
    ...(data.volume === undefined ? {} : { volume: data.volume as number }),
    reason: data.reason,
    fallback: data.fallback,
  };
}

const optionalString = (value: unknown) => value === undefined || isString(value);

function isPlanEvent(value: unknown): value is PlanEvent {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'break':
      return isNumber(value.minutes) && optionalString(value.label);
    case 'protect':
      return optionalString(value.date) && isString(value.start) && isString(value.end) && isString(value.label);
    case 'skip':
      return isString(value.assignmentId);
    case 'cap':
      return isNumber(value.minutes);
    default:
      return false;
  }
}

export async function parsePlanEvent(config: FocusApiConfig, text: string, context: { date: string; now: string }): Promise<PlanEventReply> {
  const data = await call(config, 'POST', '/v1/plan/event', { text, date: context.date, now: context.now });
  if (!isObject(data) || !isString(data.explanation)) return unexpected('plan event');
  if (data.event !== null && !isPlanEvent(data.event)) return unexpected('plan event');
  return { event: data.event, explanation: data.explanation };
}

export async function postReport(config: FocusApiConfig, round: string, facts: ReportFacts): Promise<ReportReply> {
  const data = await call(config, 'POST', '/v1/report', { round, facts });
  if (!isObject(data) || ![data.win, data.experiment, data.tonight].every((v) => v === null || isString(v))) return unexpected('report');
  return data as ReportReply;
}

export async function postSuggestion(config: FocusApiConfig, round: string, kind: Suggestion['kind'], tried: boolean): Promise<void> {
  await call(config, 'POST', '/v1/suggestion', { round, kind, tried }, false);
}
