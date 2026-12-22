/** The model's rating of one assignment. Code never trusts it without `readRating`. */
export interface Rating {
  /** 1 to 10: how hard the thinking is. */
  complexity: number;
  /** 1 to 10: how much work is asked for. */
  volume: number;
  /** One sentence that quotes or names something in the instructions. */
  reason: string;
}

/** Asks for a rating. It answers `null` when there is no key, the call fails or the reply is unusable. */
export type Rater = (
  input: Pick<RatingInput, "title" | "course" | "type" | "instructions">,
) => Promise<Rating | null>;

export interface RatingInput {
  title: string;
  course: string;
  type: string;
  instructions: string;
}

/** A model reply is used only if both ratings are whole numbers from 1 to 10. */
export function validRatings(complexity: unknown, volume: unknown): complexity is number {
  const one = (value: unknown) =>
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 10;
  return one(complexity) && one(volume);
}

/** Checks a parsed reply against the assignment it was about. Anything else is unusable. */
export function readRating(
  value: unknown,
  input: Pick<RatingInput, "title" | "instructions">,
): Rating | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { complexity, volume, reason } = value as Record<string, unknown>;
  if (!validRatings(complexity, volume)) return null;
  if (!validReason(reason, input)) return null;
  return { complexity, volume: volume as number, reason };
}

const contentWords = (text: string) =>
  new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

/** One sentence that quotes or names something in the title or the instructions. */
export function validReason(
  reason: unknown,
  input: Pick<RatingInput, "title" | "instructions">,
): reason is string {
  if (typeof reason !== "string") return false;
  const text = reason.replace(/\s+/g, " ").trim();
  if (text.length < 8 || text.length > 240) return false;
  const ends = text.match(/[.!?]+(?=\s|$)/g) ?? [];
  if (ends.length > 1) return false;
  const words = contentWords(input.instructions);
  return (
    (contentWords(text).size > 0 && [...contentWords(text)].some((word) => words.has(word))) ||
    false
  );
}
