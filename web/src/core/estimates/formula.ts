import type { RatingInput } from "@talon/estimate-server/rating.ts";
import { FIXED_MINUTES, kindLabel, kindOfAssignment, type KindOfWork } from "./kinds.ts";

export {
  readRating,
  validRatings,
  validReason,
  type Rating,
  type RatingInput,
  type Rater,
} from "@talon/estimate-server/rating.ts";

/** Difficulty: 0.6 x complexity + 0.4 x volume. */
export function difficulty(complexity: number, volume: number): number {
  return 0.6 * complexity + 0.4 * volume;
}

/** Expected time in minutes: 5 x D^1.4. This is the number the score uses. */
export function expectedMinutes(complexity: number, volume: number): number {
  return 5 * Math.pow(difficulty(complexity, volume), 1.4);
}

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 600;

/** Rounds to the nearest five minutes, never below five. */
export function round5(minutes: number): number {
  return Math.max(MIN_MINUTES, 5 * Math.round(minutes / 5));
}

/** A typed guess or final number has to be a whole number in this range. */
export function validMinutes(value: unknown): value is number {
  return (
    Number.isInteger(value) && (value as number) >= MIN_MINUTES && (value as number) <= MAX_MINUTES
  );
}

/** Instructions this short say little about the work, so the range is wider and says so. */
export function thinInstructions(instructions: string): boolean {
  const text = instructions.trim();
  return text.split(/\s+/).filter(Boolean).length < 12 || text.length < 60;
}

/** The fixed estimate by kind of work, used when there is no usable model answer. */
export function fixedEstimate(input: Pick<RatingInput, "title" | "type" | "instructions">) {
  const kind = kindOfAssignment(input);
  const thin = thinInstructions(input.instructions);
  return {
    kind,
    complexity: null as number | null,
    volume: null as number | null,
    scoreMinutes: FIXED_MINUTES[kind],
    talonMinutes: FIXED_MINUTES[kind],
    reason: `Rough estimate: there was no model answer, so it uses the usual time for ${kindLabel(kind)}.`,
    rough: true,
    thin,
    range: rangeOf(FIXED_MINUTES[kind], true, thin),
  };
}

/** A low and high minute count. Thin instructions and rough estimates get wider ones. */
export function rangeOf(minutes: number, rough: boolean, thin: boolean): [number, number] {
  const [low, high] = rough ? [0.7, 1.4] : [0.8, 1.25];
  const spread = thin ? 1.6 : 1;
  return [round5((minutes * low) / spread), round5(minutes * high * spread)];
}

export type { KindOfWork };
