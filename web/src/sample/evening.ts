import { SettableClock } from "../core/clock/index.ts";
import { recordFinal, recordGuess, recordTalon } from "../core/estimates/index.ts";
import {
  act,
  checkPlan,
  confirm,
  createFlightState,
  minutesWorked,
  type FlightState,
} from "../core/flight/index.ts";
import {
  answerQuiz,
  makeQuiz,
  recordResults,
  reviewBlock,
  reviewFor,
  startQuiz,
} from "../core/learning/index.ts";
import type { Block, Flight, State } from "../core/records/index.ts";
import { sampleState } from "./index.ts";

const at = (time: string) => `2026-12-20T${time}:00-05:00`;
const minute = 60_000;

/** Replays the sample evening through the same actions used by an active Flight. */
export async function sampleEvening(): Promise<{
  state: State;
  flight: FlightState;
  breakAssignments: Record<string, string>;
}> {
  let state = sampleState("planning");
  const clock = new SettableClock(at("15:00"));
  const times = [
    ["15:00", "15:30"],
    ["15:40", "16:10"],
    ["16:10", "16:40"],
    ["16:40", "17:10"],
    ["17:10", "17:30"],
  ] as const;
  for (const [i, assignment] of state.assignments.entries()) {
    const final = i === 4 ? 20 : 30;
    state = recordGuess(state, assignment.id, final, clock.now());
    state = recordTalon(
      state,
      assignment,
      {
        // Ratings whose scoring time matches the plan: 30 minutes, or 19 for the last.
        complexity: i === 4 ? 3 : 4,
        volume: i === 4 ? 2 : 3,
        reason: assignment.instructions.split(/[.!?]/)[0]!.slice(0, 160),
      },
      clock.now(),
    );
    state = recordFinal(state, assignment.id, final, clock.now());
  }
  const blocks: Block[] = state.assignments.map((assignment, i) => ({
    id: `sample-work-${i + 1}`,
    kind: "homework",
    assignmentId: assignment.id,
    start: at(times[i]![0]),
    end: at(times[i]![1]),
    locked: false,
    state: "planned",
  }));
  const plan: Flight = {
    roundId: "sample-evening",
    stopTime: at("19:30"),
    blocks,
    breaks: [{ id: "planned-rest", start: at("15:30"), plannedMinutes: 10 }],
  };
  if (checkPlan(plan, state.assignments, state.estimates, state.fixedEvents).length)
    throw new Error("Invalid sample plan");
  const confirmation = confirm(
    createFlightState(plan, state.fixedEvents, state.assignments, state.estimates, clock),
    clock,
  );
  if (!confirmation.confirmed) throw new Error("Sample Flight could not be confirmed");
  let flight = confirmation.state;
  for (let remaining = blocks.length; remaining > 0; remaining--) {
    const block = flight.flight.blocks
      .filter((b) => b.state === "planned" || b.state === "running")
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0]!;
    let current = flight.flight.blocks.find((b) => b.id === block.id)!;
    clock.set(Math.max(clock.now().getTime(), Date.parse(current.start)));
    flight = act(flight, { type: "tick" }, clock).state;
    if (block.id === blocks[1]!.id) {
      clock.move(10 * minute);
      flight = act(
        flight,
        {
          type: "break",
          id: "sample-unplanned",
          start: clock.now().toISOString(),
          minutes: 10,
          kind: "unplanned",
        },
        clock,
      ).state;
    }
    current = flight.flight.blocks.find((b) => b.id === block.id)!;
    clock.set(current.end);
    if (block.id === blocks[2]!.id) {
      flight = act(flight, { type: "more", blockId: block.id, minutes: 15 }, clock).state;
      current = flight.flight.blocks.find((b) => b.id === block.id)!;
      clock.set(current.end);
    }
    flight = act(flight, { type: "done", blockId: block.id }, clock).state;
    state.finishedWork.push({
      assignmentId: block.assignmentId!,
      reportedMinutes: minutesWorked(flight, block.id),
      doneAt: clock.now().toISOString(),
    });
  }
  clock.set(plan.stopTime);
  const offer = await makeQuiz(
    {
      flight: flight.flight,
      assignments: state.assignments,
      sources: state.sources,
      sampleQuestions: state.questions,
      finishedAssignmentIds: state.finishedWork.map((w) => w.assignmentId),
    },
    async () => [],
    clock,
  );
  if (!offer.questions.length) throw new Error("Sample quiz is unavailable");
  let attempt = startQuiz(plan.roundId, offer.questions);
  for (const [i, question] of offer.questions.entries())
    attempt = answerQuiz(
      attempt,
      i,
      i === 0 ? (question.rightChoice + 1) % 4 : question.rightChoice,
      clock,
    );
  state.quizAttempts.push(attempt);
  state.topics = recordResults(state.topics, attempt, state.sources, state.assignments);
  const topic = state.topics.find((t) => t.course === "Chemistry" && t.name === "titration");
  const review = topic && reviewFor(topic);
  if (!review) throw new Error("Sample review is unavailable");
  const tomorrow: Flight = {
    roundId: "sample-next-round",
    stopTime: "2026-12-22T08:00:00-05:00",
    blocks: [reviewBlock(review, "review-titration", "2026-12-21T15:30:00-05:00")],
    breaks: [],
  };
  state.flights = [flight.flight, tomorrow];
  return { state, flight, breakAssignments: { "sample-unplanned": blocks[1]!.assignmentId! } };
}
