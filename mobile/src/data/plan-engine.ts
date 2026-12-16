// Deterministic day planner. The AI never writes the schedule; it only turns
// chat requests into PlanEvents that applyPlanEvent folds into PlannerState.

import { addMinutes } from './intelligence.ts';
import { minutesBetween } from './logic.ts';
import type { StudyBlock } from './types.ts';
import type {
  DayPlan,
  PlanEvent,
  PlannedBlock,
  PlannerState,
  PlanSettings,
  PlanTask,
  ProtectedBlock,
} from './focus-types.ts';

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  bedtime: '22:30',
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
  tasks: PlanTask[];
  /** Blocks the student placed by hand. The planner works around them. */
  pinned: StudyBlock[];
  state: PlannerState;
  /** Focused minutes already worked today, counted against the cap. */
  workedMinutesToday: number;
};

const LAST_MINUTE = 23 * 60 + 59;

type Span = { start: number; end: number };

function toMinutes(time: string) {
  return minutesBetween('00:00', time);
}

function toTime(minutes: number) {
  const m = Math.max(0, Math.min(minutes, LAST_MINUTE));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function dayNumber(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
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
    else if (left - min >= min) length = left - min;
  }
  return length;
}

export function planDay(input: PlanInput): DayPlan {
  const { date, state } = input;
  const { minBlockMinutes: min, maxBlockMinutes: max, shortBreakMinutes: gap } = state.settings;
  const now = toMinutes(input.now);
  const bedtime = Math.min(toMinutes(state.settings.bedtime), LAST_MINUTE);
  const longest = Math.max(max, 1);

  const protectedToday = state.protectedBlocks.filter((b) => b.date === date);
  const busy: Span[] = [
    ...input.pinned.filter((b) => b.date === date).map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) })),
    ...protectedToday.map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) })),
  ].filter((s) => s.end > s.start);
  const gaps = freeGaps(now, bedtime, busy);

  const skipped = new Set(state.skipped);
  const tasks = input.tasks
    .filter((t) => t.remainingMinutes > 0 && !skipped.has(t.assignmentId))
    .map((t) => ({ task: t, left: Math.ceil(t.remainingMinutes), slack: minutesUntilDue(t, date, now) - t.remainingMinutes }))
    .sort((a, b) => compareDue(a.task, b.task) || a.slack - b.slack || (a.task.assignmentId < b.task.assignmentId ? -1 : 1));

  let budget = Math.max(0, Math.floor(state.settings.dailyCapMinutes - input.workedMinutesToday));
  const work: PlannedBlock[] = [];
  const breaks: { start: number; end: number }[] = [];
  const atRisk: string[] = [];

  for (const { task, left: total } of tasks) {
    const due = task.due;
    const dueToday = due?.date === date;
    // Work for a task due today has to end by its due time.
    const limit = dueToday ? Math.min(bedtime, due.time ? toMinutes(due.time) : LAST_MINUTE) : bedtime;
    let left = Math.min(total, budget);
    let placed = 0;

    while (left > 0) {
      const need = left < min ? left : min;
      const slot = gaps.find((g) => Math.min(g.end, limit) - g.start >= need);
      if (!slot) break;
      const room = Math.min(slot.end, limit) - slot.start;
      const length = blockLength(left, room, min, longest);
      const start = slot.start;
      const end = start + length;
      work.push({
        id: `${task.assignmentId}-${date}-${toTime(start)}`,
        assignmentId: task.assignmentId,
        title: task.title,
        date,
        start: toTime(start),
        end: toTime(end),
        kind: 'work',
      });
      // The break after a block is held back so the next block can't take it.
      const held = Math.min(end + gap, slot.end);
      if (held - end === gap && gap > 0) breaks.push({ start: end, end: held });
      slot.start = held;
      if (slot.start >= slot.end) gaps.splice(gaps.indexOf(slot), 1);
      left -= length;
      placed += length;
      budget -= length;
    }

    if (due && (due.date < date || (dueToday && placed < total))) atRisk.push(task.assignmentId);
  }

  // A break only shows when another block follows it straight away.
  const starts = new Set(work.map((b) => toMinutes(b.start)));
  const breakBlocks: PlannedBlock[] = breaks
    .filter((b) => starts.has(b.end))
    .map((b) => ({
      id: `break-${date}-${toTime(b.start)}`,
      title: 'Break',
      date,
      start: toTime(b.start),
      end: toTime(b.end),
      kind: 'break',
    }));

  const protectedBlocks: PlannedBlock[] = protectedToday
    .filter((b) => toMinutes(b.end) > now && toMinutes(b.end) > toMinutes(b.start))
    .map((b) => ({ id: b.id, title: b.label, date, start: b.start, end: b.end, kind: 'protected' }));

  const blocks = [...work, ...breakBlocks, ...protectedBlocks].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id),
  );

  const current = blocks.find((b) => toMinutes(b.start) <= now && now < toMinutes(b.end));
  const after = current ? toMinutes(current.end) : now;
  const next = blocks.find((b) => b.kind === 'work' && toMinutes(b.start) >= after);

  return { blocks, atRisk, now: current, next };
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
      addBlock({
        id: `break-${at.date}-${at.now}`,
        date: at.date,
        start: at.now,
        end: addMinutes(at.now, Math.round(event.minutes)),
        label: event.label?.trim() || 'Break',
      });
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
