import { html } from "lit";
import { classColor } from "../../mobile/src/data/class-colors.ts";
import type { Assignment } from "../../mobile/src/data/types.ts";
import type { NightSession } from "../../mobile/src/data/night.ts";

export const courseNames = (assignments: readonly Assignment[]) => [
  ...new Set(assignments.map((a) => a.course)),
];

/** A class always has the same color, on the phone and here. */
export const courseDot = (course: string, courses: readonly string[]) =>
  html`<span class="dot" style="--dot:${classColor(course, courses)}" aria-hidden="true"></span>`;

/** A night's sessions as the bands of a feather. */
export const feathers = (
  sessions: readonly Pick<NightSession, "id" | "course" | "minutes" | "splits">[],
  courses: readonly string[],
) =>
  sessions.map((s) => ({
    id: s.id,
    color: classColor(s.course, courses),
    length: Math.max(s.minutes, 0.01),
    splits: s.splits,
  }));
