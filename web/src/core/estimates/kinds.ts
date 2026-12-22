import type { Assignment } from "../records/index.ts";

/** The kinds of work an assignment can be. Fixed estimates and similar past work use these. */
export type KindOfWork = "reading" | "problem set" | "writing" | "lab report" | "project" | "other";

/** Minutes for each kind when there is no model answer. */
export const FIXED_MINUTES: Readonly<Record<KindOfWork, number>> = Object.freeze({
  reading: 30,
  "problem set": 40,
  writing: 35,
  "lab report": 60,
  project: 90,
  other: 40,
});

const KIND_WORDS: readonly (readonly [KindOfWork, RegExp])[] = [
  ["lab report", /\blab\b|experiment/],
  ["project", /\bproject\b|presentation|poster|portfolio/],
  ["problem set", /\bproblems?\b|practice|worksheet|exercise|equation/],
  ["writing", /\bwrit|essay|response|paragraph|sentences?\b|story|journal|speech/],
  ["reading", /\bread|chapter|article|\bbook\b|novel/],
];

/** Decided by code from the assignment's type, then its title. */
export function kindOf(type: string, title = ""): KindOfWork {
  for (const text of [type, title]) {
    const found = KIND_WORDS.find(([, words]) => words.test(text.toLowerCase()));
    if (found) return found[0];
  }
  return "other";
}

export function kindOfAssignment(assignment: Pick<Assignment, "type" | "title">): KindOfWork {
  return kindOf(assignment.type, assignment.title);
}

/** A name for a sentence, such as "a lab report". */
export function kindLabel(kind: KindOfWork): string {
  return kind === "other" ? "this kind of work" : `a ${kind}`;
}
