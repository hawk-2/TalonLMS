// When the student focuses best. Each ended session has a quality (its score over its scoring
// t0, which is its rating divided by 1000). The quality is spread over the clock hours the
// session covered, weighted by minutes, then pulled toward the student's overall mean so one
// session can't decide an hour.

import { sessionResult } from './focus-formulas.ts';
import type { FocusSession } from './focus-types.ts';

/** First and last hour of day the profile covers: 3 pm up to 11 pm. */
export const FIRST_HOUR = 15;
export const LAST_HOUR = 22;
/** Weight of the overall mean, counted in sessions of average length. */
export const PRIOR_SESSIONS = 3;
/** Sessions needed before the profile is trusted. */
export const MIN_SESSIONS = 3;

const MS_PER_MINUTE = 60_000;

export type HourStat = {
  /** Hour of day, 15 for 3 pm to 4 pm. */
  hour: number;
  /** Quality after shrinking toward the overall mean. Equals the mean for an hour with no data. */
  quality: number;
  /** Minute-weighted quality before shrinking, or null with no data. */
  rawQuality: number | null;
  /** Session minutes that fell in this hour. */
  minutes: number;
  /** Sessions that touched this hour. */
  sessions: number;
};

export type HourProfile = {
  hours: HourStat[];
  /** Minute-weighted mean quality over every session, or null with none. */
  mean: number | null;
  /** Ended sessions with a score. */
  sessionCount: number;
  /** True once there are enough sessions to plan from. */
  ready: boolean;
};

/** A session's quality: score / t0. Null until it has ended with a scoring t0. */
export function sessionQuality(session: FocusSession, all: FocusSession[]): number | null {
  const result = sessionResult(session, all);
  if (!result || !(result.expectedMinutes > 0)) return null;
  return result.score / result.expectedMinutes;
}

/** Minutes of [from, to] in each local hour of day, keyed by hour. */
function minutesByHour(from: number, to: number) {
  const out = new Map<number, number>();
  let cursor = from;
  while (cursor < to) {
    const boundary = new Date(cursor);
    boundary.setMinutes(0, 0, 0);
    boundary.setHours(boundary.getHours() + 1);
    const upTo = Math.min(to, boundary.getTime());
    const hour = new Date(cursor).getHours();
    out.set(hour, (out.get(hour) ?? 0) + (upTo - cursor) / MS_PER_MINUTE);
    cursor = upTo;
  }
  return out;
}

export function hourProfile(sessions: FocusSession[]): HourProfile {
  const sums = new Map<number, { weighted: number; minutes: number; sessions: number }>();
  let weighted = 0;
  let minutes = 0;
  let count = 0;

  for (const session of sessions) {
    if (session.endedAt === undefined) continue;
    const quality = sessionQuality(session, sessions);
    if (quality === null) continue;
    const spread = minutesByHour(session.startedAt, session.endedAt);
    const length = [...spread.values()].reduce((a, b) => a + b, 0);
    if (!(length > 0)) continue;
    count += 1;
    weighted += quality * length;
    minutes += length;
    for (const [hour, m] of spread) {
      const sum = sums.get(hour) ?? { weighted: 0, minutes: 0, sessions: 0 };
      sums.set(hour, { weighted: sum.weighted + quality * m, minutes: sum.minutes + m, sessions: sum.sessions + 1 });
    }
  }

  const mean = minutes > 0 ? weighted / minutes : null;
  // Three average-length sessions' worth of minutes pull each hour toward the mean.
  const prior = count > 0 ? (PRIOR_SESSIONS * minutes) / count : 0;
  const hours: HourStat[] = [];
  for (let hour = FIRST_HOUR; hour <= LAST_HOUR; hour += 1) {
    const sum = sums.get(hour);
    const raw = sum && sum.minutes > 0 ? sum.weighted / sum.minutes : null;
    const quality =
      mean === null ? 0 : ((sum?.weighted ?? 0) + prior * mean) / ((sum?.minutes ?? 0) + prior);
    hours.push({ hour, quality, rawQuality: raw, minutes: sum?.minutes ?? 0, sessions: sum?.sessions ?? 0 });
  }
  return { hours, mean, sessionCount: count, ready: count >= MIN_SESSIONS };
}

/** The hours with the highest quality, best first. Only hours with data count. Empty until the profile is ready. */
export function bestHours(profile: HourProfile, count = 2): number[] {
  if (!profile.ready) return [];
  return profile.hours
    .filter((h) => h.minutes > 0)
    .sort((a, b) => b.quality - a.quality || a.hour - b.hour)
    .slice(0, count)
    .map((h) => h.hour);
}

/** Quality by hour for the planner, or undefined while the profile can't be trusted. */
export function hourQualityFor(profile: HourProfile): Record<number, number> | undefined {
  if (!profile.ready) return undefined;
  return Object.fromEntries(profile.hours.map((h) => [h.hour, h.quality]));
}

const clock12 = (hour: number) => String(hour % 12 || 12);

/** "7 to 9 pm" for hours 19 and 20; separate runs join with "and". */
export function describeHours(hours: number[]): string {
  const sorted = [...new Set(hours)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const hour of sorted) {
    const last = runs[runs.length - 1];
    if (last && last[1] === hour - 1) last[1] = hour;
    else runs.push([hour, hour]);
  }
  return runs
    .map(([from, to]) => {
      const suffix = to + 1 >= 12 && to + 1 < 24 ? 'pm' : 'am';
      return `${clock12(from)} to ${clock12(to + 1)} ${suffix}`;
    })
    .join(' and ');
}
