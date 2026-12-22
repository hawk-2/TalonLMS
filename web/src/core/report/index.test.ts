import { expect, test } from "bun:test";
import { sampleState } from "../../sample/index.ts";
import { createFlightState } from "../flight/index.ts";
import { makeReport } from "./index.ts";
import { SAMPLE_GROUP } from "../../sample/group.ts";
import { sampleEvening } from "../../sample/evening.ts";
import { reportWrongEverywhere } from "../learning/index.ts";

test("sample report derives every number from identified records", async () => {
  const state = sampleState("next-day");
  state.estimates.forEach((e) => {
    e.complexity = 5;
    e.volume = 5;
  });
  const flight = createFlightState(state.flights[0]!, [], state.assignments, state.estimates, {
    now: () => new Date("2026-12-21T20:00:00Z"),
  });
  flight.intervals = flight.flight.blocks.map((b) => ({
    blockId: b.id,
    start: b.start,
    end: b.end,
  }));
  const report = await makeReport({ state, flight, breakAssignments: {} });
  expect(report.rating!.value).toBeGreaterThan(0);
  expect(report.rating!.sources).toContain("quizAttempts[0]");
  expect(report.assignments).toHaveLength(2);
  for (const item of report.assignments) {
    expect(item.plannedMinutes.value).toBe(45);
    expect(item.actualMinutes.value).toBe(45);
    expect(item.plannedMinutes.sources.length).toBeGreaterThan(0);
    expect(item.actualMinutes.sources.length).toBeGreaterThan(0);
  }
  expect(report.needsWork[0]?.source).toBe("topics[0].history[0]");
  expect(SAMPLE_GROUP.label).toContain("Sample");
  expect(Object.keys(SAMPLE_GROUP.members[0]!).sort()).toEqual(["name", "rating"]);
});
test("missing ratings and unassigned unplanned breaks cannot create a rating", async () => {
  const state = sampleState("next-day");
  const flight = createFlightState(state.flights[0]!, [], state.assignments, state.estimates, {
    now: () => new Date("2026-12-21T20:00:00Z"),
  });
  expect((await makeReport({ state, flight, breakAssignments: {} })).rating).toBeNull();
  state.estimates.forEach((e) => {
    e.complexity = 5;
    e.volume = 5;
  });
  flight.breaks.push({
    id: "b",
    start: "2026-12-20T20:00:00Z",
    end: "2026-12-20T20:10:00Z",
    kind: "unplanned",
  });
  expect((await makeReport({ state, flight, breakAssignments: {} })).rating).toBeNull();
});
test("writer fails safely and is not called with fewer than three comparable assignments", async () => {
  const state = sampleState("next-day");
  state.finishedWork = [];
  const flight = createFlightState(state.flights[0]!, [], state.assignments, state.estimates, {
    now: () => new Date("2026-12-21T20:00:00Z"),
  });
  let called = false;
  const report = await makeReport({
    state,
    flight,
    breakAssignments: {},
    write: async () => {
      called = true;
      throw Error();
    },
  });
  expect(called).toBe(false);
  expect(report.tryTonight).toContain("small first step");
});
test("the quiz course comes from each question's source, and disputes leave the counts", async () => {
  const sample = await sampleEvening();
  const { state } = sample;
  // Chemistry is 2 of 3 right (M_quiz 1.025). Disputing the missed question leaves two counted
  // questions, so Chemistry drops to 1.0. History keeps 3 of 3 (1.15). Worked by hand: 978.19.
  const missed = state.quizAttempts[0]!.questions[0]!;
  expect(state.quizAttempts[0]!.answers[0]).not.toBe(missed.rightChoice);
  state.quizAttempts[0] = reportWrongEverywhere({
    attempt: state.quizAttempts[0]!,
    questionId: missed.id,
    topics: state.topics,
    flights: state.flights,
    sources: state.sources,
    assignments: state.assignments,
  }).attempt;
  expect((await makeReport(sample)).rating!.value).toBeCloseTo(978.19, 1);
});
test("quiz questions whose source is the assignment itself still resolve to its course", async () => {
  const sample = await sampleEvening();
  const { state } = sample;
  state.sources = [];
  for (const q of state.quizAttempts[0]!.questions)
    q.sourceId = `assignment:${q.sourceId === "source-chem" ? "chem-reading" : "history-reading"}`;
  expect((await makeReport(sample)).rating!.value).toBeCloseTo(984.81, 1);
});
test("earlier finished assignments feed D_avg", async () => {
  const sample = await sampleEvening();
  const { state } = sample;
  // Two earlier assignments rated D = 10, with no logged minutes so predicted minutes don't move.
  // D_avg = (15 + 20 + 14.4 + 2.6) / 10 = 5.2. The easy sample assignments earn less bonus: 944.60.
  for (const id of ["past-1", "past-2"]) {
    state.estimates.push({
      assignmentId: id,
      guessMinutes: 30,
      guessSetAt: "2026-12-19T20:00:00Z",
      complexity: 10,
      volume: 10,
    });
    const work = state.finishedWork.find((w) => w.assignmentId === id)!;
    delete work.reportedMinutes;
    expect(Date.parse(work.doneAt)).toBeLessThan(Date.parse(sample.flight.flight.confirmedAt!));
  }
  const report = await makeReport(sample);
  expect(report.rating!.value).toBeCloseTo(944.6, 1);
  expect(report.rating!.sources).toContain("estimates[past-1]");
});
