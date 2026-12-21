import type { State } from "../records/index.ts";
import { FIXED_MINUTES, kindOfAssignment } from "./kinds.ts";

/** Finished work that is the same kind, with how long it took against what Talon would have said. */
export interface SimilarWork {
  assignmentId: string;
  /** Actual minutes divided by Talon's minutes for that assignment. */
  ratio: number;
}

/** The most recent finished assignments of the same kind, across courses. */
export function similarWork(
  assignment: { type: string; title: string },
  state: Pick<State, "estimates" | "finishedWork">,
): SimilarWork[] {
  const kind = kindOfAssignment(assignment);
  const found: (SimilarWork & { doneAt: string })[] = [];
  for (const work of state.finishedWork) {
    if (!work.assignment || work.reportedMinutes === undefined || work.reportedMinutes <= 0)
      continue;
    if (kindOfAssignment(work.assignment) !== kind) continue;
    const expected =
      state.estimates.find((estimate) => estimate.assignmentId === work.assignmentId)
        ?.talonMinutes ?? FIXED_MINUTES[kind];
    if (!(expected > 0)) continue;
    found.push({
      assignmentId: work.assignmentId,
      ratio: work.reportedMinutes / expected,
      doneAt: work.doneAt,
    });
  }
  // Newest first, and no more than ten, so old habits stop counting eventually.
  return found.sort((a, b) => b.doneAt.localeCompare(a.doneAt)).slice(0, 10);
}

/** A ratio this far from 1 says more about the day than about the kind of work. */
const SANE: [number, number] = [0.25, 4];
/** Within 30 percent counts as close. */
const CLOSE: [number, number] = [0.7, 1.3];
/** One or two matches may move the estimate this far. */
const SINGLE_CAP = 0.15;
/** A history-based estimate stays between 0.67 and 1.5 times the default. */
const MEDIAN_RANGE: [number, number] = [0.67, 1.5];

const clamp = (value: number, [low, high]: [number, number]) =>
  Math.min(high, Math.max(low, value));

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** How much similar finished work moves an estimate, and how many were used. */
export function historyFactor(ratios: number[]): { factor: number; used: number } {
  const sane = ratios.filter(
    (ratio) => Number.isFinite(ratio) && ratio >= SANE[0] && ratio <= SANE[1],
  );
  if (sane.length >= 3) return { factor: clamp(median(sane), MEDIAN_RANGE), used: sane.length };
  const close = sane.filter((ratio) => ratio >= CLOSE[0] && ratio <= CLOSE[1]);
  if (close.length === 0) return { factor: 1, used: 0 };
  // One reliable, close match, or two: at most 15 percent either way.
  return { factor: clamp(median(close), [1 - SINGLE_CAP, 1 + SINGLE_CAP]), used: close.length };
}
