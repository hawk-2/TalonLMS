import type { SessionPart, PlannedBlock } from '../../data/focus-types.ts';
import { parseDate } from '../../data/logic.ts';
import { pinnedPart } from '../../data/plan-engine.ts';
import type { Assignment, StudyBlock } from '../../data/types.ts';

import {
  belongsToEvening,
  eveningOffset,
  MIDNIGHT,
  MORNING,
  nextDate,
  rangeLabel,
  timeLabel,
  timeMinutes,
  type Span,
} from './timeline-math.ts';

export type PlanItem = Span & {
  key: string;
  id?: string;
  assignmentId?: string;
  part?: SessionPart;
  segment?: SessionPart;
  title: string;
  course: string;
  kind: PlannedBlock['kind'];
  /** When the assignment is due, if that is this evening. */
  due?: string;
};

export type Adjustment = 'earlier' | 'later' | 'shorter' | 'longer';

export const ADJUSTMENTS: { name: Adjustment; label: string }[] = [
  { name: 'earlier', label: 'Earlier' },
  { name: 'later', label: 'Later' },
  { name: 'shorter', label: 'Shorter' },
  { name: 'longer', label: 'Longer' },
];

export function partLabel(part: SessionPart) {
  return `Part ${part.index} of ${part.count}`;
}

export function itemTitle(item: PlanItem) {
  const part = item.part ?? item.segment;
  return part ? `${item.title}, ${partLabel(part).toLowerCase()}` : item.title;
}

export function itemLabel(item: PlanItem) {
  return [itemTitle(item), item.course, rangeLabel(item), item.due].filter(Boolean).join(', ');
}

export function dueDescription(due: NonNullable<Assignment['due']>, afterMidnight: boolean) {
  if (!due.time) return 'Due this day';
  return `Due at ${timeLabel(timeMinutes(due.time))}${afterMidnight ? ' the next morning' : ''}`;
}

export function buildEvening(
  date: string,
  blocks: StudyBlock[],
  planned: PlannedBlock[],
  assignments: Map<string, Assignment>,
  bedtime: string,
  splits: Record<string, number>,
) {
  const items: PlanItem[] = [];
  for (const block of blocks) {
    if (!belongsToEvening(block.date, block.start, date)) continue;
    const assignment = assignments.get(block.assignmentId ?? '');
    const title = block.title ?? assignment?.title ?? 'Study block';
    const label = block.assignmentId ? pinnedPart(block.title) : undefined;
    const part = label && splits[block.assignmentId ?? ''] === label.count ? label : undefined;
    items.push({
      key: block.id,
      id: block.id,
      assignmentId: block.assignmentId,
      part,
      segment: part ? undefined : label,
      title: label ? title.replace(/, part \d+ of \d+$/, '') : title,
      course: assignment?.course ?? '',
      kind: 'work',
      ...itemSpan(block, date),
    });
  }

  const occurrences = new Map<string, number>();
  for (const block of planned) {
    const assignment = assignments.get(block.assignmentId ?? '');
    const group = `${block.assignmentId ?? block.title}:${block.part?.index ?? 0}`;
    const occurrence = occurrences.get(group) ?? 0;
    if (block.kind === 'work') occurrences.set(group, occurrence + 1);
    items.push({
      key: block.kind === 'work' ? `work:${group}:${occurrence}` : `${block.kind}:${block.id}`,
      title: block.title,
      assignmentId: block.assignmentId,
      part: block.part,
      course: assignment?.course ?? '',
      kind: block.kind,
      id: block.kind === 'work' ? undefined : block.id,
      ...itemSpan(block, date),
    });
  }
  const visible = labelSegments(items.filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || a.end - b.end));
  const weekday = parseDate(date).getDay();
  const opens = weekday === 0 || weekday === 6 ? 540 : 900;
  const bed = timeMinutes(bedtime);
  const endOfDay = bed <= MORNING ? MIDNIGHT + bed : bed;
  const start = Math.min(opens, ...visible.map((item) => item.start));
  const window = {
    start,
    end: Math.min(MIDNIGHT + MORNING, Math.max(start, endOfDay, ...visible.map((item) => item.end))),
  };
  const work = visible.filter((item) => item.kind === 'work');
  return {
    items: visible,
    window,
    total: work.reduce((sum, item) => sum + item.end - item.start, 0),
    last: Math.max(0, ...work.map((item) => item.end)),
  };
}

function labelSegments(items: PlanItem[]) {
  const groups = new Map<string, PlanItem[]>();
  for (const item of items) {
    if (!item.assignmentId || item.part || item.kind !== 'work') continue;
    const group = groups.get(item.assignmentId) ?? [];
    group.push(item);
    groups.set(item.assignmentId, group);
  }
  const labels = new Map<string, SessionPart>();
  for (const group of groups.values()) {
    if (group.length < 2 || group.every((item) => item.id)) continue;
    const reserved = new Set(group.flatMap((item) => item.segment ? [item.segment.index] : []));
    const count = Math.max(group.length, ...group.map((item) => item.segment?.count ?? 0));
    let index = 1;
    for (const item of group) {
      if (item.segment) continue;
      while (reserved.has(index)) index += 1;
      labels.set(item.key, { index, count });
      index += 1;
    }
  }
  return items.map((item) => labels.has(item.key) ? { ...item, segment: labels.get(item.key) } : item);
}

function itemSpan(block: { date: string; start: string; end: string }, date: string): Span {
  const start = eveningOffset(block.date, date, block.start);
  const end = eveningOffset(block.date, date, block.end);
  const boundary = start < MIDNIGHT ? MIDNIGHT : MIDNIGHT + MORNING;
  return { start, end: Math.min(end < start ? boundary : end, boundary) };
}

export function busySpans(items: PlanItem[], key?: string): Span[] {
  return items
    .filter((item) => item.key !== key && (item.id || item.kind === 'event' || item.kind === 'protected'))
    .map(({ start, end }) => ({ start, end }));
}

export function deadlinesFor(assignments: Assignment[], date: string) {
  const tomorrow = nextDate(date);
  return assignments.flatMap((assignment) => {
    const { due } = assignment;
    if (assignment.status !== 'open' || !due) return [];
    const early = due.time !== undefined && timeMinutes(due.time) < MORNING;
    const followingMorning = early && due.date === tomorrow;
    if (due.date !== date && !followingMorning) return [];
    return [{
      assignment,
      label: dueDescription(due, followingMorning),
      order: due.time ? eveningOffset(due.date, date, due.time) : MIDNIGHT,
    }];
  }).sort((a, b) => a.order - b.order);
}
