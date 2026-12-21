import { describe, expect, test } from "bun:test";
import { sampleState } from "../../sample/index.ts";
import { SettableClock } from "../clock/index.ts";
import type { Assignment, Flight, Question, Source, Topic } from "../records/index.ts";
import {
  answerQuiz,
  assignmentQuestions,
  chooseSource,
  differentReviewQuestion,
  dueReviews,
  enoughText,
  learningCredit,
  makeQuiz,
  recordResults,
  reportWrongEverywhere,
  results,
  reviewBlock,
  reviewFor,
  skipQuiz,
  startQuiz,
  validQuestion,
  weakTopics,
} from "./index.ts";

const clock = new SettableClock("2026-12-22T12:00:00Z");
const sample = sampleState("planning");
const assignment = sample.assignments[0]!;
const source = sample.sources[0]!;
const q = sample.questions[0]!;
const flight: Flight = {
  roundId: "r",
  stopTime: "2026-12-22T10:00:00Z",
  breaks: [],
  blocks: [
    {
      id: "b",
      kind: "homework",
      assignmentId: assignment.id,
      start: "2026-12-22T09:00:00Z",
      end: "2026-12-22T10:00:00Z",
      locked: false,
      state: "done",
    },
  ],
};
const topic: Topic = {
  course: "Chemistry",
  name: "titration",
  history: [{ askedAt: "2026-12-20T12:00:00Z", correct: false }],
};

describe("sources and quiz", () => {
  test("prefers enough assignment text, then pasted notes, then attributed Wikipedia", () => {
    expect(enoughText("word ".repeat(149))).toBe(false);
    const short = { ...assignment, instructions: "short" };
    const pasted: Source = { ...source, id: "paste", kind: "pasted", text: "word ".repeat(150) };
    const wiki: Source = {
      ...pasted,
      id: "wiki",
      kind: "wikipedia",
      link: "https://en.wikipedia.org/wiki/Test",
      credit: "Wikipedia",
    };
    expect(chooseSource(assignment, [pasted, source])?.id).toBe(source.id);
    expect(chooseSource(short, [wiki, pasted])?.id).toBe("paste");
    expect(chooseSource(short, [wiki])?.id).toBe("wiki");
    expect(chooseSource(short, [{ ...wiki, credit: undefined }])).toBeUndefined();
  });
  test("rejects made up quotes, duplicate choices, two right answers, and assignment questions", () => {
    expect(validQuestion(q, source)).toBe(true);
    expect(validQuestion({ ...q, sourceSentence: "made up sentence" }, source)).toBe(false);
    expect(validQuestion({ ...q, choices: ["a", "A", "c", "d"] }, source)).toBe(false);
    expect(validQuestion({ ...q, rightChoices: [0, 1] }, source)).toBe(false);
    expect(validQuestion(q, source, [q.question])).toBe(false);
    expect(assignmentQuestions("Read this. What is it? Why now?")).toEqual([
      "What is it?",
      "Why now?",
    ]);
  });
  test("compares assignment questions and tasks by word-set overlap and checks labeled answers", () => {
    const candidate = { ...q, question: "How do plants convert sunlight into stored energy?" };
    expect(
      validQuestion(candidate, source, [], "How do plants convert sunlight into stored energy?"),
    ).toBe(false);
    expect(
      validQuestion(
        candidate,
        source,
        [],
        "Explain how plants convert sunlight into stored energy.",
      ),
    ).toBe(false);
    expect(
      validQuestion(candidate, source, [], "How do plants transport water through roots?"),
    ).toBe(true);
    expect(validQuestion(q, source, [], `Expected answer: ${q.choices[q.rightChoice]}.`)).toBe(
      false,
    );
    expect(validQuestion(q, source, [], "Correct answer: a different answer.")).toBe(true);
  });
  test("retries only missing questions, caps each assignment, and uses sample fallback", async () => {
    const calls: number[] = [];
    const offer = await makeQuiz(
      {
        flight,
        assignments: [assignment],
        sources: sample.sources,
        sampleQuestions: sample.questions,
        finishedAssignmentIds: [assignment.id],
      },
      async ({ count }) => {
        calls.push(count);
        return calls.length === 1
          ? [q, { ...q, id: "bad", sourceSentence: "fiction" }]
          : [sample.questions[1], sample.questions[2]];
      },
      clock,
    );
    expect(calls).toEqual([3, 2]);
    expect(offer.questions).toHaveLength(3);
    const offline = await makeQuiz(
      {
        flight,
        assignments: [assignment],
        sources: sample.sources,
        sampleQuestions: sample.questions,
        finishedAssignmentIds: [assignment.id],
      },
      async () => {
        throw new Error();
      },
      clock,
    );
    expect(offline.questions).toHaveLength(3);
    const real: Assignment = { ...assignment, source: "school" };
    expect(
      (
        await makeQuiz(
          {
            flight,
            assignments: [real],
            sources: sample.sources,
            sampleQuestions: sample.questions,
            finishedAssignmentIds: [real.id],
          },
          async () => [],
          clock,
        )
      ).questions,
    ).toEqual([]);
    const short = { ...real, instructions: "short" };
    expect(
      (
        await makeQuiz(
          {
            flight,
            assignments: [short],
            sources: [],
            sampleQuestions: [],
            finishedAssignmentIds: [short.id],
          },
          async () => [],
          clock,
        )
      ).notEnough,
    ).toEqual([short.id]);
    expect(
      (
        await makeQuiz(
          {
            flight,
            assignments: [real],
            sources: sample.sources,
            sampleQuestions: [],
            finishedAssignmentIds: [],
          },
          async () => [],
          clock,
        )
      ).questions,
    ).toEqual([]);
  });
  test("at most eight across finished assignments", async () => {
    const assignments = Array.from({ length: 4 }, (_, i) => ({ ...assignment, id: `a${i}` }));
    const sources = assignments.map((a) => ({ ...source, id: `s${a.id}`, assignmentId: a.id }));
    const blocks = assignments.map((a, i) => ({
      ...flight.blocks[0]!,
      id: `b${i}`,
      assignmentId: a.id,
    }));
    const offer = await makeQuiz(
      {
        flight: { ...flight, blocks },
        assignments,
        sources,
        sampleQuestions: [],
        finishedAssignmentIds: assignments.map((a) => a.id),
      },
      async ({ source: s, count }) =>
        Array.from({ length: count }, (_, i) => ({
          ...q,
          id: `${s.id}-${i}`,
          question: `Question ${s.id} ${i}`,
          sourceId: s.id,
        })),
      clock,
    );
    expect(offer.questions).toHaveLength(8);
  });
});
describe("attempts and reviews", () => {
  test("a dispute removes the attempt result, credit, topic and its scheduled review", () => {
    let attempt = answerQuiz(startQuiz("flight-a", [q]), 0, 1, clock);
    const topics = recordResults([], attempt, sample.sources, sample.assignments);
    const scheduled = reviewBlock(reviewFor(topics[0]!)!, "review", "2026-12-23T15:00:00Z");
    const other = {
      ...scheduled,
      id: "other",
      topic: "unrelated",
      learningReviewTopic: "unrelated",
    };
    const currentFlight = {
      ...flight,
      blocks: [scheduled, other],
      confirmedPlan: { blocks: [structuredClone(scheduled)], breaks: [] },
    };
    const updated = reportWrongEverywhere({
      attempt,
      questionId: q.id,
      topics,
      flights: [currentFlight],
      sources: sample.sources,
      assignments: sample.assignments,
    });
    attempt = updated.attempt;
    expect(attempt.questions).toEqual([]);
    expect(attempt.answers).toEqual([]);
    expect(results(attempt)).toBeUndefined();
    expect(learningCredit(attempt)).toBeUndefined();
    expect(updated.topics).toEqual([]);
    expect(dueReviews(updated.topics, clock)).toEqual([]);
    expect(updated.flights[0]!.blocks.map((b) => b.id)).toEqual(["other"]);
    expect(updated.flights[0]!.confirmedPlan).toEqual(currentFlight.confirmedPlan);
    expect(topics).toHaveLength(1);
  });
  test("a dispute recomputes a shared topic and preserves its earlier history", () => {
    const older = { ...topic, history: [{ askedAt: "2026-12-19T12:00:00Z", correct: true }] };
    let attempt = startQuiz("flight-b", [q, sample.questions[1]!]);
    attempt = answerQuiz(attempt, 0, 1, clock);
    attempt = answerQuiz(attempt, 1, sample.questions[1]!.rightChoice, clock);
    const topics = recordResults([older], attempt, sample.sources, sample.assignments);
    expect(topics[0]!.history.at(-1)!.correct).toBe(false);
    const updated = reportWrongEverywhere({
      attempt,
      questionId: q.id,
      topics,
      flights: [],
      sources: sample.sources,
      assignments: sample.assignments,
    });
    expect(updated.attempt.questions.map((x) => x.id)).toEqual(["chem-q2"]);
    expect(updated.topics[0]!.history.map((x) => x.correct)).toEqual([true, true]);
    expect(learningCredit(updated.attempt)).toBe(1);
    expect(reviewFor(updated.topics[0]!)).toBeUndefined();
  });
  test("a uniquely identifiable older result and review can be removed without provenance", () => {
    const attempt = answerQuiz(startQuiz("old-flight", [q]), 0, 1, clock);
    const topics: Topic[] = [
      {
        course: assignment.course,
        name: q.topic,
        history: [{ askedAt: attempt.takenAt!, correct: false }],
      },
    ];
    const legacyReview = {
      ...flight.blocks[0]!,
      kind: "review" as const,
      assignmentId: undefined,
      topic: q.topic,
      state: "planned" as const,
    };
    const changed = reportWrongEverywhere({
      attempt,
      questionId: q.id,
      topics,
      flights: [{ ...flight, blocks: [legacyReview] }],
      sources: sample.sources,
      assignments: sample.assignments,
    });
    expect(changed.topics).toEqual([]);
    expect(changed.flights[0]!.blocks).toEqual([]);
  });
  test("holds results until all answers, computes credit, and removes disputed results", () => {
    let attempt = startQuiz("r", [q, { ...sample.questions[3]! }]);
    attempt = answerQuiz(attempt, 0, q.rightChoice, clock);
    expect(results(attempt)).toBeUndefined();
    attempt = answerQuiz(attempt, 1, 0, clock);
    expect(results(attempt)?.map((r) => r.correct)).toEqual([true, false]);
    expect(learningCredit(attempt)).toBe(0.75);
    const disputed = reportWrongEverywhere({
      attempt,
      questionId: q.id,
      topics: [],
      flights: [],
      sources: sample.sources,
      assignments: sample.assignments,
    }).attempt;
    expect(learningCredit(disputed)).toBe(0.5);
    expect(learningCredit(skipQuiz("r", clock, [q]))).toBe(0);
    expect(learningCredit(skipQuiz("r", clock))).toBeUndefined();
    expect(recordResults([], disputed, sample.sources, sample.assignments)).toHaveLength(1);
  });
  test("schedules misses and correct answers, orders chosen class and limits classes", () => {
    expect(reviewFor(topic)).toMatchObject({
      dueAt: "2026-12-21T12:00:00.000Z",
      minutes: 10,
      askTeacher: false,
    });
    expect(
      reviewFor({
        ...topic,
        history: [...topic.history, { askedAt: "2026-12-21T12:00:00Z", correct: false }],
      }),
    ).toMatchObject({ minutes: 20, askTeacher: true });
    expect(
      reviewFor({ ...topic, history: [{ askedAt: "2026-12-20T12:00:00Z", correct: true }] }),
    ).toMatchObject({ dueAt: "2026-12-23T12:00:00.000Z" });
    const topics = [
      { ...topic, course: "History" },
      topic,
      { ...topic, name: "acids" },
      { ...topic, course: "Math" },
    ];
    expect(weakTopics(topics, ["Chemistry"])[0]?.course).toBe("Chemistry");
    const due = dueReviews(topics, clock, ["Chemistry"]);
    expect(due.map((r) => r.topic.course)).toEqual(["Chemistry", "History"]);
    expect(due[0]!.instruction).toContain("from memory");
    expect(reviewBlock(due[0]!, "id", "2026-12-22T15:00:00Z")).toMatchObject({
      kind: "review",
      locked: false,
      end: "2026-12-22T15:10:00.000Z",
    });
    expect(differentReviewQuestion(topic, sample.questions, q.id)?.id).toBe("chem-q2");
  });
});
