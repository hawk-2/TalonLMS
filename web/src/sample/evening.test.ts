import { expect, test } from "bun:test";
import { checkPlan } from "../core/flight/index.ts";
import { makeReport } from "../core/report/index.ts";
import { difficulty, scoringMinutes, scoreFlight } from "../core/score/index.ts";
import type { Question } from "../core/records/index.ts";
import { sampleEvening } from "./evening.ts";

test("the replayed sample report and score use its recorded work, breaks and quiz", async () => {
  const sample = await sampleEvening();
  const { state, flight, breakAssignments } = sample;
  const report = await makeReport(sample);
  expect(flight.flight.confirmedAt).toBeDefined();
  expect(flight.flight.confirmedPlan?.breaks).toHaveLength(1);
  expect(flight.breaks.map((b) => b.kind).sort()).toEqual(["planned", "unplanned"]);
  expect(flight.flight.blocks.every((b) => b.state === "done")).toBe(true);
  expect(
    checkPlan(flight.flight, state.assignments, state.estimates, state.fixedEvents).filter(
      (p) => p.kind === "overlap" || p.kind === "fixed-event",
    ),
  ).toEqual([]);
  expect(report.assignments.map((a) => [a.plannedMinutes.value, a.actualMinutes.value])).toEqual([
    [30, 30],
    [30, 30],
    [30, 45],
    [30, 30],
    [20, 20],
  ]);
  expect(
    state.quizAttempts[0]!.answers.filter(
      (answer, i) => answer !== state.quizAttempts[0]!.questions[i]!.rightChoice,
    ),
  ).toHaveLength(1);
  expect(state.quizAttempts[0]!.questions[0]!.topic).toBe("titration");
  expect(state.flights[1]!.blocks[0]!.topic).toBe("titration");
  const scoring = report.assignments.map((item) => {
    const estimate = state.estimates.find((e) => e.assignmentId === item.assignmentId)!;
    const d = difficulty(estimate.complexity!, estimate.volume!);
    const pauses = flight.breaks.filter(
      (b) => b.kind === "unplanned" && breakAssignments[b.id] === item.assignmentId,
    );
    return {
      assignmentId: item.assignmentId,
      course: state.assignments.find((a) => a.id === item.assignmentId)!.course,
      difficulty: d,
      expectedMinutes: scoringMinutes(d, []),
      workMinutes: item.actualMinutes.value,
      unplannedBreakMinutes: pauses.reduce(
        (sum, b) => sum + (Date.parse(b.end) - Date.parse(b.start)) / 60_000,
        0,
      ),
      unplannedBreakCount: pauses.length,
      finished: flight.flight.blocks.some(
        (b) => b.assignmentId === item.assignmentId && b.state === "done",
      ),
    };
  });
  const courseOfQuestion = (q: Question) =>
    state.assignments.find(
      (a) => a.id === state.sources.find((source) => source.id === q.sourceId)?.assignmentId,
    )?.course;
  // The sample has no earlier assignments with ratings, so D_avg is (15 + 4 * 3.6 + 2.6) / 8 = 4.
  const direct = scoreFlight(scoring, { attempt: state.quizAttempts[0], courseOfQuestion });
  expect(direct.averageDifficulty).toBeCloseTo(4, 10);
  expect(report.rating?.value).toBeCloseTo(direct.rating!, 10);
  expect(report.rating?.sources).toContain("quizAttempts[0]");
  // One overrun, one unplanned break and a quiz with one miss: below an on-time 1250. Chemistry's
  // quiz is 2 of 3 right (M_quiz 1.025) and History's is 3 of 3 (1.15), so the quiz lifts only
  // those two assignments. Worked by hand this is 984.8; it was about 1073 before the new math
  // (older D_avg, a flat 10% quiz boost on the whole rating).
  expect(direct.assignments.map((a) => a.quiz)).toEqual([expect.closeTo(1.025, 10), 1.15, 1, 1, 1]);
  expect(report.rating!.value).toBeGreaterThan(900);
  expect(report.rating!.value).toBeLessThan(1250);
  expect(report.rating!.value).toBeCloseTo(984.81, 1);
  for (const item of report.assignments)
    expect(item.actualMinutes.sources[0]).toContain("intervals[");
});
