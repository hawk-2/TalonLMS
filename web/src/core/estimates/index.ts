import type { Assignment, Estimate, State } from "../records/index.ts";
import { FIXED_MINUTES, kindOfAssignment, type KindOfWork } from "./kinds.ts";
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
  /** The student's guess, as soon as it is stored. */
  guessMinutes?: number;
  /** Absent until the guess is stored. */
  talon?: TalonNumber;
  finalMinutes?: number;
}

/** Four one-tap choices around the usual time for this kind of work, each a multiple of five. */
export function guessChoices(
  assignment: Pick<Assignment, "type" | "title">,
): [number, number, number, number] {
  const usual = FIXED_MINUTES[kindOfAssignment(assignment)];
  const choices = [0.5, 1, 1.5, 2].map((share) => round5(usual * share));
  for (let i = 1; i < choices.length; i++)
    if (choices[i]! <= choices[i - 1]!) choices[i] = choices[i - 1]! + 5;
  return choices as [number, number, number, number];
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

/** What the screen may show. Talon's number stays hidden until the guess is stored. */
export function estimateView(state: State, assignmentId: string): EstimateView {
  const estimate = find(state, assignmentId);
  if (!estimate) return {};
  const view: EstimateView = { guessMinutes: estimate.guessMinutes };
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

/** Stores the guess with its time. Once Talon's number has been shown, the guess stays as it was. */
export function recordGuess(
  state: State,
  assignmentId: string,
  guessMinutes: number,
  now: Date,
): State {
  const existing = find(state, assignmentId);
  if (existing?.talonMinutes !== undefined || !validMinutes(guessMinutes)) return state;
  return upsert(state, { assignmentId, guessMinutes, guessSetAt: now.toISOString() });
}

/** Stores Talon's number with its time. It refuses when no guess is stored, so the guess always comes first. */
export function recordTalon(
  state: State,
  assignment: Pick<Assignment, "id" | "title" | "type" | "instructions">,
  rating: unknown,
  now: Date,
): State {
  const guess = find(state, assignment.id);
  if (!guess) return state;
  return upsert(state, {
    ...guess,
    ...talonNumber(assignment, rating, state),
    talonSetAt: now.toISOString(),
  });
}

/** Asks for a rating once per assignment, only after its guess is stored. With no rater, or a failed one, the fixed estimate is stored. */
export async function prepareTalon(
  state: State,
  assignment: Pick<Assignment, "id" | "title" | "course" | "type" | "instructions">,
  rater: Rater | undefined,
  now: () => Date,
): Promise<State> {
  if (estimateView(state, assignment.id).talon || !find(state, assignment.id)) return state;
  let rating = null;
  try {
    rating = rater ? await rater(assignment) : null;
  } catch {
    rating = null;
  }
  return recordTalon(state, assignment, rating, now());
}

/** Stores the final number the student chose. It needs the guess, and is kept apart from Talon's. */
export function recordFinal(
  state: State,
  assignmentId: string,
  finalMinutes: number,
  now: Date,
): State {
  const guess = find(state, assignmentId);
  if (!guess || !validMinutes(finalMinutes)) return state;
  return upsert(state, { ...guess, finalMinutes, finalSetAt: now.toISOString() });
}
