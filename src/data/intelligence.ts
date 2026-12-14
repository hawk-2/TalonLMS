import { minutesBetween } from './logic.ts';
import { blockProblem } from './planner.ts';
import type { Assignment, Proposal, StudyBlock } from './types.ts';

export type Estimates = Record<string, number>;

export type PlanItem = {
  assignmentId: string;
  title: string;
  note: string;
  date: string;
  start: string;
  end: string;
  status: 'planned' | 'new' | 'conflict';
  problem?: string;
};

export type ReplyKind = 'study' | 'restricted' | 'unavailable' | 'unknown';

/** Used when nothing says how long a piece of work takes. */
export const DEFAULT_ESTIMATE = 45;

export function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(':').map(Number);
  // A block never runs past midnight.
  const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function totalMinutes(proposals: Proposal[], estimates: Estimates) {
  return proposals.reduce((sum, p) => sum + (estimates[p.assignmentId] ?? DEFAULT_ESTIMATE), 0);
}

/**
 * Each proposal is either already planned, free to add, or clashing. Proposals are
 * checked against saved blocks and against the free proposals before them.
 */
export function planItems(
  proposals: Proposal[],
  blocks: StudyBlock[],
  estimates: Estimates,
  assignments: Assignment[],
): PlanItem[] {
  const taken = [...blocks];
  return proposals.map((p) => {
    const base = {
      assignmentId: p.assignmentId,
      title: assignments.find((a) => a.id === p.assignmentId)?.title ?? p.assignmentId,
      note: p.note,
    };
    const saved = blocks.find((b) => b.assignmentId === p.assignmentId);
    if (saved) {
      return { ...base, date: saved.date, start: saved.start, end: saved.end, status: 'planned' };
    }
    const draft = {
      date: p.date,
      start: p.start,
      end: addMinutes(p.start, estimates[p.assignmentId] ?? DEFAULT_ESTIMATE),
    };
    const problem = blockProblem(draft, taken, assignments);
    if (problem) return { ...base, ...draft, status: 'conflict', problem };
    taken.push({ id: `proposal-${p.assignmentId}`, assignmentId: p.assignmentId, ...draft });
    return { ...base, ...draft, status: 'new' };
  });
}

/** The smallest gap, in minutes, between two usable blocks on one day; null if none share a day. */
export function shortestBreak(items: PlanItem[]) {
  const usable = items
    .filter((i) => i.status !== 'conflict')
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
  const gaps = usable.slice(1).flatMap((item, i) =>
    item.date === usable[i].date ? [minutesBetween(usable[i].end, item.start)] : [],
  );
  return gaps.length ? Math.min(...gaps) : null;
}

/** Matches typed text to one of the design's sample replies. No model is involved. */
export function replyFor(question: string): ReplyKind {
  const q = question.toLowerCase();
  if (q.includes('answer key')) return 'restricted';
  if (q.includes('rubric')) return 'unavailable';
  if (q.includes('uncertainty')) return 'study';
  return 'unknown';
}
