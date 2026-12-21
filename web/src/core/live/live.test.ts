import { describe, expect, test } from "bun:test";
import { emptyState, readState, type Assignment, type State } from "../records/index.ts";
import {
  announcementSources,
  finishWork,
  importHomework,
  openWork,
  planTonight,
  reopenWork,
  schoolClasses,
  startedAlready,
  tonightOnly,
  type SchoolHomework,
} from "./index.ts";

const now = new Date("2026-12-21T23:00:00.000Z");
const at = (local: string) => {
  const t = new Date(`${local}:00-05:00`);
  if (Number.isNaN(t.getTime())) throw new RangeError("bad");
  return t.toISOString();
};
const school = (over: Partial<SchoolHomework> = {}): SchoolHomework => ({
  sources: [{ id: "corvus", name: "Blackbaud", ok: true }],
  assignments: [
    {
      id: "corvus:1",
      title: "Lab write-up",
      course: "Chemistry",
      status: "open",
      due: { date: "2026-12-22", time: "08:00" },
      instructions: "Write it.",
    },
    {
      id: "corvus:2",
      title: "Reading",
      course: "History",
      status: "open",
      due: { date: "2026-12-23" },
    },
  ],
  announcements: [],
  ...over,
});
const own = (over: Partial<Assignment> = {}): Assignment => ({
  id: "own-1",
  title: "Essay",
  course: "English",
  type: "Homework",
  dueAt: "2026-12-22T13:00:00.000Z",
  instructions: "None",
  schoolStatus: "open",
  source: "own",
  ...over,
});

describe("importHomework", () => {
  test("adds open work with valid records", () => {
    const { state, undated } = importHomework(emptyState(), school(), now, at);
    expect(undated).toBe(0);
    expect(state.assignments.map((a) => a.dueAt)).toEqual([
      "2026-12-22T13:00:00.000Z",
      "2026-12-24T04:59:00.000Z",
    ]);
    expect(state.assignments[1]!.instructions).toBe("No instructions were posted.");
    expect(readState(state).assignments).toEqual(state.assignments);
  });
  test("counts open work without a usable date and leaves it out", () => {
    const base = school().assignments[0]!;
    const { state, undated } = importHomework(
      emptyState(),
      school({
        assignments: [
          { ...base, due: undefined },
          { ...base, id: "corvus:3", due: { date: "soon" } },
          { ...base, id: "corvus:4", due: undefined, status: "returned" },
        ],
      }),
      now,
      at,
    );
    expect(undated).toBe(2);
    expect(state.assignments).toEqual([]);
  });
  test("a second read updates work and keeps the student's own", () => {
    const first = importHomework(
      { ...emptyState(), assignments: [own()] },
      school(),
      now,
      at,
    ).state;
    const moved = school();
    moved.assignments[0]!.due = { date: "2026-12-28", time: "08:00" };
    const second = importHomework(first, moved, now, at).state;
    expect(second.assignments).toHaveLength(3);
    expect(second.assignments.find((a) => a.id === "corvus:1")!.dueAt).toBe(
      "2026-12-28T13:00:00.000Z",
    );
  });
  test("removes work the teacher took down, unless it was planned", () => {
    const first = importHomework(emptyState(), school(), now, at).state;
    first.estimates = [
      { assignmentId: "corvus:1", guessMinutes: 30, guessSetAt: now.toISOString() },
    ];
    const next = importHomework(first, school({ assignments: [] }), now, at).state;
    expect(next.assignments.map((a) => a.id)).toEqual(["corvus:1"]);
  });
  test("a source that failed removes nothing", () => {
    const first = importHomework(emptyState(), school(), now, at).state;
    const failed = school({
      assignments: [],
      sources: [{ id: "corvus", name: "Blackbaud", ok: false }],
    });
    expect(importHomework(first, failed, now, at).state.assignments).toHaveLength(2);
  });
  test("notes when finished work was handed in", () => {
    let state = importHomework(emptyState(), school(), now, at).state;
    state = finishWork(state, "corvus:1", now, 32.4);
    const handedIn = school();
    handedIn.assignments[0]!.status = "submitted";
    const work = importHomework(state, handedIn, now, at).state.finishedWork[0]!;
    expect(work.schoolSubmittedAt).toBe(now.toISOString());
    expect(work.reportedMinutes).toBe(32);
    expect(work.assignment!.title).toBe("Lab write-up");
  });
});

describe("the homework list", () => {
  const state = (assignments: Assignment[]): State => ({ ...emptyState(), assignments });
  test("sorts by due time and drops finished, handed-in and long-late work", () => {
    const list = state([
      own({ id: "b", dueAt: "2026-12-23T13:00:00.000Z" }),
      own({ id: "a" }),
      own({ id: "late", dueAt: "2026-12-20T13:00:00.000Z" }),
      own({ id: "old", dueAt: "2026-12-01T13:00:00.000Z" }),
      own({ id: "sent", source: "school", schoolStatus: "submitted" }),
      own({ id: "done" }),
    ]);
    const finished = finishWork(list, "done", now);
    expect(openWork(finished, now).map((a) => a.id)).toEqual(["late", "a", "b"]);
    expect(openWork(reopenWork(finished, "done"), now).map((a) => a.id)).toContain("done");
  });
  test("tonight's plan ignores other nights' estimates", () => {
    const s = state([own({ id: "a" }), own({ id: "b" })]);
    s.estimates = ["a", "b"].map((assignmentId) => ({
      assignmentId,
      guessMinutes: 30,
      guessSetAt: now.toISOString(),
      finalMinutes: 30,
    }));
    const tonight = tonightOnly(s, ["b", "gone"]);
    expect(tonight.assignments.map((a) => a.id)).toEqual(["b"]);
    expect(tonight.estimates.map((e) => e.assignmentId)).toEqual(["b"]);
  });
});

test("changing tonight's picks keeps the blocks that still apply", () => {
  const block = (id: string, assignmentId?: string) => ({
    id,
    kind: assignmentId ? ("homework" as const) : ("review" as const),
    assignmentId,
    start: now.toISOString(),
    end: now.toISOString(),
    locked: false,
    state: "planned" as const,
  });
  const plan = planTonight([block("1", "a"), block("2", "b"), block("3")], ["a", "c"]);
  expect(plan.kept.map((b) => b.id)).toEqual(["1", "3"]);
  expect(plan.missing).toEqual(["c"]);
  expect(startedAlready(plan.kept, now)).toBeUndefined();
  expect(startedAlready(plan.kept, new Date(now.getTime() + 11 * 60_000))?.id).toBe("1");
});

test("lists every class once, even one with nothing due", () => {
  const all = school({
    announcements: [{ id: "1", course: "Art", text: "Bring paint." }],
    materials: [{ course: "Chemistry" }, { course: "Music" }, { course: " " }],
  });
  all.assignments.push({ id: "corvus:9", title: "Old", course: "Latin", status: "returned" });
  expect(schoolClasses(all)).toEqual(["Art", "Chemistry", "History", "Latin", "Music"]);
});

test("announcements need text, a class and a recent post time", () => {
  const base = {
    id: "1",
    course: "Chemistry",
    text: "Test Thursday.",
    postedAt: "2026-12-20T12:00:00Z",
  };
  const found = announcementSources(
    school({
      announcements: [
        base,
        { ...base, id: "2", postedAt: undefined },
        { ...base, id: "3", postedAt: "2026-10-01T12:00:00Z" },
        { ...base, id: "4", text: " " },
      ],
    }),
    now,
  );
  expect(found.map((s) => s.id)).toEqual(["1"]);
  expect(found[0]!.postedAt).toBe("2026-12-20T12:00:00.000Z");
});
