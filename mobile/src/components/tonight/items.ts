// The evening as one list: Talon's plan and the student's own blocks, in true time order.
// Times carry their date, so work after midnight comes last and not first.

import type { DayPlan, SessionPart } from '../../data/focus-types.ts';
import type { Assignment, StudyBlock } from '../../data/types.ts';

export type Item = {
  key: string;
  title: string;
  start: string;
  end: string;
  startsAt: number;
  endsAt: number;
  kind: 'work' | 'break' | 'protected' | 'event';
  assignmentId?: string;
  part?: SessionPart;
  pinned: boolean;
};

function at(date: string, time: string): number {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute).getTime();
}

function span(date: string, start: string, end: string) {
  const startsAt = at(date, start);
  const endsAt = at(date, end);
  return { start, end, startsAt, endsAt: endsAt > startsAt ? endsAt : endsAt + 86_400_000 };
}

/** Everything from `from` until `until` (the end of the round, or of the day when none is open). */
export function eveningItems(
  plan: DayPlan | null,
  own: StudyBlock[],
  assignments: Assignment[],
  from: number,
  until: number,
): Item[] {
  const items: Item[] = [
    ...(plan?.blocks ?? []).map((b) => ({
      key: b.id,
      title: b.title,
      ...span(b.date, b.start, b.end),
      kind: b.kind,
      assignmentId: b.assignmentId,
      part: b.part,
      pinned: false,
    })),
    ...own.map((b) => ({
      key: b.id,
      title: b.title ?? assignments.find((a) => a.id === b.assignmentId)?.title ?? 'Study block',
      ...span(b.date, b.start, b.end),
      kind: 'work' as const,
      assignmentId: b.assignmentId,
      pinned: true,
    })),
  ];
  return items
    .filter((item) => item.endsAt > from && item.startsAt < until)
    .sort((a, b) => a.startsAt - b.startsAt || a.endsAt - b.endsAt);
}

export const titleOf = (item: Item) =>
  item.part ? `${item.title}, part ${item.part.index} of ${item.part.count}` : item.title;
