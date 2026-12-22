import type { Assignment, Estimate, State } from "../records/index.ts";
import { kindOfAssignment, type KindOfWork } from "./kinds.ts";
import { historyFactor, similarWork } from "./history.ts";
import {
  expectedMinutes,
  fixedEstimate,
  rangeOf,
  readRating,
  round5,
  thinInstructions,
  validMinutes,
  type Rater,
} from "./formula.ts";

export { FIXED_MINUTES, kindLabel, kindOf, kindOfAssignment } from "./kinds.ts";
export type { KindOfWork } from "./kinds.ts";
export { historyFactor, median, similarWork, type SimilarWork } from "./history.ts";
export {
  difficulty,
  expectedMinutes,
  fixedEstimate,
  rangeOf,
  readRating,
  round5,
  thinInstructions,
  validMinutes,
  validRatings,
  validReason,
  type Rating,
  type RatingInput,
  type Rater,
} from "./formula.ts";
export { httpRater } from "./rater.ts";

/** An estimate as Talon works it out. The score uses `scoreMinutes`; the student sees `shownMinutes`. */
export interface TalonNumber {
  kind: KindOfWork;
  complexity: number | null;
  volume: number | null;
  /** Expected time T, before similar past work is applied. */
  scoreMinutes: number;
  /** T to the minute. */
  talonMinutes: number;
  /** After similar past work is applied, to the nearest five minutes. */
  shownMinutes: number;
  reason: string;
  /** True when a fixed estimate by kind of work was used. */
  rough: boolean;
  thin: boolean;
  rangeNote?: string;
  range: [number, number];
  /** How many similar finished assignments moved the number. */
  similarCount: number;
}

/** Everything the estimate screen may show for one assignment. */
export interface EstimateView {
  /** Absent until Talon has worked it out. */
  talon?: TalonNumber;
  finalMinutes?: number;
}

/** Talon's number from a rating, or from the kind of work when the rating is missing or unusable. */
export function talonNumber(
  assignment: Pick<Assignment, "title" | "type" | "instructions">,
  rating: unknown,
  state: Pick<State, "estimates" | "finishedWork">,
): TalonNumber {
  const thin = thinInstructions(assignment.instructions);
  const read = readRating(rating, assignment);
  if (!read) {
    const fixed = fixedEstimate(assignment);
    return {
      ...fixed,
      shownMinutes: fixed.talonMinutes,
      similarCount: 0,
      ...(thin ? { rangeNote: "The instructions are brief, so the range is wider." } : {}),
    };
  }
  const score = expectedMinutes(read.complexity, read.volume);
  const talon = Math.max(5, Math.round(score));
  const { factor, used } = historyFactor(
    similarWork(assignment, state).map((match) => match.ratio),
  );
  return {
    kind: kindOfAssignment(assignment),
    complexity: read.complexity,
    volume: read.volume,
    scoreMinutes: score,
    talonMinutes: talon,
    shownMinutes: round5(talon * factor),
    reason: read.reason,
    rough: false,
    thin,
    ...(thin ? { rangeNote: "The instructions are brief, so the range is wider." } : {}),
    range: rangeOf(round5(talon * factor), false, thin),
    similarCount: used,
  };
}

const find = (state: State, assignmentId: string) =>
  state.estimates.find((estimate) => estimate.assignmentId === assignmentId);
const upsert = (state: State, estimate: Estimate): State => ({
  ...state,
  estimates: [...state.estimates.filter((e) => e.assignmentId !== estimate.assignmentId), estimate],
});

/** What the screen may show. */
export function estimateView(state: State, assignmentId: string): EstimateView {
  const estimate = find(state, assignmentId);
  if (!estimate) return {};
  const view: EstimateView = {};
  if (estimate.talonMinutes === undefined || estimate.talonSetAt === undefined) return view;
  // The detail fields are saved beside the shared record and are optional there.
  const stored = estimate as Estimate & Partial<TalonNumber>;
  view.talon = {
    kind: stored.kind ?? "other",
    complexity: stored.complexity ?? null,
    volume: stored.volume ?? null,
    scoreMinutes: stored.scoreMinutes ?? estimate.talonMinutes,
    talonMinutes: estimate.talonMinutes,
    shownMinutes: stored.shownMinutes ?? estimate.talonMinutes,
    reason: estimate.reason ?? "",
    rough: stored.rough ?? false,
    thin: stored.thin ?? false,
    ...(stored.rangeNote ? { rangeNote: stored.rangeNote } : {}),
    range: stored.range ?? [estimate.talonMinutes, estimate.talonMinutes],
    similarCount: stored.similarCount ?? 0,
  };
  if (estimate.finalMinutes !== undefined) view.finalMinutes = estimate.finalMinutes;
  return view;
}

/** Stores Talon's number with its time. */
export function recordTalon(
  state: State,
  assignment: Pick<Assignment, "id" | "title" | "type" | "instructions">,
  rating: unknown,
  now: Date,
): State {
  return upsert(state, {
    ...find(state, assignment.id),
    assignmentId: assignment.id,
    ...talonNumber(assignment, rating, state),
    talonSetAt: now.toISOString(),
  });
}

/** Whether a rater should be asked: no number yet, or a rough one the student hasn't changed. */
export function needsRating(state: State, assignmentId: string, canRate: boolean): boolean {
  const view = estimateView(state, assignmentId);
  if (!view.talon) return true;
  return canRate && view.talon.rough && view.finalMinutes === undefined;
}

/**
 * Asks for a rating once per assignment. With no rater, or a failed one, the fixed estimate is
 * stored. A rough number is asked about again whenever a rater is offered, until one answers.
 */
export async function prepareTalon(
  state: State,
  assignment: Pick<Assignment, "id" | "title" | "course" | "type" | "instructions">,
  rater: Rater | undefined,
  now: () => Date,
): Promise<State> {
  if (!needsRating(state, assignment.id, Boolean(rater))) return state;
  const had = Boolean(estimateView(state, assignment.id).talon);
  let rating = null;
  try {
    rating = rater ? await rater(assignment) : null;
  } catch {
    rating = null;
  }
  // Asked again and still no answer: the rough number already stored stays as it is.
  if (had && rating === null) return state;
  return recordTalon(state, assignment, rating, now());
}

/** Stores the final number, kept apart from Talon's. Talon's comes first. */
export function recordFinal(
  state: State,
  assignmentId: string,
  finalMinutes: number,
  now: Date,
): State {
  const estimate = find(state, assignmentId);
  if (!estimate?.talonSetAt || !validMinutes(finalMinutes)) return state;
  return upsert(state, { ...estimate, finalMinutes, finalSetAt: now.toISOString() });
}
