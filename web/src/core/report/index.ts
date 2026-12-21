import type { FlightState } from "../flight/index.ts";
import type { Question, State } from "../records/index.ts";
import { kindOfAssignment } from "../estimates/kinds.ts";
import {
  difficulty,
  scoringMinutes,
  scoreFlight,
  type HistoryPoint,
  type ScoreSettings,
  DEFAULT_SCORE_SETTINGS,
} from "../score/index.ts";

/** References identify the exact array entries used in a calculation. */
export interface NumberWithSources {
  value: number;
  sources: string[];
}
export interface AssignmentReport {
  assignmentId: string;
  title: string;
  plannedMinutes: NumberWithSources;
  actualMinutes: NumberWithSources;
}
export interface Report {
  flightId: string;
  rating: NumberWithSources | null;
  assignments: AssignmentReport[];
  holding: { course: string; name: string; source: string }[];
  needsWork: { course: string; name: string; source: string }[];
  worked: string;
  tryTonight: string;
}
export type ReportWriter = (input: {
  comparableAssignments: number;
  assignments: AssignmentReport[];
}) => Promise<{ worked: string; tryTonight: string }>;
const duration = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 60_000;
/** The caller explicitly associates each unplanned break with the assignment it interrupted. */
export async function makeReport(input: {
  state: State;
  flight: FlightState;
  breakAssignments: Record<string, string>;
  settings?: ScoreSettings;
  write?: ReportWriter;
}): Promise<Report> {
  const { state, flight, breakAssignments } = input;
  const plan = flight.flight.confirmedPlan;
  if (!plan || !flight.flight.confirmedAt) throw new Error("A confirmed plan is required");
  const id = flight.flight.roundId;
  const ids = [
    ...new Set(
      plan.blocks
        .filter((b) => b.kind === "homework" && b.assignmentId)
        .map((b) => b.assignmentId!),
    ),
  ];
  const assignments: AssignmentReport[] = [];
  // Work finished before tonight's plan was confirmed shapes predicted minutes and D_avg.
  const history: HistoryPoint[] = [];
  const priorDifficulties: number[] = [];
  const priorSeen = new Set<string>();
  const historySources: string[] = [];
  for (const [index, work] of state.finishedWork.entries()) {
    if (
      ids.includes(work.assignmentId) ||
      Date.parse(work.doneAt) >= Date.parse(flight.flight.confirmedAt)
    )
      continue;
    const e = state.estimates.find((item) => item.assignmentId === work.assignmentId);
    if (e?.complexity == null || e.volume == null) continue;
    const d = difficulty(e.complexity, e.volume);
    if (!priorSeen.has(work.assignmentId)) {
      priorSeen.add(work.assignmentId);
      priorDifficulties.push(d);
      historySources.push(`finishedWork[${index}]`, `estimates[${work.assignmentId}]`);
    }
    if (work.reportedMinutes) history.push({ difficulty: d, taskMinutes: work.reportedMinutes });
  }
  const scoring: Parameters<typeof scoreFlight>[0][number][] = [];
  const ratingSources: string[] = [`flights[${id}].confirmedPlan`];
  let scoreAvailable = true;
  for (const assignmentId of ids) {
    const assignment = state.assignments.find((a) => a.id === assignmentId);
    if (!assignment) throw new Error(`Missing assignment ${assignmentId}`);
    const planned = plan.blocks.filter(
      (b) => b.kind === "homework" && b.assignmentId === assignmentId,
    );
    const actualBlocks = flight.flight.blocks.filter(
      (b) => b.kind === "homework" && b.assignmentId === assignmentId,
    );
    const intervals = flight.intervals.filter((i) => actualBlocks.some((b) => b.id === i.blockId));
    const plannedMinutes = planned.reduce((sum, b) => sum + duration(b.start, b.end), 0);
    const actualMinutes = intervals.reduce((sum, i) => sum + duration(i.start, i.end), 0);
    if (![plannedMinutes, actualMinutes].every((v) => Number.isFinite(v) && v >= 0))
      throw new RangeError("Invalid interval");
    const intervalSources = intervals.map(
      (i) => `flightState[${id}].intervals[${flight.intervals.indexOf(i)}]`,
    );
    assignments.push({
      assignmentId,
      title: assignment.title,
      plannedMinutes: {
        value: plannedMinutes,
        sources: planned.map((b) => `flights[${id}].confirmedPlan.blocks[${b.id}]`),
      },
      actualMinutes: {
        value: actualMinutes,
        sources: intervalSources.length ? intervalSources : [`flightState[${id}].intervals`],
      },
    });
    const estimate = state.estimates.find((e) => e.assignmentId === assignmentId);
    if (estimate?.complexity == null || estimate.volume == null) {
      scoreAvailable = false;
      continue;
    }
    const pauses = flight.breaks.filter(
      (b) => b.kind === "unplanned" && breakAssignments[b.id] === assignmentId,
    );
    if (flight.breaks.some((b) => b.kind === "unplanned" && !breakAssignments[b.id]))
      scoreAvailable = false;
    const breakMinutes = pauses.reduce((sum, b) => sum + duration(b.start, b.end), 0);
    const finished = actualBlocks.some((b) => b.state === "done");
    scoring.push({
      assignmentId,
      course: assignment.course,
      difficulty: difficulty(estimate.complexity, estimate.volume),
      expectedMinutes: scoringMinutes(difficulty(estimate.complexity, estimate.volume), history),
      workMinutes: actualMinutes,
      unplannedBreakMinutes: breakMinutes,
      unplannedBreakCount: pauses.length,
      finished,
    });
    ratingSources.push(
      `estimates[${assignmentId}]`,
      ...intervalSources,
      ...actualBlocks.map((b) => `flights[${id}].blocks[${b.id}]`),
      ...pauses.map((b) => `flightState[${id}].breaks[${b.id}]`),
    );
  }
  const attemptIndex = state.quizAttempts.findIndex(
    (a) => a.flightId === id && !a.skipped && !!a.takenAt,
  );
  const attempt = attemptIndex < 0 ? undefined : state.quizAttempts[attemptIndex];
  if (attempt) ratingSources.push(`quizAttempts[${attemptIndex}]`);
  // A question belongs to the course of the assignment its source came from.
  const courseOfQuestion = (question: Question) => {
    const assignmentId =
      state.sources.find((s) => s.id === question.sourceId)?.assignmentId ??
      (question.sourceId.startsWith("assignment:")
        ? question.sourceId.slice("assignment:".length)
        : undefined);
    return (
      state.assignments.find((a) => a.id === assignmentId)?.course ??
      state.finishedWork.find((w) => w.assignmentId === assignmentId)?.assignment?.course
    );
  };
  if (scoreAvailable) ratingSources.push(...historySources);
  const score = scoreAvailable
    ? scoreFlight(scoring, {
        priorDifficulties,
        attempt,
        courseOfQuestion,
        settings: input.settings ?? DEFAULT_SCORE_SETTINGS,
      })
    : null;
  const traced = (value: number | null | undefined): NumberWithSources | null =>
    value == null ? null : { value, sources: [...new Set(ratingSources)] };
  const holding: Report["holding"] = [],
    needsWork: Report["needsWork"] = [];
  for (const [index, topic] of state.topics.entries()) {
    const last = topic.history.at(-1);
    if (last)
      (last.correct ? holding : needsWork).push({
        course: topic.course,
        name: topic.name,
        source: `topics[${index}].history[${topic.history.length - 1}]`,
      });
  }
  let worked = "You made time for your work.";
  let tryTonight = "Choose a small first step for tonight.";
  // Only supply comparative evidence, and request pattern language, after three similar completions.
  const comparableAssignments = Math.max(
    0,
    ...state.assignments.map(
      (a) =>
        state.finishedWork.filter(
          (w) =>
            w.assignment &&
            w.reportedMinutes !== undefined &&
            kindOfAssignment(w.assignment) === kindOfAssignment(a),
        ).length,
    ),
  );
  if (input.write && comparableAssignments >= 3) {
    try {
      const written = await input.write({ comparableAssignments, assignments });
      if (
        typeof written.worked === "string" &&
        written.worked.trim() &&
        typeof written.tryTonight === "string" &&
        written.tryTonight.trim()
      ) {
        worked = written.worked.trim();
        tryTonight = written.tryTonight.trim();
      }
    } catch {
      /* The plain sentences remain available. */
    }
  }
  return {
    flightId: id,
    rating: traced(score?.rating),
    assignments,
    holding,
    needsWork,
    worked,
    tryTonight,
  };
}
