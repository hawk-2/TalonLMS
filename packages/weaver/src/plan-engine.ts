// Deterministic day planner.

import type { CalendarSpan } from './calendar-spans.ts';
import { addMinutes, minutesBetween } from './time.ts';
import type { StudyBlock } from './types.ts';
import type {
  DayPlan,
  PlanEvent,
  PlannedBlock,
  PlannerState,
  PlanSettings,
  PlanTask,
  ProtectedBlock,
} from './types.ts';

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  workStart: '15:00',
  bedtime: '00:00',
  dailyCapMinutes: 180,
  minBlockMinutes: 25,
  maxBlockMinutes: 50,
  shortBreakMinutes: 5,
};

export const initialPlannerState: PlannerState = {
  protectedBlocks: [],
  settings: DEFAULT_PLAN_SETTINGS,
  skipped: [],
};

export type PlanInput = {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local time to plan from, HH:MM. */
  now: string;
  /** The date the evening started, when planning after midnight. */
  eveningDate?: string;
  tasks: PlanTask[];
  /** Blocks placed by hand. The planner works around them. */
  pinned: StudyBlock[];
  state: PlannerState;
  /** Focused minutes already worked today, counted against the cap. */
  workedMinutesToday: number;
  /** Optional quality weights by clock hour. */
  hourQuality?: Record<number, number>;
  /** Calendar events that must remain free of work. */
  calendar?: CalendarSpan[];
};

const LAST_MINUTE = 23 * 60 + 59;

type Span = { start: number; end: number };

export function pinnedPart(title: string | undefined) {
  const match = title?.match(/, part (\d+) of (\d+)$/);
  return match ? { index: Number(match[1]), count: Number(match[2]) } : undefined;
}

function subtractPinned(tasks: PlanTask[], pins: StudyBlock[]) {
  const remaining = tasks.map((task) => ({ ...task }));
  const byAssignment = new Map<string, PlanTask[]>();
  for (const task of remaining) {
    const group = byAssignment.get(task.assignmentId) ?? [];
    group.push(task);
    byAssignment.set(task.assignmentId, group);
  }
  for (const group of byAssignment.values()) {
    group.sort((a, b) => (a.part?.index ?? 0) - (b.part?.index ?? 0));
  }

  // Match labeled parts before applying the remaining credit across the assignment.
  const credit = new Map<string, number>();
  for (const pin of pins) {
    const id = pin.assignmentId;
    if (!id) continue;
    const minutes = pinMinutes(pin);
    const part = pinnedPart(pin.title);
    const match = part && byAssignment.get(id)?.find((task) =>
      task.part?.index === part.index && task.part.count === part.count);
    const used = match ? Math.min(minutes, Math.max(0, match.remainingMinutes)) : 0;
    if (match) match.remainingMinutes -= used;
    credit.set(id, (credit.get(id) ?? 0) + minutes - used);
  }
  for (const [id, minutes] of credit) {
    let left = minutes;
    for (const task of byAssignment.get(id) ?? []) {
      const used = Math.min(left, Math.max(0, task.remainingMinutes));
      task.remainingMinutes -= used;
      left -= used;
    }
  }
  return remaining;
}

function toMinutes(time: string) {
  return minutesBetween('00:00', time);
}

function pinMinutes(pin: StudyBlock) {
  const start = toMinutes(pin.start);
  const end = toMinutes(pin.end);
  const boundary = start < 8 * 60 ? 8 * 60 : 1440;
  if (end < start && boundary === 1440) return 1440 - start + end;
  return Math.max(0, Math.min(end, boundary) - start);
}

function toTime(minutes: number) {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function dayNumber(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function addDays(date: string, days: number) {
  return new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);
}

function offset(date: string, evening: string, time: string) {
  return (dayNumber(date) - dayNumber(evening)) * 1440 + toMinutes(time);
}

/** Minutes from `now` on `date` until the due moment; a due with no time means 23:59. */
function minutesUntilDue(task: PlanTask, date: string, now: number) {
  if (!task.due) return Infinity;
  const dueMinute = task.due.time ? toMinutes(task.due.time) : LAST_MINUTE;
  return (dayNumber(task.due.date) - dayNumber(date)) * 1440 + dueMinute - now;
}

function compareDue(a: PlanTask, b: PlanTask) {
  if (!a.due || !b.due) return a.due ? -1 : b.due ? 1 : 0;
  if (a.due.date !== b.due.date) return a.due.date < b.due.date ? -1 : 1;
  const at = a.due.time ?? '23:59';
  const bt = b.due.time ?? '23:59';
  return at === bt ? 0 : at < bt ? -1 : 1;
}

/** Free gaps inside [start, end] once the busy spans are taken out. */
function freeGaps(start: number, end: number, busy: Span[]) {
  const gaps: Span[] = [];
  let cursor = start;
  for (const span of [...busy].sort((a, b) => a.start - b.start)) {
    if (span.end <= cursor) continue;
    if (span.start >= end) break;
    if (span.start > cursor) gaps.push({ start: cursor, end: span.start });
    cursor = Math.max(cursor, span.end);
  }
  if (cursor < end) gaps.push({ start: cursor, end });
  return gaps;
}

/** How long the next block should be, given what's left and how much room the gap has. */
function blockLength(left: number, room: number, min: number, max: number) {
  const pieces = Math.ceil(left / max);
  let length = Math.min(Math.ceil(left / pieces), room);
  const rest = left - length;
  if (rest > 0 && rest < min) {
    if (left <= Math.min(max, room)) length = left;
    else if (left - min >= min && left - min <= room && left - min <= max) length = left - min;
  }
  return length;
}

type Job = { task: PlanTask; total: number };

type Placement = {
  work: PlannedBlock[];
  /** Breaks held back after each block. */
  breaks: Span[];
  /** Minutes placed for each job. */
  placed: Map<Job, number>;
};

type PlaceOptions = {
  date: string;
  min: number;
  max: number;
  gap: number;
  limitOf: (task: PlanTask) => number;
  /** Minutes to try to place for a job. */
  amount: (job: Job) => number;
  /** Called with the minutes a job actually got. */
  spend?: (minutes: number) => void;
  /** Average focus quality over [start, end) in minutes. Absent: take the earliest room. */
  quality?: (start: number, end: number) => number;
};

const SEARCH_STEP = 30;
const EPSILON = 1e-9;

/** Puts each job's minutes into the free gaps, in the order given. The gaps are changed in place. */
function place(jobs: Job[], gaps: Span[], options: PlaceOptions): Placement {
  const { date, min, max, gap, limitOf, quality } = options;
  const work: PlannedBlock[] = [];
  const breaks: Span[] = [];
  const placed = new Map<Job, number>();
  // Parts of one assignment run in order: a part never starts before the one ahead of it ends.
  const floors = new Map<string, number>();

  for (const job of jobs) {
    const { task } = job;
    const limit = limitOf(task);
    let left = options.amount(job);
    let done = 0;

    while (left > 0) {
      const floor = floors.get(task.assignmentId) ?? 0;
      const need = left < min ? left : min;
      let slot: Span | undefined;
      let start = 0;
      let length = 0;

      if (!quality) {
        slot = gaps.find((g) => Math.min(g.end, limit) - Math.max(g.start, floor) >= need);
        if (slot) {
          start = Math.max(slot.start, floor);
          length = blockLength(left, Math.min(slot.end, limit) - start, min, max);
        }
      } else {
        let best = -Infinity;
        for (const g of gaps) {
          const lo = Math.max(g.start, floor);
          const hi = Math.min(g.end, limit);
          if (hi - lo < need) continue;
          const starts = [lo];
          for (let t = (Math.floor(lo / SEARCH_STEP) + 1) * SEARCH_STEP; t + need <= hi; t += SEARCH_STEP) starts.push(t);
          for (const s of starts) {
            const len = blockLength(left, hi - s, min, max);
            const score = quality(s, s + len);
            if (score > best + EPSILON) {
              best = score;
              slot = g;
              start = s;
              length = len;
            }
          }
        }
      }
      if (!slot) break;

      const end = start + length;
      const blockDate = addDays(date, Math.floor(start / 1440));
      work.push({
        id: `${task.assignmentId}-${blockDate}-${toTime(start)}`,
        assignmentId: task.assignmentId,
        ...(task.part ? { part: task.part } : {}),
        title: task.title,
        date: blockDate,
        start: toTime(start),
        end: toTime(end),
        kind: 'work',
      });
      // The break after a block is held back so the next block can't take it.
      const held = Math.min(end + gap, slot.end);
      if (held - end === gap && gap > 0) breaks.push({ start: end, end: held });
      const pieces: Span[] = [];
      if (start > slot.start) pieces.push({ start: slot.start, end: start });
      if (held < slot.end) pieces.push({ start: held, end: slot.end });
      gaps.splice(gaps.indexOf(slot), 1, ...pieces);
      if (end < 1440 && end + gap > 1440) {
        for (const g of gaps) {
          if (g.start === 1440) g.start = Math.min(g.end, end + gap);
        }
      }
      floors.set(task.assignmentId, end);
      left -= length;
      done += length;
      options.spend?.(length);
    }
    placed.set(job, done);
  }
  return { work, breaks, placed };
}

/** Average of the hourly figures over [start, end) minutes, weighted by the minutes in each hour. */
function qualityOver(byHour: Record<number, number>, fallback: number, start: number, end: number) {
  let total = 0;
  for (let t = start; t < end; ) {
    const hour = Math.floor(t / 60);
    const upTo = Math.min(end, (hour + 1) * 60);
    total += (byHour[hour % 24] ?? fallback) * (upTo - t);
    t = upTo;
  }
  return end > start ? total / (end - start) : 0;
}

/** What a session has done for one part: minutes logged, and whether it was marked done. */
export type PartProgress = { logged: number; done: boolean };

/**
 * Split a task into equal parts, subtracting logged minutes and marking completed parts as zero.
 */
export function splitTask(
  base: Omit<PlanTask, 'remainingMinutes' | 'part'>,
  totalMinutes: number,
  count: number,
  progress: (index: number) => PartProgress,
): PlanTask[] {
  const each = totalMinutes / count;
  const parts: PlanTask[] = [];
  for (let index = 1; index <= count; index += 1) {
    const { logged, done } = progress(index);
    parts.push({
      ...base,
      remainingMinutes: done ? 0 : Math.max(0, Math.round(each - logged)),
      part: { index, count },
    });
  }
  return parts;
}

export function planDay(input: PlanInput): DayPlan {
  const { state } = input;
  const date = input.eveningDate ?? input.date;
  const { minBlockMinutes: min, maxBlockMinutes: max, shortBreakMinutes: gap } = state.settings;
  const now = offset(input.date, date, input.now);
  // Bedtimes from 00:00 through 08:00 mean the next morning; later times mean this evening.
  const endTime = toMinutes(state.settings.bedtime);
  const bedtime = endTime <= 8 * 60 ? 1440 + endTime : endTime;
  const from = Math.max(now, toMinutes(state.settings.workStart ?? DEFAULT_PLAN_SETTINGS.workStart));
  const longest = Math.max(max, 1);
  const nextDate = addDays(date, 1);
  const pins = input.pinned.filter((block) => block.date === date
    ? toMinutes(block.start) >= 8 * 60
    : block.date === nextDate && toMinutes(block.start) < 8 * 60);
  const inWindow = (day: string) => day === date || (bedtime > 1440 && day === nextDate);
  const spanOf = (b: { date: string; start: string; end: string }) => {
    const start = offset(b.date, date, b.start);
    let end = offset(b.date, date, b.end);
    if (end < start) end += 1440;
    return { start, end };
  };
  const protectedToday = state.protectedBlocks.filter((b) => inWindow(b.date));
  const events = (input.calendar ?? []).map((e) => ({ ...e, date: e.date ?? input.date })).filter((e) => inWindow(e.date));
  const dayStart = from;
  const busy: Span[] = [
    ...pins.map((pin) => {
      const start = offset(pin.date, date, pin.start);
      return { start, end: start + pinMinutes(pin) };
    }),
    ...protectedToday.map(spanOf),
    ...events.map(spanOf),
    { start: LAST_MINUTE, end: 1440 },
  ].filter((s) => s.end > s.start);
  const freshGaps = () => freeGaps(dayStart, bedtime, busy);

  const skipped = new Set(state.skipped);
  const remaining = subtractPinned(input.tasks, pins).filter((t) => t.remainingMinutes > 0);
  const open = remaining.filter((t) => !skipped.has(t.assignmentId));
  // Parts of one assignment sort together, by part number, on the assignment's total slack.
  const owed = new Map<string, number>();
  for (const t of open) owed.set(t.assignmentId, (owed.get(t.assignmentId) ?? 0) + t.remainingMinutes);
  const jobs: Job[] = open
    .map((t) => ({ task: t, total: Math.ceil(t.remainingMinutes), slack: minutesUntilDue(t, date, now) - (owed.get(t.assignmentId) ?? 0) }))
    .sort(
      (a, b) =>
        compareDue(a.task, b.task) ||
        a.slack - b.slack ||
        (a.task.assignmentId === b.task.assignmentId ? 0 : a.task.assignmentId < b.task.assignmentId ? -1 : 1) ||
        (a.task.part?.index ?? 0) - (b.task.part?.index ?? 0),
    )
    .map(({ task, total }) => ({ task, total }));

  // Work for a task due today has to end by its due time.
  const limitOf = (task: PlanTask) => {
    const due = task.due;
    if (!due || due.date < date) return bedtime;
    return Math.min(bedtime, offset(due.date, date, due.time ?? '23:59'));
  };

  // The first pass fills the day in due order and fixes how much of each task fits under the cap.
  let budget = Math.max(0, Math.floor(state.settings.dailyCapMinutes - input.workedMinutesToday));
  let result = place(jobs, freshGaps(), {
    date,
    min,
    max: longest,
    gap,
    limitOf,
    amount: (job) => Math.min(job.total, budget),
    spend: (minutes) => {
      budget -= minutes;
    },
  });

  // With known hour weights, the same minutes are placed again, in task order, into
  // the best hours. The result is kept only if every task still gets what it got before.
  const byHour = input.hourQuality ?? {};
  const known = Object.values(byHour).filter(Number.isFinite);
  if (known.length > 1 && Math.max(...known) - Math.min(...known) > EPSILON) {
    const fallback = known.reduce((a, b) => a + b, 0) / known.length;
    const baseline = result.placed;
    const prioritized = jobs;
    const tuned = place(prioritized, freshGaps(), {
      date,
      min,
      max: longest,
      gap,
      limitOf,
      amount: (job) => baseline.get(job) ?? 0,
      quality: (start, end) => qualityOver(byHour, fallback, start, end),
    });
    // Reordering only: the tuned day must start no later and end no later than the first plan, so the
    // plan does not leave extra idle time before or after the original stretch.
    const span = (blocks: PlannedBlock[]) =>
      blocks.length ? [Math.min(...blocks.map((b) => offset(b.date, date, b.start))), Math.max(...blocks.map((b) => offset(b.date, date, b.end)))] : [0, 0];
    const [baseStart, baseEnd] = span(result.work);
    const [tunedStart, tunedEnd] = span(tuned.work);
    const packed = tunedStart <= baseStart && tunedEnd <= baseEnd;
    if (packed && jobs.every((job) => tuned.placed.get(job) === baseline.get(job))) result = tuned;
  }

  const atRisk: string[] = [];
  for (const job of jobs) {
    const due = job.task.due;
    const dueInWindow = due && offset(due.date, date, due.time ?? '23:59') <= bedtime;
    const late = Boolean(due && (due.date < date || (dueInWindow && (result.placed.get(job) ?? 0) < job.total)));
    if (late && !atRisk.includes(job.task.assignmentId)) atRisk.push(job.task.assignmentId);
  }

  const { work, breaks } = result;
  // A break only shows when another block follows it straight away.
  const starts = new Set(work.map((b) => offset(b.date, date, b.start)));
  const breakBlocks: PlannedBlock[] = breaks
    .filter((b) => starts.has(b.end) && Math.floor(b.start / 1440) === Math.floor(b.end / 1440))
    .map((b) => ({
      id: `break-${addDays(date, Math.floor(b.start / 1440))}-${toTime(b.start)}`,
      title: 'Break',
      date: addDays(date, Math.floor(b.start / 1440)),
      start: toTime(b.start),
      end: toTime(b.end),
      kind: 'break',
    }));

  const protectedBlocks: PlannedBlock[] = protectedToday
    .filter((b) => spanOf(b).end > now && spanOf(b).end > spanOf(b).start)
    .map((b) => ({ id: b.id, title: b.label, date: b.date, start: b.start, end: b.end, kind: 'protected' }));

  const eventBlocks: PlannedBlock[] = events
    .filter((e) => spanOf(e).end > now && spanOf(e).end > spanOf(e).start)
    .map((e) => ({ id: `cal-${e.id}-${e.date}`, title: e.title, date: e.date, start: e.start, end: e.end, kind: 'event' }));

  // Inputs can contain overlapping fixed blocks. Show only their uncovered portions,
  // while all of them remain busy for placement.
  const occupied: Span[] = pins.map((pin) => {
    const start = offset(pin.date, date, pin.start);
    return { start, end: start + pinMinutes(pin) };
  });
  const visibleFixed: PlannedBlock[] = [];
  for (const block of [...protectedBlocks, ...eventBlocks]) {
    const span = spanOf(block);
    let index = 0;
    for (const part of freeGaps(span.start, span.end, occupied)) {
      // Split at midnight because each displayed block carries one date.
      let cursor = part.start;
      while (cursor < part.end) {
        const boundary = (Math.floor(cursor / 1440) + 1) * 1440;
        const stop = Math.min(part.end, boundary);
        const displayEnd = stop === boundary ? stop - 1 : stop;
        if (displayEnd > cursor) visibleFixed.push({ ...block,
          id: index ? `${block.id}-${index}` : block.id,
          date: addDays(date, Math.floor(cursor / 1440)), start: toTime(cursor), end: toTime(displayEnd) });
        index++;
        cursor = stop;
      }
    }
    occupied.push(span);
  }
  const blocks = [...work, ...breakBlocks, ...visibleFixed].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id),
  );

  const current = blocks.find((b) => offset(b.date, date, b.start) <= now && now < offset(b.date, date, b.end));
  const after = current ? offset(current.date, date, current.end) : now;
  const next = blocks.find((b) => b.kind === 'work' && offset(b.date, date, b.start) >= after);

  const unplaced: import('./types.ts').UnplacedTask[] = jobs.map((job) => ({
    assignmentId: job.task.assignmentId,
    title: job.task.title,
    ...(job.task.part ? { part: job.task.part } : {}),
    ...(job.task.due ? { due: job.task.due } : {}),
    minutes: job.total - (result.placed.get(job) ?? 0),
    reason: 'not-fit' as const,
  })).filter((item) => item.minutes > 0);
  unplaced.push(...remaining.filter((task) => skipped.has(task.assignmentId)).map((task) => ({
    assignmentId: task.assignmentId, title: task.title,
    ...(task.part ? { part: task.part } : {}), ...(task.due ? { due: task.due } : {}),
    minutes: Math.ceil(task.remainingMinutes), reason: 'skipped' as const,
  })));
  return { blocks, atRisk, unplaced, now: current, next };
}

export function applyPlanEvent(state: PlannerState, event: PlanEvent, at: { date: string; now: string }): PlannerState {
  const next: PlannerState = {
    protectedBlocks: [...state.protectedBlocks],
    settings: { ...state.settings },
    skipped: [...state.skipped],
  };
  const addBlock = (block: ProtectedBlock) => {
    next.protectedBlocks = [...next.protectedBlocks.filter((b) => b.id !== block.id), block];
  };

  switch (event.type) {
    case 'break': {
      if (!(event.minutes > 0)) break;
      const end = toMinutes(at.now) + Math.round(event.minutes);
      const label = event.label?.trim() || 'Break';
      addBlock({ id: `break-${at.date}-${at.now}`, date: at.date, start: at.now, end: addMinutes(at.now, Math.round(event.minutes)), label });
      if (end > 1440) {
        const date = addDays(at.date, 1);
        addBlock({ id: `break-${date}-00:00`, date, start: '00:00', end: toTime(Math.min(end, 1440 + LAST_MINUTE)), label });
      }
      break;
    }
    case 'protect': {
      const date = event.date ?? at.date;
      addBlock({ id: `protect-${date}-${event.start}-${event.end}`, date, start: event.start, end: event.end, label: event.label });
      break;
    }
    case 'skip':
      if (!next.skipped.includes(event.assignmentId)) next.skipped.push(event.assignmentId);
      break;
    case 'cap':
      if (Number.isFinite(event.minutes)) next.settings.dailyCapMinutes = Math.max(0, Math.min(720, Math.round(event.minutes)));
      break;
  }
  return next;
}
