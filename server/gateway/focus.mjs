// The focus routes: POST /v1/focus/sessions, PUT and GET /v1/focus/current,
// GET /v1/leaderboard and POST /v1/survey (docs/focus-api.md). POST /v1/difficulty keeps its ratings in the same
// store and asks the model through focus-ai.mjs. The gateway's handler has already checked the
// team code. Each request then names a student with X-Talon-Student, a random ID the phone makes
// on first launch.
//
// Everything is kept in one JSON file, so it reads the same under Bun and Node. The file is held
// in memory and rewritten whole after each change. For the mock the gateway trusts what the
// phone posts.

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { BadRequest, keyedLimiter } from './ai.mjs';
import { defaultMinutes, MINUTES_EXPONENT, MINUTES_SCALE } from './focus-ai.mjs';
import { FOCUS_ROUTES } from './handler.mjs';
import { previousDate, roundFinal } from './rounds.mjs';
import { KINDS, parseFacts } from './report.mjs';

// The deployed gateway ships only server/gateway, so these repeat mobile/src/data. Keep them equal.
/** Minutes of T0 a student needs in a day to rank (MIN_RANKED_T0 in focus-types.ts). */
export const MIN_RANKED_T0 = 30;
/** False now that the rating formulas are final, as FORMULAS_PENDING is in the app's focus-formulas.ts. */
export const FORMULAS_PENDING = false;
// Score = T̂ · (1 + BONUS·D/D_avg) · scale_focus · clamp(2 − T_leaderboard/T̂). They may change.
/** How much a session's difficulty relative to the student's average adds to its score. */
export const DIFFICULTY_BONUS = 0.25;
/** Each unlock takes this much off scale_focus, which never goes below the floor. */
export const UNLOCK_PENALTY = 0.1;
export const SCALE_FOCUS_FLOOR = 0.4;
/** Each unlock adds this many minutes to T_leaderboard. */
export const UNLOCK_LEADERBOARD_MINUTES = 2;
/** The time factor, 2 − T_leaderboard/T̂, is held to this range. */
export const TIME_FACTOR_MIN = 0.5;
export const TIME_FACTOR_MAX = 1.5;

const STUDENT = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const END_REASONS = new Set(['submitted', 'done', 'abandoned']);
const UNLOCK_SOURCES = new Set(['talon', 'screen-time']);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const L = {
  id: 100,
  assignmentId: 200,
  course: 80,
  title: 200,
  name: 40,
  group: 64,
  label: 60,
  text: 500,
  instructions: 4000,
  resources: 20,
  resource: 80,
  unlocks: 200,
};

// Calibration: the model's D counts as this many students' times.
export const CALIBRATION_MIN_STUDENTS = 3;
export const CALIBRATION_AI_WEIGHT = 3;
export const MAX_EXTENSION_UNLOCKS = 50;
export const MAX_EXTENSION_UNLOCK_MINUTES = 60;
// Plausibility limits for a posted summary.
export const FUTURE_SLACK_MS = 5 * 60_000;
export const MAX_SESSION_MS = 8 * 3_600_000;
export const MAX_DAY_CLOCK_MS = 16 * 3_600_000;
export const CLOCK_SLACK_MINUTES = 2;
export const T0_MIN_FACTOR = 0.25;
export const T0_MAX_FACTOR = 2;
/** A session can be one part of an assignment, so T0 may fall this much below the lower bound. */
export const T0_PART_DIVISOR = 4;

const NO_CONTENT = { status: 204 };
const NOT_ALLOWED = { status: 405, body: { error: 'method not allowed' } };
const TOO_MANY = 'Too many requests for now. Try again in a few minutes.';

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isTime = (value) => typeof value === 'number' && Number.isFinite(value);
/** Minutes or a count: a finite number from zero up. */
const isCount = (value) => isTime(value) && value >= 0;
/** The same, or null, which the app sends while its formulas are pending. */
const isNullableCount = (value) => value === null || isCount(value);
// D may be a decimal, so any finite number from 1 to 10 passes.
const isDifficulty = (value) => isTime(value) && value >= 1 && value <= 10;
// Control characters never belong in a name, a title or a label.
const clean = (value, limit) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
// Instructions keep line breaks so a worksheet's list of problems survives.
const cleanMultiline = (value, limit) =>
  typeof value === 'string'
    ? value.replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, limit)
    : '';

/** A real calendar date, not only the right shape: 2026-02-30 is refused. */
export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value;
}

/** The request's JSON body, which has to be one object. */
function object(raw) {
  try {
    const value = JSON.parse(raw);
    if (isRecord(value)) return value;
  } catch {
    // Refused below, like a body that isn't an object.
  }
  throw new BadRequest("The request wasn't in the expected form.");
}

const groupOf = (value) => {
  const group = clean(value, L.group);
  if (!group) throw new BadRequest('Send a group.');
  return group;
};

/** Checks a posted summary. Wrong numbers or dates are refused; long text is shortened. */
export function parseSummary(value) {
  const bad = () => new BadRequest('The session summary was not in the expected form.');
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim() || !isDate(value.date)) throw bad();
  if (typeof value.assignmentId !== 'string' || !value.assignmentId.trim() || typeof value.course !== 'string') throw bad();
  if (!isDifficulty(value.difficulty) || !isNullableCount(value.t0)) throw bad();
  if (!isNullableCount(value.focusedMinutes) || !isNullableCount(value.wastedMinutes)) throw bad();
  if (!Number.isInteger(value.unlockCount) || value.unlockCount < 0 || !isCount(value.unlockMinutes)) throw bad();
  if (!END_REASONS.has(value.endReason) || !isTime(value.startedAt) || !isTime(value.endedAt) || value.endedAt < value.startedAt) {
    throw bad();
  }
  if (value.round !== undefined && (!isDate(value.round) || ![value.date, previousDate(value.date)].includes(value.round))) throw bad();
  return {
    ...(value.round !== undefined ? { round: value.round } : {}),
    id: value.id.trim().slice(0, L.id),
    assignmentId: clean(value.assignmentId, L.assignmentId),
    course: clean(value.course, L.course),
    date: value.date,
    difficulty: value.difficulty,
    t0: value.t0,
    focusedMinutes: value.focusedMinutes,
    wastedMinutes: value.wastedMinutes,
    unlockCount: value.unlockCount,
    unlockMinutes: value.unlockMinutes,
    endReason: value.endReason,
    startedAt: value.startedAt,
    endedAt: value.endedAt,
  };
}

/** Checks the running session the phone sets. Anything unexpected is refused, not repaired. */
export function parseSession(value) {
  const bad = () => new BadRequest('The session was not in the expected form.');
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim() || !isDifficulty(value.difficulty)) throw bad();
  if (!isTime(value.startedAt) || (value.endedAt !== undefined && !isTime(value.endedAt)) || value.endedAt < value.startedAt) throw bad();
  if (value.endReason !== undefined && !END_REASONS.has(value.endReason)) throw bad();
  if (!Array.isArray(value.unlocks) || value.unlocks.length > L.unlocks) throw bad();
  return {
    id: value.id.trim().slice(0, L.id),
    assignmentId: clean(value.assignmentId, L.assignmentId),
    title: clean(value.title, L.title),
    course: clean(value.course, L.course),
    difficulty: value.difficulty,
    startedAt: value.startedAt,
    ...(isTime(value.endedAt) ? { endedAt: value.endedAt } : {}),
    ...(END_REASONS.has(value.endReason) ? { endReason: value.endReason } : {}),
    unlocks: value.unlocks.map((unlock) => {
      if (!isRecord(unlock) || !isTime(unlock.startedAt) || !isCount(unlock.minutes) || !UNLOCK_SOURCES.has(unlock.source)) throw bad();
      const label = clean(unlock.label, L.label);
      return {
        id: clean(unlock.id, L.id),
        startedAt: unlock.startedAt,
        minutes: unlock.minutes,
        source: unlock.source,
        ...(label ? { label } : {}),
      };
    }),
  };
}

/** The survey's choice questions and what each may answer. */
export const SURVEY_CHOICES = {
  sessions: ['0', '1', '2-3', '4+'],
  estimate: ['much-shorter', 'bit-short', 'about-right', 'bit-long', 'much-longer'],
  honesty: ['always', 'mostly', 'sometimes', 'rarely'],
};
/** The survey's free-text questions, each up to this many characters and allowed to be empty. */
export const SURVEY_TEXT = ['fair', 'timing', 'confusing', 'change'];
export const SURVEY_TEXT_LIMIT = 1000;
/** One survey response per student per cycle, and no more than this many in a cycle. */
export const MAX_SURVEYS_PER_CYCLE = 500;

/** Checks a posted survey response. Anything outside the questions and their answers is refused. */
export function parseSurvey(value) {
  const bad = () => new BadRequest('The survey was not in the expected form.');
  if (!isRecord(value) || !isRecord(value.answers) || !isDate(value.cycle)) throw bad();
  if (Object.keys(value).some((key) => !['cycle', 'displayName', 'answers'].includes(key))) throw bad();
  if (typeof value.displayName !== 'string' || value.displayName.length > L.name) throw bad();
  const displayName = clean(value.displayName, L.name);
  if (!displayName) throw bad();
  const { answers } = value;
  const keys = [...Object.keys(SURVEY_CHOICES), ...SURVEY_TEXT, 'push'];
  if (Object.keys(answers).length !== keys.length || keys.some((key) => !Object.hasOwn(answers, key))) throw bad();
  const parsed = {};
  for (const [key, allowed] of Object.entries(SURVEY_CHOICES)) {
    if (!allowed.includes(answers[key])) throw bad();
    parsed[key] = answers[key];
  }
  if (!Number.isInteger(answers.push) || answers.push < 1 || answers.push > 5) throw bad();
  parsed.push = answers.push;
  for (const key of SURVEY_TEXT) {
    if (typeof answers[key] !== 'string' || answers[key].length > SURVEY_TEXT_LIMIT) throw bad();
    parsed[key] = clean(answers[key], SURVEY_TEXT_LIMIT);
  }
  return { cycle: value.cycle, displayName, answers: parsed };
}

export function parseAssignment(value) {
  if (!isRecord(value) || !isRecord(value.assignment)) throw new BadRequest("The request wasn't in the expected form.");
  const { assignment } = value;
  if (typeof assignment.id !== 'string' || !assignment.id.trim()) {
    throw new BadRequest('Send the assignment with its id, title and course.');
  }
  return {
    id: assignment.id.trim().slice(0, L.assignmentId),
    title: clean(assignment.title, L.title) || 'Untitled',
    course: clean(assignment.course, L.course),
    instructions: cleanMultiline(assignment.instructions, L.instructions),
    resources: Array.isArray(assignment.resources)
      ? assignment.resources.slice(0, L.resources).map((resource) => clean(resource, L.resource)).filter(Boolean)
      : [],
  };
}

/** One session's worked minutes: how long it ran, rounded, less the unlocked minutes, never below 0. */
const workedMinutes = ({ startedAt, endedAt, unlockMinutes }) =>
  Math.max(0, Math.round((endedAt - startedAt) / 60_000) - (unlockMinutes ?? 0));

const DAY_MS = 86_400_000;
const utc = (date) => {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const iso = (time) => new Date(time).toISOString().slice(0, 10);

/** Days in a row, up to and including `date`, on which the student had a session. */
export function streak(days, date) {
  const had = new Set(days);
  let count = 0;
  for (let time = utc(date); had.has(iso(time)); time -= DAY_MS) count += 1;
  return count;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** scale_focus = max(0.4, 1 − 0.1 · unlockCount). */
export const scaleFocus = (unlockCount) => Math.max(SCALE_FOCUS_FLOOR, 1 - UNLOCK_PENALTY * unlockCount);

const hasTimes = (s) => typeof s.focusedMinutes === 'number' && typeof s.wastedMinutes === 'number';

/**
 * One session's score, or null when an old app version left out T̂, T_task or T_distracted:
 *
 *   T_leaderboard = T_task + T_distracted + 2 · unlockCount
 *   score = T̂ · (1 + 0.25 · D / D_avg) · scale_focus · clamp[0.5, 1.5](2 − T_leaderboard / T̂)
 */
export function scoreSession(session, dAvg) {
  if (!(typeof session.t0 === 'number' && session.t0 > 0 && hasTimes(session))) return null;
  const t0 = session.t0;
  const leaderboardMinutes = session.focusedMinutes + session.wastedMinutes + UNLOCK_LEADERBOARD_MINUTES * session.unlockCount;
  const timeFactor = clamp(2 - leaderboardMinutes / t0, TIME_FACTOR_MIN, TIME_FACTOR_MAX);
  return t0 * (1 + (DIFFICULTY_BONUS * session.difficulty) / dAvg) * scaleFocus(session.unlockCount) * timeFactor;
}

/**
 * The day's rating and focus percentage for one student's sessions in a group:
 *
 *   rating = round(1000 · Σ score / Σ T̂)    over the sessions that can be scored
 *   focusPercent = 100 · Σ T_task / Σ (T_task + T_distracted)
 *
 * D_avg is the student's average difficulty over `history`, every session the gateway has stored
 * for them (any day, any group); it defaults to `sessions`. A session without T̂, T_task or
 * T_distracted adds nothing. With none scorable the rating is null, and focusPercent is null when
 * no focused or wasted minutes were logged.
 */
export function rateDay(sessions, history = sessions) {
  const pool = history.length ? history : sessions;
  const dAvg = pool.reduce((sum, s) => sum + s.difficulty, 0) / (pool.length || 1) || 1;
  let score = 0;
  let planned = 0;
  let focused = 0;
  let wasted = 0;
  for (const session of sessions) {
    if (hasTimes(session)) {
      focused += session.focusedMinutes;
      wasted += session.wastedMinutes;
    }
    const points = scoreSession(session, dAvg);
    if (points === null) continue;
    score += points;
    planned += session.t0;
  }
  return {
    rating: planned > 0 ? Math.round((1000 * score) / planned) : null,
    focusPercent: focused + wasted > 0 ? (100 * focused) / (focused + wasted) : null,
  };
}

/** Rated students first, highest rating first. Then minutes worked, most first, then name. */
export function compareRows(a, b) {
  const aRated = typeof a.rating === 'number';
  const bRated = typeof b.rating === 'number';
  if (aRated !== bRated) return aRated ? -1 : 1;
  if (aRated && a.rating !== b.rating) return b.rating - a.rating;
  if (a.minutesWorked !== b.minutesWorked) return b.minutesWorked - a.minutesWorked;
  return a.name.localeCompare(b.name) || a.student.localeCompare(b.student);
}

/**
 * One row per student who posted a session in `group` that started on `date`. A student ranks
 * once their sessions that day add up to `minRankedT0` minutes of T0; a session with no T0 adds
 * nothing. The name comes from the student's latest post in the group.
 */
export const SUGGESTION_MULTIPLIER = 1.05;

const MAX_ROUNDS_KEPT = 14;

/** Drops all but the newest rounds from a record keyed by round date. */
function keepNewest(byRound) {
  for (const round of Object.keys(byRound).sort().slice(0, -MAX_ROUNDS_KEPT)) delete byRound[round];
}

export function leaderboard(data, { group, date, round, student: me, minRankedT0 = MIN_RANKED_T0, rate = rateDay, includeStudent = false }) {
  const rows = [];
  for (const [student, who] of Object.entries(data.students)) {
    const inGroup = who.posts.filter((post) => post.group === group);
    const sessions = inGroup.filter((post) => (round ? (post.summary.round ?? post.summary.date) === round : post.summary.date === date)).map((post) => post.summary);
    if (!sessions.length) continue;
    const latest = inGroup.reduce((a, b) => (b.postedAt > a.postedAt ? b : a));
    const t0 = sessions.reduce((sum, session) => sum + (session.t0 ?? 0), 0);
    const qualifies = t0 >= minRankedT0;
    const { rating, focusPercent } = rate(sessions, who.posts.map((post) => post.summary));
    const bonus = Boolean(round && qualifies && rating !== null && own(who.suggestions ?? {}, round)?.tried);
    rows.push({
      student,
      name: who.displayName || latest.displayName,
      rating: qualifies ? (bonus ? Math.round(rating * SUGGESTION_MULTIPLIER) : rating) : null,
      ...(bonus ? { bonus: true } : {}),
      focusPercent,
      minutesWorked: sessions.reduce((sum, session) => sum + workedMinutes(session), 0),
      streak: streak(inGroup.map((post) => post.summary.date), date),
      qualifies,
      ...(student === me ? { isMe: true } : {}),
    });
  }
  rows.sort(compareRows);
  return {
    group,
    date,
    // The student's ID never leaves the gateway: it only names the row.
    rows: rows.map(({ student, ...row }, index) => ({ rank: index + 1, ...row, ...(includeStudent ? { student } : {}) })),
    formulasPending: FORMULAS_PENDING,
  };
}

/**
 * Refuses a summary no honest phone would send. `dayClockMs` is the clock time of the student's
 * other sessions on the summary's date. Old-shape summaries (null T0 or minutes) skip those checks.
 */
export function checkPlausible(summary, { now, dayClockMs = 0 }) {
  const clockMs = summary.endedAt - summary.startedAt;
  if (summary.endedAt > now + FUTURE_SLACK_MS) throw new BadRequest('That session ends in the future.');
  if (clockMs > MAX_SESSION_MS) throw new BadRequest('A session can be at most 8 hours long.');
  if (hasTimes(summary) && summary.focusedMinutes + summary.wastedMinutes > clockMs / 60_000 + CLOCK_SLACK_MINUTES) {
    throw new BadRequest('The focused and distracted minutes are longer than the session.');
  }
  if (typeof summary.t0 === 'number') {
    const base = defaultMinutes(summary.difficulty);
    if (summary.t0 > T0_MAX_FACTOR * base || summary.t0 < (T0_MIN_FACTOR * base) / T0_PART_DIVISOR) {
      throw new BadRequest("The planned time doesn't fit this difficulty.");
    }
  }
  if (dayClockMs + clockMs > MAX_DAY_CLOCK_MS) throw new BadRequest('That is more than 16 hours of sessions in one day.');
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Nudges the model's D toward what students took. `totals` is each student's focused minutes on
 * the assignment, for students with a submitted session. With fewer than three students the
 * estimate is returned as it was. Otherwise D = (3·D_ai + m·median(implied D)) / (3 + m), to one
 * decimal, where implied D = clamp((T/5)^(1/1.4), 1, 10), and minutes follow from the new D.
 */
export function calibrate(estimate, totals) {
  const m = totals.length;
  if (m < CALIBRATION_MIN_STUDENTS) return estimate;
  const implied = totals.map((minutes) => clamp((minutes / MINUTES_SCALE) ** (1 / MINUTES_EXPONENT), 1, 10));
  const difficulty =
    Math.round(((CALIBRATION_AI_WEIGHT * estimate.difficulty + m * median(implied)) / (CALIBRATION_AI_WEIGHT + m)) * 10) / 10;
  return { ...estimate, difficulty, minutes: Math.round(defaultMinutes(difficulty)), calibrated: true, students: m };
}

// Version 2 added `surveys`. A version 1 file is read as it is, with no surveys, and written as 2.
const VERSION = 2;
export const RATING_VERSION = 2;

const empty = () => ({ version: VERSION, boardEpoch: randomUUID(), students: {}, difficulty: {}, surveys: {} });
// The file can't grow without bound: the oldest posts and ratings go first.
export const MAX_POSTS_PER_STUDENT = 500;
export const MAX_RATINGS = 5000;
// IDs from phones become keys, so reads and writes never touch a key an object already has.
const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);
const put = (object, key, value) =>
  Object.defineProperty(object, key, { value, enumerable: true, writable: true, configurable: true });

/**
 * One JSON file, held in memory. It's read on first use and rewritten whole after each change,
 * through a temp file so a crash can't leave it half written. Writes wait for each other. A file
 * that can't be read or parsed is never overwritten: the routes that need it answer 500 instead.
 */
function openFocusFile(path) {
  let data;
  let loading;
  let writes = Promise.resolve();

  const load = () => {
    loading ??= (async () => {
      let text;
      try {
        text = await readFile(path, 'utf8');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return (data = empty());
      }
      const saved = text.trim() ? JSON.parse(text) : empty();
      if (![1, VERSION].includes(saved?.version) || !isRecord(saved.students) || !isRecord(saved.difficulty)) {
        throw new Error('unknown format');
      }
      if (saved.surveys !== undefined && !isRecord(saved.surveys)) throw new Error('unknown format');
      return (data = { ...empty(), ...saved, version: VERSION });
    })();
    // A failed read is tried again on the next request instead of being kept as the outcome.
    return loading.catch((error) => {
      loading = undefined;
      throw error;
    });
  };

  const save = () => {
    const write = writes.then(async () => {
      await mkdir(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(data));
      await rename(tmp, path);
    });
    writes = write.catch(() => {});
    return write;
  };

  return {
    load,
    read: async (operation) => operation(await load()),
    async mutate(operation) {
      const result = operation(await load());
      await save();
      return result;
    },
  };
}

export function openFocusStore(path, { database, dailyBoard } = {}) {
  const file = openFocusFile(path);
  const storage = database ? database(file.load) : file;
  // Keep post ordering across machines and across restarts.
  const nextStamp = (data) => {
    data.lastStamp = Math.max(Date.now(), (data.lastStamp ?? 0) + 1);
    return data.lastStamp;
  };
  const student = (data, id) => {
    const known = own(data.students, id);
    if (known) return known;
    const made = { posts: [], current: null };
    put(data.students, id, made);
    return made;
  };

  return {
    /** Saves the display name even before the student has posted a session. */
    async putProfile(id, displayName) {
      return storage.mutate((data) => {
        const who = student(data, id);
        who.displayName = displayName;
        nextStamp(data);
      });
    },

    /** Adds a summary, replacing the student's earlier post with the same summary ID. */
    async putSummary(id, { displayName, group, summary }, now) {
      return storage.mutate((data) => {
        if (now !== undefined) {
          const dayClockMs = (own(data.students, id)?.posts ?? [])
            .filter((post) => post.summary.date === summary.date && post.summary.id !== summary.id)
            .reduce((sum, post) => sum + Math.max(0, post.summary.endedAt - post.summary.startedAt), 0);
          checkPlausible(summary, { now, dayClockMs });
        }
        const who = student(data, id);
        const post = { displayName, group, summary, postedAt: nextStamp(data) };
        const at = who.posts.findIndex((earlier) => earlier.summary.id === summary.id);
        if (at < 0) who.posts.push(post);
        else who.posts[at] = post;
        if (who.posts.length > MAX_POSTS_PER_STUDENT) {
          who.posts.sort((a, b) => a.postedAt - b.postedAt).splice(0, who.posts.length - MAX_POSTS_PER_STUDENT);
        }
      });
    },

    // The phone doesn't send extensionUnlocks, so a PUT for the same session keeps them.
    async setCurrent(id, session) {
      return storage.mutate((data) => {
        const who = student(data, id);
        const kept = session && who.current?.id === session.id ? who.current.extensionUnlocks : undefined;
        who.current = session && kept?.length ? { ...session, extensionUnlocks: kept } : session;
      });
    },

    async current(id) {
      return storage.read((data) => {
        const current = own(data.students, id)?.current;
        return current ? { ...current, extensionUnlocks: current.extensionUnlocks ?? [] } : null;
      });
    },

    /** 'none' with no current session, 'mismatch' for another session, else 'added', 'known' or 'full'. */
    async addExtensionUnlock(id, sessionId, unlock) {
      return storage.mutate((data) => {
        const current = own(data.students, id)?.current;
        if (!current) return 'none';
        if (current.id !== sessionId) return 'mismatch';
        const list = current.extensionUnlocks ?? [];
        if (list.some((earlier) => earlier.id === unlock.id)) return 'known';
        if (list.length >= MAX_EXTENSION_UNLOCKS) return 'full';
        current.extensionUnlocks = [...list, unlock];
        return 'added';
      });
    },

    /** Focused minutes per student on an assignment, for students with a submitted session there. */
    async assignmentTotals(assignmentId) {
      return storage.read((data) => {
        const totals = [];
        for (const who of Object.values(data.students)) {
          const posts = who.posts.filter((post) => post.summary.assignmentId === assignmentId);
          if (!posts.some((post) => post.summary.endReason === 'submitted')) continue;
          const timed = posts.filter((post) => typeof post.summary.focusedMinutes === 'number');
          if (timed.length) totals.push(timed.reduce((sum, post) => sum + post.summary.focusedMinutes, 0));
        }
        return totals;
      });
    },

    async difficulty(assignmentId) {
      return storage.read((data) => {
        return own(data.difficulty, assignmentId);
      });
    },

    async setDifficulty(assignmentId, estimate) {
      return storage.mutate((data) => {
        put(data.difficulty, assignmentId, estimate);
        const keys = Object.keys(data.difficulty);
        for (const key of keys.slice(0, Math.max(0, keys.length - MAX_RATINGS))) delete data.difficulty[key];
      });
    },

    async leaderboard({ group, date, round, student: me }) {
      const scope = { group, date, round };
      if (!dailyBoard) return storage.read((data) => leaderboard(data, { ...scope, student: me }));
      const board = await storage.read((data) => dailyBoard(
        { ...scope, formulasPending: FORMULAS_PENDING }, `${data.boardEpoch ?? 'legacy'}:${data.lastStamp ?? 0}`,
        () => leaderboard(data, { ...scope, includeStudent: true }),
      ));
      return {
        ...board,
        rows: board.rows.map(({ student, ...row }) => ({ ...row, ...(student === me ? { isMe: true } : {}) })),
      };
    },

    async putSuggestion(id, value) {
      return storage.mutate((data) => {
        const who = student(data, id);
        who.suggestions ??= {};
        put(who.suggestions, value.round, value);
        nextStamp(data);
        keepNewest(who.suggestions);
      });
    },

    async report(id, round) {
      return storage.read((data) => {
        return own(own(data.students, id)?.reports ?? {}, round);
      });
    },

    async setReport(id, round, value) {
      return storage.mutate((data) => {
        const who = student(data, id);
        who.reports ??= {};
        const existing = own(who.reports, round);
        if (existing) return existing;
        put(who.reports, round, value);
        keepNewest(who.reports);
        return value;
      });
    },

    /** Keeps the student's response for the cycle, replacing an earlier one. 'full' when the cycle has 500 others. */
    async putSurvey(id, { cycle, displayName, answers }) {
      return storage.mutate((data) => {
        let responses = own(data.surveys, cycle);
        if (!responses) {
          responses = {};
          put(data.surveys, cycle, responses);
        }
        if (own(responses, id) === undefined && Object.keys(responses).length >= MAX_SURVEYS_PER_CYCLE) return 'full';
        put(responses, id, { displayName, answers, postedAt: nextStamp(data) });
        return 'saved';
      });
    },
  };
}

/**
 * Returns `focus(route, { method, query, body, student })` giving `{ status, body }` for the
 * gateway to send. Bad input answers 400. A store that can't be read or written throws, and the
 * gateway answers 500.
 */
export function createFocus({ store, ai, allowStudent = keyedLimiter({ max: 300, windowMs: 10 * 60_000 }), clock = Date.now }) {
  // One model call per assignment while it's being rated.
  const rating = new Map();
  const reports = new Map();

  async function handle(route, { method, query = '', body, student }) {
    if (!FOCUS_ROUTES.get(route).includes(method)) return NOT_ALLOWED;
    if (typeof student !== 'string' || !STUDENT.test(student)) {
      throw new BadRequest('Send a student ID in the X-Talon-Student header.');
    }
    // The model routes have their own limits, in focus-ai.mjs.
    if (route !== '/v1/difficulty' && route !== '/v1/plan/event' && !allowStudent(student)) {
      return { status: 429, body: { error: TOO_MANY } };
    }

    if (route === '/v1/focus/profile') {
      const input = object(body);
      if (Object.keys(input).some((key) => key !== 'displayName') || typeof input.displayName !== 'string') {
        throw new BadRequest("The request wasn't in the expected form.");
      }
      const name = clean(input.displayName, L.name);
      if (!name) throw new BadRequest('Send a display name.');
      await store.putProfile(student, name);
      return NO_CONTENT;
    }

    if (route === '/v1/focus/sessions') {
      const { summary, displayName, group } = object(body);
      const posted = parseSummary(summary);
      const name = clean(displayName, L.name);
      if (!name) throw new BadRequest('Send a display name.');
      await store.putSummary(student, { summary: posted, group: groupOf(group), displayName: name }, clock());
      return NO_CONTENT;
    }

    if (route === '/v1/survey') {
      const survey = parseSurvey(object(body));
      if ((await store.putSurvey(student, survey)) === 'full') throw new BadRequest('This survey is full.');
      return NO_CONTENT;
    }

    if (route === '/v1/focus/current' && method === 'PUT') {
      const input = object(body);
      if (!Object.hasOwn(input, 'session')) {
        throw new BadRequest('Send { "session": ... } with the running session, or { "session": null }.');
      }
      await store.setCurrent(student, input.session === null ? null : parseSession(input.session));
      return NO_CONTENT;
    }

    if (route === '/v1/focus/current/unlocks') {
      const input = object(body);
      const { minutes, startedAt } = input;
      if (typeof input.sessionId !== 'string' || !input.sessionId.trim() || typeof input.id !== 'string' || !input.id.trim()) {
        throw new BadRequest('Send the sessionId and an id for the unlock.');
      }
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_EXTENSION_UNLOCK_MINUTES || !isTime(startedAt)) {
        throw new BadRequest('Send whole minutes from 1 to 60 and a startedAt time.');
      }
      const result = await store.addExtensionUnlock(student, input.sessionId.trim(), {
        id: clean(input.id, L.id),
        minutes,
        startedAt,
      });
      if (result === 'none') return { status: 404, body: { error: 'No session is running.' } };
      if (result === 'mismatch') return { status: 409, body: { error: 'That is not the running session.' } };
      if (result === 'full') throw new BadRequest('This session has too many unlocks.');
      return NO_CONTENT;
    }

    if (route === '/v1/focus/current') return { status: 200, body: { session: await store.current(student) } };

    if (route === '/v1/leaderboard') {
      const params = new URLSearchParams(query);
      const round = params.get('round');
      const date = params.get('date') ?? round;
      if (!isDate(date)) throw new BadRequest('Send a date as YYYY-MM-DD.');
      if (round !== null) {
        const rawTz = params.get('tz');
        if (!isDate(round) || rawTz === null || !/^-?\d+$/.test(rawTz) || Number(rawTz) < -840 || Number(rawTz) > 840) throw new BadRequest('Send a round and current timezone offset in minutes.');
        const board = await store.leaderboard({ group: groupOf(params.get('group')), date, round, student });
        return { status: 200, body: { ...board, round, final: roundFinal(round, clock(), Number(rawTz)) } };
      }
      return { status: 200, body: await store.leaderboard({ group: groupOf(params.get('group')), date, student }) };
    }

    if (route === '/v1/suggestion') {
      const value = object(body);
      if (Object.keys(value).length !== 3 || !isDate(value.round) || !KINDS.includes(value.kind) || typeof value.tried !== 'boolean') throw new BadRequest('Invalid suggestion.');
      await store.putSuggestion(student, value);
      return NO_CONTENT;
    }

    if (route === '/v1/report') {
      const input = object(body);
      if (Object.keys(input).length !== 2 || !isDate(input.round)) throw new BadRequest('Invalid report.');
      const facts = parseFacts(input.facts);
      const cached = await store.report(student, input.round);
      if (cached) return { status: 200, body: cached };
      const key = JSON.stringify([student, input.round]);
      let pending = reports.get(key);
      if (!pending) {
        pending = Promise.resolve().then(() => ai?.report?.(facts, { student })).catch(() => undefined).then(async (result) => {
          const answer = result?.body ?? { win: null, experiment: null, tonight: null, source: 'code' };
          return store.setReport(student, input.round, answer);
        }).finally(() => reports.delete(key));
        reports.set(key, pending);
      }
      return { status: 200, body: await pending };
    }

    if (route === '/v1/difficulty') {
      const assignment = parseAssignment(object(body));
      // Only the answer is calibrated; the stored rating stays as the model gave it.
      const calibrated = async (result) =>
        result.status === 200 && !result.body.fallback
          ? { ...result, body: calibrate(result.body, await store.assignmentTotals(assignment.id)) }
          : result;
      const cached = await store.difficulty(assignment.id);
      if (cached?.version === RATING_VERSION) return calibrated({ status: 200, body: cached });
      // Two students asking about the same assignment share one call. A fallback isn't kept, so
      // the next request asks the model again.
      let pending = rating.get(assignment.id);
      if (!pending) {
        pending = ai
          .difficulty(assignment, { student })
          .then(async (result) => {
            if (result.status !== 200) return result;
            const versioned = { ...result, body: { ...result.body, version: RATING_VERSION } };
            if (!versioned.body.fallback) await store.setDifficulty(assignment.id, versioned.body);
            return versioned;
          })
          .finally(() => rating.delete(assignment.id));
        rating.set(assignment.id, pending);
      }
      return calibrated(await pending);
    }

    // POST /v1/plan/event
    const { text, date, now } = object(body);
    if (typeof text !== 'string' || !text.trim() || !isDate(date) || !TIME.test(now ?? '')) {
      throw new BadRequest('Send the message, a date as YYYY-MM-DD and the time as HH:MM.');
    }
    return ai.planEvent({ text: cleanMultiline(text, L.text), date, now }, { student });
  }

  return async (route, request) => {
    try {
      return await handle(route, request);
    } catch (error) {
      if (error instanceof BadRequest) return { status: 400, body: { error: error.message } };
      throw error;
    }
  };
}

