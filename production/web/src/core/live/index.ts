import type { Assignment, Block, FinishedWork, State } from "../records/index.ts";
import type { DateSource } from "../test-dates/index.ts";

/** What the school service sends, reduced to the parts Talon uses. */
export interface SchoolHomework {
  sources: { id: string; name: string; ok: boolean; message?: string }[];
  assignments: {
    id: string;
    title: string;
    course: string;
    status: "open" | "submitted" | "returned";
    due?: { date: string; time?: string };
    instructions?: string;
  }[];
  announcements: { id: string; course: string; text: string; postedAt?: string }[];
  materials?: { course: string }[];
}

const DAY = 86_400_000;
/** Late work older than this has usually been settled some other way. */
export const LATE_DAYS = 7;
export const AHEAD_DAYS = 21;
export const NO_INSTRUCTIONS = "No instructions were posted.";
const NO_CLASS = "No class listed";
/** Work that isn't for a class, such as a club or an application. */
export const EXTERNAL = "External";

const clean = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);

/**
 * Brings school records into the student's own. Planned and finished work is never removed, so a
 * failed or partial read can't lose any. `at` turns a local date and time into an instant.
 */
export function importHomework(
  state: State,
  school: SchoolHomework,
  now: Date,
  at: (local: string) => string,
): { state: State; undated: number } {
  let undated = 0;
  const incoming = new Map<string, Assignment>();
  for (const a of school.assignments) {
    const title = clean(a.title, 200);
    if (!a.id || !title) continue;
    let dueAt: string;
    try {
      if (!a.due) throw new RangeError("No due date");
      dueAt = at(`${a.due.date}T${a.due.time ?? "23:59"}`);
    } catch {
      if (a.status === "open") undated++;
      continue;
    }
    incoming.set(a.id, {
      id: a.id,
      title,
      course: clean(a.course, 100) || NO_CLASS,
      type: "Homework",
      dueAt,
      instructions: clean(a.instructions, 20_000) || NO_INSTRUCTIONS,
      schoolStatus: a.status,
      source: "school",
    });
  }
  const working = school.sources.filter((s) => s.ok).map((s) => `${s.id}:`);
  const used = new Set([
    ...state.estimates.map((e) => e.assignmentId),
    ...state.finishedWork.map((w) => w.assignmentId),
    ...state.sources.map((s) => s.assignmentId),
  ]);
  const kept = state.assignments
    .filter(
      (a) =>
        a.source !== "school" ||
        incoming.has(a.id) ||
        used.has(a.id) ||
        // Missing from a source that was read: the teacher took it down.
        !working.some((prefix) => a.id.startsWith(prefix)),
    )
    .map((a) => incoming.get(a.id) ?? a);
  const known = new Set(kept.map((a) => a.id));
  const fresh = [...incoming.values()].filter((a) => !known.has(a.id) && a.schoolStatus === "open");
  return {
    undated,
    state: {
      ...state,
      assignments: [...kept, ...fresh],
      finishedWork: state.finishedWork.map((w) => {
        const status = incoming.get(w.assignmentId)?.schoolStatus;
        return !w.schoolSubmittedAt && status && status !== "open"
          ? { ...w, schoolSubmittedAt: now.toISOString() }
          : w;
      }),
    },
  };
}

/** Every class the school shows, including ones with nothing due, in alphabetical order. */
export function schoolClasses(school: SchoolHomework): string[] {
  const names = [...school.assignments, ...school.announcements, ...(school.materials ?? [])]
    .map((x) => clean(x.course, 100))
    .filter(Boolean);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/** Work still to do, soonest first. */
export function openWork(state: State, now: Date): Assignment[] {
  const finished = new Set(state.finishedWork.map((w) => w.assignmentId));
  return state.assignments
    .filter((a) => {
      const due = Date.parse(a.dueAt);
      return (
        !finished.has(a.id) &&
        (a.source === "own" || a.schoolStatus === "open") &&
        due >= now.getTime() - LATE_DAYS * DAY &&
        (a.source === "own" || due <= now.getTime() + AHEAD_DAYS * DAY)
      );
    })
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.title.localeCompare(b.title));
}

/**
 * The part of the records tonight's plan may look at. Estimates from other nights stay out of
 * it, since each one would otherwise count as work that still needs a place.
 */
export function tonightOnly(state: State, tonight: readonly string[]) {
  const ids = new Set(tonight);
  return {
    assignments: tonight.flatMap((id) => state.assignments.find((a) => a.id === id) ?? []),
    estimates: state.estimates.filter((e) => ids.has(e.assignmentId)),
  };
}

/** Records finished work with a copy of the assignment, which later estimates learn from. */
export function finishWork(state: State, id: string, now: Date, minutes?: number): State {
  if (state.finishedWork.some((w) => w.assignmentId === id)) return state;
  const assignment = state.assignments.find((a) => a.id === id);
  const work: FinishedWork = {
    assignmentId: id,
    doneAt: now.toISOString(),
    ...(minutes && minutes >= 1 ? { reportedMinutes: Math.round(minutes) } : {}),
    ...(assignment ? { assignment: structuredClone(assignment) } : {}),
  };
  return { ...state, finishedWork: [...state.finishedWork, work] };
}

export function reopenWork(state: State, id: string): State {
  return { ...state, finishedWork: state.finishedWork.filter((w) => w.assignmentId !== id) };
}

/** Keeps blocks already placed for tonight's work, and lists the work that still needs one. */
export function planTonight(blocks: Block[], tonight: readonly string[]) {
  const ids = new Set(tonight);
  const kept = blocks.filter((b) => b.kind === "review" || ids.has(b.assignmentId ?? ""));
  const placed = new Set(kept.map((b) => b.assignmentId));
  return { kept, missing: tonight.filter((id) => !placed.has(id)) };
}

/** A few minutes to look over the plan before it's confirmed. */
export const START_GRACE_MS = 10 * 60_000;
export const startedAlready = (blocks: Block[], now: Date) =>
  blocks.find((b) => Date.parse(b.start) < now.getTime() - START_GRACE_MS);

/** Recent announcements, ready for the test-date reader. One without a post time can't be read. */
export function announcementSources(school: SchoolHomework, now: Date): DateSource[] {
  return school.announcements
    .flatMap((a) => {
      const posted = Date.parse(a.postedAt ?? "");
      const text = clean(a.text, 20_000);
      const course = clean(a.course, 100);
      if (!text || !course || !(posted > now.getTime() - 30 * DAY)) return [];
      return [
        {
          id: a.id.slice(0, 200),
          course,
          text,
          postedAt: new Date(posted).toISOString(),
          where: `${course} announcement`,
        },
      ];
    })
    .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .slice(0, 20);
}
