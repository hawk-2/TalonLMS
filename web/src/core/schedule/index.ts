/** Equation numbers in comments match docs/scoring.md. */

export type WorkWindow = "afternoon" | "evening" | "night";
export const WORK_WINDOWS: readonly WorkWindow[] = ["afternoon", "evening", "night"];

const MINUTE = 60_000;
const HOUR = 3_600_000;
/** Local start of each window, in minutes after midnight. Night runs until 01:00 the next day. */
const AFTERNOON_START = 15 * 60;
const EVENING_START = 18 * 60;
const NIGHT_START = 21 * 60;
const NIGHT_END = 60;
/** Wall-clock times where the window changes, in order through the day. */
const BOUNDARIES = [NIGHT_END, AFTERNOON_START, EVENING_START, NIGHT_START];

/** Imaginary on-pace sessions that keep a window with little data near 1.0 (12). */
export const MU_PRIOR_SESSIONS = 3;
/** One session's T̂ / T_leaderboard is held to this range so a single fast block can't swamp a window. */
export const SESSION_RATIO_RANGE = Object.freeze({ low: 0.5, high: 2 });
/** Urgency (13) is this many over the hours until due, with the hours held to at least 1. */
export const URGENCY_SCALE = 24;
/** The efficiency used for time outside every window, where Talon has no data. */
export const NO_WINDOW_MU = 1;
/** Beyond this many tasks the placement search is skipped for hardest-first. */
export const EXHAUSTIVE_LIMIT = 8;
/** Safety limit on search steps so an odd input can't freeze the page. */
export const SEARCH_BUDGET = 500_000;

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
type Time = string | number | Date;
const at = (value: Time): number => {
  const result = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(result)) throw new RangeError("Invalid time");
  return result;
};

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Minutes after local midnight in the given IANA time zone. Throws for an unknown zone. */
function localMinutes(ms: number, timeZone: string): number {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      hour: "numeric",
      minute: "numeric",
    });
    formatters.set(timeZone, format);
  }
  const parts = format.formatToParts(ms);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return (part("hour") % 24) * 60 + part("minute");
}
function windowAtMinutes(m: number): WorkWindow | null {
  if (m >= AFTERNOON_START && m < EVENING_START) return "afternoon";
  if (m >= EVENING_START && m < NIGHT_START) return "evening";
  if (m >= NIGHT_START || m < NIGHT_END) return "night";
  return null;
}
/**
 * The window a block belongs to, by the time it starts in the student's time zone: 3 to 6 PM,
 * 6 to 9 PM, 9 PM to 1 AM, or none. A block that starts at 5:50 PM and runs to 6:40 is afternoon.
 */
export function windowOf(start: Time, timeZone: string): WorkWindow | null {
  return windowAtMinutes(localMinutes(at(start), timeZone));
}

/** The first instant after `ms` where the local window changes. */
function nextBoundary(ms: number, timeZone: string): number {
  const floor = Math.floor(ms / MINUTE) * MINUTE;
  const local = localMinutes(floor, timeZone);
  const target = BOUNDARIES.find((b) => b > local) ?? BOUNDARIES[0]! + 1440;
  let t = floor + (target - local) * MINUTE;
  // A clock change between here and the boundary shifts the wall time; walk back onto it.
  for (let i = 0; i < 3; i++) {
    let diff = (target % 1440) - localMinutes(t, timeZone);
    if (diff > 720) diff -= 1440;
    if (diff < -720) diff += 1440;
    if (diff === 0) break;
    t += diff * MINUTE;
  }
  return Math.max(t, ms + MINUTE);
}
interface Piece {
  start: number;
  end: number;
  window: WorkWindow | null;
}
/** Cuts one free gap wherever the window changes. */
function splitAtWindows(start: number, end: number, timeZone: string): Piece[] {
  const pieces: Piece[] = [];
  for (let cursor = start; cursor < end;) {
    const next = Math.min(end, nextBoundary(cursor, timeZone));
    pieces.push({ start: cursor, end: next, window: windowOf(cursor, timeZone) });
    cursor = next;
  }
  return pieces;
}

export interface Session {
  /** When the finished block started. */
  start: Time;
  /** T̂ for the block's assignment. */
  expectedMinutes: number;
  /** T_leaderboard for the block. */
  leaderboardMinutes: number;
}
/**
 * (11) μ_b = (3 · 1.0 + Σ T̂ / T_leaderboard) / (3 + n_b), with each session's ratio held between
 * 0.5 and 2. Sessions with no usable time are left out. Windows with no sessions are 1.0.
 */
export function windowEfficiency(
  sessions: readonly Session[],
  timeZone: string,
): Record<WorkWindow, number> {
  const sums: Record<WorkWindow, { total: number; count: number }> = {
    afternoon: { total: 0, count: 0 },
    evening: { total: 0, count: 0 },
    night: { total: 0, count: 0 },
  };
  for (const s of sessions) {
    if (
      !(Number.isFinite(s.expectedMinutes) && s.expectedMinutes > 0) ||
      !(Number.isFinite(s.leaderboardMinutes) && s.leaderboardMinutes > 0)
    )
      continue;
    const window = windowOf(s.start, timeZone);
    if (!window) continue;
    sums[window].total += clamp(
      s.expectedMinutes / s.leaderboardMinutes,
      SESSION_RATIO_RANGE.low,
      SESSION_RATIO_RANGE.high,
    );
    sums[window].count += 1;
  }
  const mu = (w: WorkWindow) =>
    (MU_PRIOR_SESSIONS + sums[w].total) / (MU_PRIOR_SESSIONS + sums[w].count);
  return { afternoon: mu("afternoon"), evening: mu("evening"), night: mu("night") };
}

/** (13) Urgency = 24 / max(1, hours until due). Overdue or due within the hour gives the maximum, 24. */
export function urgency(due: Time, now: Time): number {
  return URGENCY_SCALE / Math.max(1, (at(due) - at(now)) / HOUR);
}
/** (12) FitScore(j, b) = D_j · μ_b + Urgency(t_due). */
export function fitScore(difficulty: number, mu: number, urgencyValue: number): number {
  return difficulty * mu + urgencyValue;
}

export interface PlanTask {
  id: string;
  /** D, from 1 to 10. */
  difficulty: number;
  /** Minutes of work, usually T̂. */
  minutes: number;
  due: Time;
}
export interface Gap {
  start: Time;
  end: Time;
}
export interface PlaceOptions {
  now: Time;
  /** IANA zone of the student, such as America/New_York. */
  timeZone: string;
  /** μ_b per window; a missing window counts as 1.0. */
  mu?: Partial<Record<WorkWindow, number>>;
}
export interface PlacedTask {
  id: string;
  start: string;
  end: string;
  window: WorkWindow | null;
  /** D · μ_b for the window it landed in. */
  value: number;
  /** FitScore: value plus the task's urgency. */
  fit: number;
}
export type UnplacedReason = "no-free-time" | "too-long" | "deadline" | "no-room";
export interface Placement {
  placed: PlacedTask[];
  unplaced: { id: string; reason: UnplacedReason }[];
  /** Σ D · μ_b over the placed tasks, the quantity the search maximizes. */
  total: number;
  method: "exhaustive" | "hardest-first";
}

interface Prepared {
  id: string;
  d: number;
  minutes: number;
  due: number;
  overdue: boolean;
  urgency: number;
}
/** Tasks are laid end to end from the start of the piece, earliest deadline first. */
function layout(
  piece: Piece,
  tasks: readonly Prepared[],
): { task: Prepared; start: number; end: number }[] | undefined {
  const ordered = [...tasks].sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) || a.due - b.due || b.d - a.d || (a.id < b.id ? -1 : 1),
  );
  const result = [];
  let cursor = piece.start;
  for (const task of ordered) {
    const end = cursor + task.minutes * MINUTE;
    // Deadlines are hard limits. An overdue task has already missed its own, so it keeps only the gap.
    if (end > piece.end + 1e-6 || (!task.overdue && end > task.due + 1e-6)) return undefined;
    result.push({ task, start: cursor, end });
    cursor = end;
  }
  return result;
}
const fits = (piece: Piece, tasks: readonly Prepared[]) => layout(piece, tasks) !== undefined;

/** Tries every assignment of tasks to pieces; stops at the first feasible one when `firstOnly`. */
function search(
  tasks: readonly Prepared[],
  pieces: readonly Piece[],
  muOf: (w: WorkWindow | null) => number,
  firstOnly: boolean,
): number[] | undefined {
  const order = [...tasks].sort((a, b) => b.d - a.d || a.due - b.due || (a.id < b.id ? -1 : 1));
  const maxMu = Math.max(...pieces.map((p) => muOf(p.window)));
  const remaining = order.map((_, i) => order.slice(i).reduce((s, t) => s + t.d * maxMu, 0));
  const holds: Prepared[][] = pieces.map(() => []);
  const choice: number[] = [];
  let best: { value: number; choice: number[] } | undefined;
  let steps = 0;
  const visit = (i: number, value: number): boolean => {
    if (steps++ > SEARCH_BUDGET) return true;
    if (i === order.length) {
      if (!best || value > best.value + 1e-9) best = { value, choice: [...choice] };
      return firstOnly;
    }
    if (best && value + remaining[i]! <= best.value + 1e-9) return false;
    const task = order[i]!;
    for (const [p, piece] of pieces.entries()) {
      holds[p]!.push(task);
      if (fits(piece, holds[p]!)) {
        choice[i] = p;
        if (visit(i + 1, value + task.d * muOf(piece.window))) {
          holds[p]!.pop();
          return true;
        }
      }
      holds[p]!.pop();
    }
    return false;
  };
  visit(0, 0);
  const found = best as { value: number; choice: number[] } | undefined;
  if (!found) return undefined;
  // Report the piece index per task in the caller's order.
  const byId = new Map(order.map((t, i) => [t.id, found.choice[i]!]));
  return tasks.map((t) => byId.get(t.id)!);
}
/** First-fit by deadline. Cheap, and a yes is always right. */
function packs(tasks: readonly Prepared[], pieces: readonly Piece[]): number[] | undefined {
  const holds: Prepared[][] = pieces.map(() => []);
  const where = new Map<string, number>();
  for (const task of [...tasks].sort((a, b) => a.due - b.due || (a.id < b.id ? -1 : 1))) {
    const p = pieces.findIndex((piece, i) => fits(piece, [...holds[i]!, task]));
    if (p < 0) return undefined;
    holds[p]!.push(task);
    where.set(task.id, p);
  }
  return tasks.map((t) => where.get(t.id)!);
}

/**
 * Places tasks into free gaps.
 *
 * Gaps are cut where the window changes, and each task goes whole into one piece. A task has to
 * finish by its due time (overdue work keeps no deadline). When the free time can't hold every
 * task, more urgent tasks are placed first. Among the arrangements that fit, the one with the
 * highest Σ D · μ_b wins: every arrangement is checked for up to 8 tasks, and with more the
 * hardest tasks are placed first, each in the best window it fits. Time outside the three windows
 * counts as μ = 1. Ties go to the earlier time.
 */
export function placeTasks(
  tasks: readonly PlanTask[],
  gaps: readonly Gap[],
  options: PlaceOptions,
): Placement {
  const now = at(options.now);
  const zone = options.timeZone;
  windowOf(now, zone); // reject an unknown time zone before anything else
  const muOf = (w: WorkWindow | null) => (w ? (options.mu?.[w] ?? 1) : NO_WINDOW_MU);
  for (const w of WORK_WINDOWS) {
    const v = options.mu?.[w];
    if (v !== undefined && !(Number.isFinite(v) && v > 0)) throw new RangeError("Invalid mu");
  }
  const seen = new Set<string>();
  const prepared: Prepared[] = tasks.map((t) => {
    if (!t.id || seen.has(t.id)) throw new RangeError("Task ids must be unique");
    seen.add(t.id);
    if (!(
      Number.isFinite(t.difficulty) &&
      t.difficulty > 0 &&
      Number.isFinite(t.minutes) &&
      t.minutes > 0
    ))
      throw new RangeError("Invalid task");
    const due = at(t.due);
    return {
      id: t.id,
      d: t.difficulty,
      minutes: t.minutes,
      due,
      overdue: due <= now,
      urgency: urgency(due, now),
    };
  });

  // Free time from now on, merged where gaps touch or overlap, then cut at window boundaries.
  const spans = gaps
    .map((g) => ({ start: Math.max(now, at(g.start)), end: at(g.end) }))
    .filter((g) => g.end > g.start)
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  const pieces = merged.flatMap((g) => splitAtWindows(g.start, g.end, zone));

  const unplaced: Placement["unplaced"] = [];
  const candidates: Prepared[] = [];
  for (const task of prepared) {
    if (pieces.some((p) => fits(p, [task]))) candidates.push(task);
    else
      unplaced.push({
        id: task.id,
        reason: !pieces.length
          ? "no-free-time"
          : pieces.some((p) => p.end - p.start >= task.minutes * MINUTE)
            ? "deadline"
            : "too-long",
      });
  }

  // When time is short, urgent tasks claim it first.
  const exhaustive = candidates.length <= EXHAUSTIVE_LIMIT;
  const priority = [...candidates].sort(
    (a, b) => b.urgency - a.urgency || a.due - b.due || b.d - a.d || (a.id < b.id ? -1 : 1),
  );
  const feasible = (set: Prepared[]) =>
    packs(set, pieces) !== undefined ||
    (exhaustive && search(set, pieces, muOf, true) !== undefined);
  const selected: Prepared[] = [];
  for (const task of priority) {
    if (feasible([...selected, task])) selected.push(task);
    else unplaced.push({ id: task.id, reason: "no-room" });
  }

  const holds: Prepared[][] = pieces.map(() => []);
  if (exhaustive) {
    const choice = search(selected, pieces, muOf, false);
    if (choice) selected.forEach((t, i) => holds[choice[i]!]!.push(t));
    else for (const t of selected) unplaced.push({ id: t.id, reason: "no-room" });
  } else {
    const hardest = [...selected].sort(
      (a, b) => b.d - a.d || b.urgency - a.urgency || (a.id < b.id ? -1 : 1),
    );
    for (const task of hardest) {
      let target = -1;
      for (const [p, piece] of pieces.entries())
        if (
          fits(piece, [...holds[p]!, task]) &&
          (target < 0 || muOf(piece.window) > muOf(pieces[target]!.window))
        )
          target = p;
      if (target < 0) unplaced.push({ id: task.id, reason: "no-room" });
      else holds[target]!.push(task);
    }
  }

  const placed: PlacedTask[] = [];
  for (const [p, piece] of pieces.entries()) {
    for (const { task, start, end } of layout(piece, holds[p]!) ?? []) {
      const value = task.d * muOf(piece.window);
      placed.push({
        id: task.id,
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        window: piece.window,
        value,
        fit: fitScore(task.d, muOf(piece.window), task.urgency),
      });
    }
  }
  placed.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return {
    placed,
    unplaced,
    total: placed.reduce((s, t) => s + t.value, 0),
    method: exhaustive ? "exhaustive" : "hardest-first",
  };
}
