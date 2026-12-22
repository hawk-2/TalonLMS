import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SCORE_SETTINGS,
  defaultMinutes,
  difficulty,
  quizMultiplier,
  quizResults,
  scoreFlight,
  scoringMinutes,
  type ScoreContext,
  type ScoredWork,
} from "./index.ts";
import { reportWrongEverywhere } from "../learning/index.ts";
import type { Assignment, Question, QuizAttempt, Source } from "../records/index.ts";

// Starter curve at D = 5: 5 * 5^1.4 = 47.59. The guard band is 31.89 to 71.39.
const STARTER_5 = 47.59134846789696;

describe("difficulty (1)", () => {
  test("weights complexity 0.6 and volume 0.4, rounded to one decimal", () => {
    expect(difficulty(5, 5)).toBe(5);
    expect(difficulty(7, 3)).toBe(5.4); // 4.2 + 1.2
    expect(difficulty(1, 2)).toBe(1.4); // 0.6 + 0.8
    expect(difficulty(1, 1)).toBe(1);
    expect(difficulty(10, 10)).toBe(10);
    expect(difficulty(8, 3)).toBe(6); // 4.8 + 1.2
  });
  test("rejects ratings outside 1 to 10 and non-numbers instead of clamping", () => {
    for (const [c, v] of [
      [0, 5],
      [5, 11],
      [Number.NaN, 5],
      [5, Number.POSITIVE_INFINITY],
      [0.99, 5],
    ] as const)
      expect(() => difficulty(c, v)).toThrow(RangeError);
  });
});

describe("starter curve (2)", () => {
  test("matches the document's table", () => {
    expect(defaultMinutes(2)).toBeCloseTo(13.2, 1);
    expect(defaultMinutes(5)).toBeCloseTo(47.6, 1);
    expect(defaultMinutes(8)).toBeCloseTo(91.9, 1);
    expect(defaultMinutes(10)).toBeCloseTo(125.6, 1);
  });
  test("rejects difficulty outside 1 to 10", () => {
    expect(() => defaultMinutes(0.5)).toThrow(RangeError);
    expect(() => defaultMinutes(10.1)).toThrow(RangeError);
    expect(() => defaultMinutes(Number.NaN)).toThrow(RangeError);
  });
});

describe("predicted minutes (3)", () => {
  const at5 = (...minutes: number[]) => minutes.map((m) => ({ difficulty: 5, taskMinutes: m }));
  test("no history is the starter curve", () => {
    expect(scoringMinutes(5, [])).toBe(STARTER_5);
  });
  test("one data point blends from the first assignment at n/(n+5)", () => {
    // Personal curve through (5, 30) keeps exponent 1.4, so T_personal(5) = 30.
    // T-hat = (1 * 30 + 5 * 47.59) / 6 = 44.66.
    expect(scoringMinutes(5, at5(30))).toBeCloseTo(44.6595, 3);
  });
  test("all history at one difficulty fits only the base", () => {
    // Geometric mean of 40 and 50 is 44.72. T-hat = (2 * 44.72 + 5 * 47.59) / 7 = 46.77.
    expect(scoringMinutes(5, at5(40, 50))).toBeCloseTo(46.7714, 3);
    // The same data read at D = 8 scales with the starter exponent: base 44.72 / 5^1.4.
    const base = 44.721359549995796 / 5 ** 1.4;
    const personal8 = base * 8 ** 1.4;
    const starter8 = defaultMinutes(8);
    expect(scoringMinutes(8, at5(40, 50))).toBeCloseTo((2 * personal8 + 5 * starter8) / 7, 6);
  });
  test("fits a slope across difficulties", () => {
    // (2, 10) and (8, 100): slope ln10/ln4 = 1.661, T_personal(5) = 45.81.
    // T-hat = (2 * 45.81 + 5 * 47.59) / 7 = 47.08.
    const history = [
      { difficulty: 2, taskMinutes: 10 },
      { difficulty: 8, taskMinutes: 100 },
    ];
    expect(scoringMinutes(5, history)).toBeCloseTo(47.0825, 3);
  });
  test("holds the exponent between 0.5 and 2.5", () => {
    // Raw slope 3.32 would give T_personal(5) = 104.9. Held to 2.5 it is 87.35.
    // T-hat = (2 * 87.35 + 5 * 47.59) / 7 = 58.95.
    expect(
      scoringMinutes(5, [
        { difficulty: 2, taskMinutes: 5 },
        { difficulty: 8, taskMinutes: 500 },
      ]),
    ).toBeCloseTo(58.9499, 3);
    // Raw slope -1.66 is held to 0.5: T_personal(5) = 35.36, T-hat = 44.10.
    expect(
      scoringMinutes(5, [
        { difficulty: 2, taskMinutes: 100 },
        { difficulty: 8, taskMinutes: 10 },
      ]),
    ).toBeCloseTo(44.0953, 3);
  });
  test("holds the base between 0.5 and 60 minutes, then the guard band", () => {
    // Base 105 is held to 60, so T_personal(5) = 571. T-hat is held to 1.5 x 47.59 = 71.39.
    expect(scoringMinutes(5, Array(4).fill(at5(1000)[0]))).toBeCloseTo(1.5 * STARTER_5);
    expect(scoringMinutes(5, at5(...Array(5).fill(1000)))).toBeCloseTo(1.5 * STARTER_5);
    // Base 0.0001 is held to 0.5, so T_personal(5) = 4.76 and T-hat = 26.2, held to 0.67 x 47.59.
    expect(scoringMinutes(5, at5(...Array(5).fill(0.01)))).toBeCloseTo(0.67 * STARTER_5);
  });
  test("a long record of slow work cannot push targets past 1.5x the starter curve", () => {
    expect(scoringMinutes(5, at5(...Array(60).fill(500)))).toBeCloseTo(1.5 * STARTER_5);
  });
  test("leaves out sessions with no work time or no difficulty", () => {
    const bad = [
      { difficulty: 5, taskMinutes: 0 },
      { difficulty: 5, taskMinutes: -10 },
      { difficulty: 5, taskMinutes: Number.NaN },
      { difficulty: 0, taskMinutes: 30 },
      { difficulty: Number.NaN, taskMinutes: 30 },
    ];
    expect(scoringMinutes(5, bad)).toBe(STARTER_5);
    expect(scoringMinutes(5, [...bad, ...at5(30)])).toBeCloseTo(44.6595, 3);
  });
  test("rejects a difficulty outside 1 to 10", () => {
    expect(() => scoringMinutes(0, [])).toThrow(RangeError);
  });
});

// Three assignments at D = 5. T-hat is 45, 45 and 60 minutes, so D_avg = (15 + 15) / 6 = 5 and every
// score starts from T-hat * 1.25. On time with no breaks, that gives 1250.
const base = (): ScoredWork[] =>
  [45, 45, 60].map((n, i) => ({
    assignmentId: String(i),
    expectedMinutes: n,
    difficulty: 5,
    workMinutes: n,
    unplannedBreakMinutes: 0,
    unplannedBreakCount: 0,
    finished: true,
  }));
const rating = (w: ScoredWork[], context: ScoreContext = {}) =>
  Math.round(scoreFlight(w, context).rating!);
const cases: [string, (w: ScoredWork[]) => void, number, number][] = [
  // [name, change, rating, rating when skipped work counts as zero]
  ["on time", () => {}, 1250, 1250],
  [
    // Assignment 0 takes 60 against 45: pace 2 - 60/45 = 0.667, score 56.25 * 0.667 = 37.5.
    // (37.5 + 56.25 + 75) / 150 = 1.125.
    "one 15 over",
    (w) => {
      w[0]!.workMinutes += 15;
    },
    1125,
    1125,
  ],
  [
    // Paces 0.667, 0.667 and 2 - 75/60 = 0.75: (37.5 + 37.5 + 56.25) / 150 = 0.875.
    "all 15 over",
    (w) => {
      w.forEach((x) => (x.workMinutes += 15));
    },
    875,
    875,
  ],
  [
    // Focus 0.9. Leaderboard time 45 + 10 + 2 = 57, pace 2 - 57/45 = 0.7333.
    // 56.25 * 0.9 * 0.7333 = 37.125. (37.125 + 56.25 + 75) / 150 = 1.1225.
    "one unplanned break",
    (w) => {
      w[0]!.unplannedBreakMinutes = 10;
      w[0]!.unplannedBreakCount = 1;
    },
    1123,
    1123,
  ],
  [
    // Two 5-minute breaks: focus 0.8, leaderboard time 45 + 10 + 4 = 59, pace 2 - 59/45 = 0.6889.
    // 56.25 * 0.8 * 0.6889 = 31. (31 + 56.25 + 75) / 150 = 1.0817.
    "two unplanned breaks",
    (w) => {
      w[0]!.unplannedBreakMinutes = 10;
      w[0]!.unplannedBreakCount = 2;
    },
    1082,
    1082,
  ],
  [
    // Half the predicted time: pace 1.5 for all, so 1250 * 1.5.
    "half time",
    (w) => {
      w.forEach((x) => (x.workMinutes /= 2));
    },
    1875,
    1875,
  ],
  [
    // One minute for 45: pace 2 - 1/45 is held to 1.5. (84.375 + 56.25 + 75) / 150 = 1.4375.
    "done after one minute",
    (w) => {
      w[0]!.workMinutes = 1;
    },
    1438,
    1438,
  ],
  [
    // The skipped one leaves both sums: scores 56.25 + 75 = 131.25 over 45 + 60 = 105 minutes
    // is 1250, and D_avg = (15 + 10) / 5 = 5 still. Counted as zero it stays in the minutes:
    // 131.25 / 150 = 0.875.
    "one not started",
    (w) => {
      w[0]!.finished = false;
      w[0]!.workMinutes = 0;
    },
    1250,
    875,
  ],
];
describe("evening examples (6, 10)", () => {
  test.each(cases)("%s", (_name, mutate, expected) => {
    const w = base();
    mutate(w);
    expect(rating(w)).toBe(expected);
  });
  test("only skippedWorkCountsZero changes the ratings, and only for unfinished work", () => {
    const counted = cases.map(([, mutate]) => {
      const w = base();
      mutate(w);
      return rating(w, { settings: { skippedWorkCountsZero: true } });
    });
    expect(counted).toEqual(cases.map(([, , , zero]) => zero));
    expect(DEFAULT_SCORE_SETTINGS).toEqual({ skippedWorkCountsZero: false });
    expect(Object.keys(DEFAULT_SCORE_SETTINGS)).toEqual(["skippedWorkCountsZero"]);
  });
  test("the quiz does not change the rating without quiz results", () => {
    expect(rating(base(), { attempt: undefined })).toBe(1250);
  });
});

describe("assignment score (6)", () => {
  const one = (change: Partial<ScoredWork> = {}, context: ScoreContext = {}) =>
    scoreFlight(
      [
        {
          assignmentId: "a",
          expectedMinutes: 60,
          difficulty: 5,
          workMinutes: 60,
          unplannedBreakMinutes: 0,
          unplannedBreakCount: 0,
          finished: true,
          ...change,
        },
      ],
      context,
    );
  test("focus drops 0.1 per unplanned break and floors at 0.4 from the sixth", () => {
    const focus = (n: number) => one({ unplannedBreakCount: n }).assignments[0]!.focus;
    expect([0, 1, 2, 3, 4, 5].map(focus)).toEqual([1, 0.9, 0.8, 0.7, 0.6, 0.5]);
    expect(focus(6)).toBeCloseTo(0.4);
    expect(focus(7)).toBe(0.4);
    expect(focus(40)).toBe(0.4);
  });
  test("pace is 1 on time, 1.5 at half the time and 0.5 at 1.5x the time or more", () => {
    const pace = (minutes: number) => one({ workMinutes: minutes }).assignments[0]!.pace;
    expect(pace(60)).toBe(1);
    expect(pace(30)).toBe(1.5);
    expect(pace(5)).toBe(1.5);
    expect(pace(0)).toBe(1.5);
    expect(pace(90)).toBe(0.5);
    expect(pace(600)).toBe(0.5);
    expect(pace(75)).toBeCloseTo(0.75);
  });
  test("unplanned break minutes and the 2-minute unlock charge both count against pace", () => {
    // 60 + 6 + 2 * 2 = 70 against 60: pace 2 - 70/60 = 0.8333.
    expect(
      one({ unplannedBreakMinutes: 6, unplannedBreakCount: 2 }).assignments[0]!.pace,
    ).toBeCloseTo(0.8333, 4);
  });
  test("D_avg is smoothed with three imaginary assignments at difficulty 5", () => {
    // A single D = 9 assignment: D_avg = (15 + 9) / 4 = 6. Bonus 1 + 0.25 * 9 / 6 = 1.375.
    const solo = one({ difficulty: 9 });
    expect(solo.averageDifficulty).toBe(6);
    expect(solo.rating).toBeCloseTo(1375, 6);
  });
  test("D_avg covers earlier finished assignments too", () => {
    // Two earlier assignments at D = 5: D_avg = (15 + 10 + 9) / 6 = 5.667.
    // Bonus 1 + 0.25 * 9 / 5.667 = 1.39706.
    const result = one({ difficulty: 9 }, { priorDifficulties: [5, 5] });
    expect(result.averageDifficulty).toBeCloseTo(34 / 6, 10);
    expect(result.rating).toBeCloseTo(1397.0588, 3);
  });
  test("D_avg ignores tonight's skipped work", () => {
    const result = scoreFlight([
      { ...base()[0]!, difficulty: 9, finished: true },
      { ...base()[1]!, difficulty: 1, finished: false },
    ]);
    expect(result.averageDifficulty).toBe(6);
  });
  test("with nothing finished D_avg is the imaginary 5", () => {
    expect(scoreFlight([]).averageDifficulty).toBe(5);
  });
  test("an evening with no finished work has no rating, not zero", () => {
    const skipped = base().map((w) => ({ ...w, finished: false }));
    expect(scoreFlight(skipped).rating).toBeNull();
    expect(scoreFlight([]).rating).toBeNull();
    expect(scoreFlight(skipped, { settings: { skippedWorkCountsZero: true } }).rating).toBe(0);
  });
  test("rejects inputs that would make the math meaningless", () => {
    for (const change of [
      { expectedMinutes: 0 },
      { expectedMinutes: -5 },
      { expectedMinutes: Number.NaN },
      { difficulty: 0 },
      { workMinutes: -1 },
      { workMinutes: Number.POSITIVE_INFINITY },
      { unplannedBreakMinutes: -1 },
      { unplannedBreakCount: 1.5 },
      { unplannedBreakCount: -1 },
    ])
      expect(() => one(change)).toThrow(RangeError);
    expect(() => one({}, { priorDifficulties: [5, 0] })).toThrow(RangeError);
    expect(() => one({}, { priorDifficulties: [Number.NaN] })).toThrow(RangeError);
  });
});

describe("quiz multiplier (9)", () => {
  test("is max(0.85, 0.775 + 0.375 Q) from three counted questions", () => {
    const m = (correct: number, counted: number) => quizMultiplier({ correct, counted });
    expect(m(5, 5)).toBeCloseTo(1.15); // Q 1
    expect(m(4, 5)).toBeCloseTo(1.075); // Q 0.8
    expect(m(3, 5)).toBeCloseTo(1.0); // Q 0.6
    expect(m(2, 5)).toBeCloseTo(0.925); // Q 0.4
    expect(m(1, 5)).toBeCloseTo(0.85); // 0.775 + 0.075 = 0.85
    expect(m(0, 5)).toBe(0.85); // 0.775, held to the 0.85 floor
    expect(m(1, 3)).toBeCloseTo(0.9); // 0.775 + 0.125
    expect(m(3, 3)).toBeCloseTo(1.15);
    expect(m(8, 8)).toBeCloseTo(1.15);
  });
  test("is 1.0 with fewer than 3 counted questions or no quiz", () => {
    expect(quizMultiplier({ correct: 2, counted: 2 })).toBe(1);
    expect(quizMultiplier({ correct: 0, counted: 2 })).toBe(1);
    expect(quizMultiplier({ correct: 0, counted: 1 })).toBe(1);
    expect(quizMultiplier({ correct: 0, counted: 0 })).toBe(1);
    expect(quizMultiplier(undefined)).toBe(1);
  });
  test("rejects counts that can't happen", () => {
    expect(() => quizMultiplier({ correct: 4, counted: 3 })).toThrow(RangeError);
    expect(() => quizMultiplier({ correct: -1, counted: 3 })).toThrow(RangeError);
  });
});

describe("quiz results and which assignments they multiply", () => {
  const question = (id: string, sourceId: string, rightChoice = 0): Question => ({
    id,
    topic: "t",
    sourceId,
    sourceSentence: "A.",
    question: `Q ${id}?`,
    choices: ["a", "b", "c", "d"],
    rightChoice,
    explanation: "A.",
  });
  const attemptOf = (
    questions: Question[],
    answers: (number | null)[],
    change: Partial<QuizAttempt> = {},
  ): QuizAttempt => ({
    flightId: "f",
    questions,
    answers,
    takenAt: "2026-12-20T20:00:00Z",
    skipped: false,
    ...change,
  });
  const courseOf = (q: Question) => (q.sourceId === "chem" ? "Chemistry" : "History");
  // Five Chemistry questions, four right: Q = 0.8, M_quiz = 1.075.
  const five = attemptOf(
    ["1", "2", "3", "4", "5"].map((id) => question(id, "chem")),
    [0, 0, 0, 0, 1],
  );
  const chemWork = (): ScoredWork[] => base().map((w) => ({ ...w, course: "Chemistry" }));

  test("counts correct and counted answers per course", () => {
    expect(quizResults(five, courseOf)).toEqual([{ course: "Chemistry", correct: 4, counted: 5 }]);
    const mixed = attemptOf(
      [question("1", "chem"), question("2", "hist"), question("3", "chem")],
      [0, 1, 0],
    );
    expect(quizResults(mixed, courseOf)).toEqual([
      { course: "Chemistry", correct: 2, counted: 2 },
      { course: "History", correct: 0, counted: 1 },
    ]);
  });
  test("multiplies tonight's scores in the quiz's course and leaves other courses at 1.0", () => {
    // Every assignment in Chemistry: 1250 * 1.075 = 1343.75.
    expect(
      scoreFlight(chemWork(), { attempt: five, courseOfQuestion: courseOf }).rating,
    ).toBeCloseTo(1343.75, 6);
    // Assignment 2 is History: (56.25 * 1.075 * 2 + 75) / 150 = 1.30625.
    const split = chemWork();
    split[2]!.course = "History";
    const result = scoreFlight(split, { attempt: five, courseOfQuestion: courseOf });
    expect(result.rating).toBeCloseTo(1306.25, 6);
    expect(result.assignments[0]!.quiz).toBeCloseTo(1.075, 10);
    expect(result.assignments[2]!.quiz).toBe(1);
  });
  test("work with no course gets 1.0", () => {
    const result = scoreFlight(base(), { attempt: five, courseOfQuestion: courseOf });
    expect(result.rating).toBe(1250);
  });
  test("a quiz with no course resolver cannot change a score", () => {
    expect(scoreFlight(chemWork(), { attempt: five }).rating).toBe(1250);
  });
  test("a poor quiz scores below skipping it, as the spec is written", () => {
    // Two right of five: Q 0.4, M_quiz 0.925. Skipping gives exactly 1.0.
    const poor = attemptOf(five.questions, [0, 0, 1, 1, 1]);
    const taken = scoreFlight(chemWork(), { attempt: poor, courseOfQuestion: courseOf }).rating!;
    const skipped = scoreFlight(chemWork(), {
      attempt: attemptOf(five.questions, [null, null, null, null, null], {
        skipped: true,
        takenAt: undefined,
      }),
      courseOfQuestion: courseOf,
    }).rating!;
    expect(taken).toBeCloseTo(1250 * 0.925, 6);
    expect(skipped).toBe(1250);
  });
  test("a skipped, unfinished or empty attempt is unavailable", () => {
    expect(
      quizResults(attemptOf(five.questions, five.answers, { skipped: true }), courseOf),
    ).toEqual([]);
    expect(
      quizResults(attemptOf(five.questions, five.answers, { takenAt: undefined }), courseOf),
    ).toEqual([]);
    expect(quizResults(attemptOf([], []), courseOf)).toEqual([]);
    expect(quizResults(undefined, courseOf)).toEqual([]);
  });
  test("unanswered questions and questions of unknown courses are not counted", () => {
    const attempt = attemptOf(
      [question("1", "chem"), question("2", "chem"), question("3", "unknown")],
      [0, null, 0],
    );
    const known = (q: Question) => (q.sourceId === "unknown" ? undefined : "Chemistry");
    expect(quizResults(attempt, known)).toEqual([{ course: "Chemistry", correct: 1, counted: 1 }]);
  });
  test("fewer than 3 counted questions leave the score alone", () => {
    const short = attemptOf(five.questions.slice(0, 2), [0, 0]);
    expect(scoreFlight(chemWork(), { attempt: short, courseOfQuestion: courseOf }).rating).toBe(
      1250,
    );
  });

  describe("disputed questions are removed from both counts", () => {
    const assignments: Assignment[] = [
      {
        id: "chem-1",
        title: "Reading",
        course: "Chemistry",
        type: "reading",
        dueAt: "2026-12-21T12:00:00Z",
        instructions: "Read.",
        schoolStatus: "open",
        source: "own",
      },
    ];
    const sources: Source[] = [
      { id: "chem", assignmentId: "chem-1", kind: "assignment", text: "A." },
    ];
    const dispute = (attempt: QuizAttempt, ...ids: string[]) =>
      ids.reduce(
        (current, questionId) =>
          reportWrongEverywhere({
            attempt: current,
            questionId,
            topics: [],
            flights: [],
            sources,
            assignments,
          }).attempt,
        attempt,
      );
    // Three right and two wrong: Q 0.6, M_quiz 1.0.
    const threeOfFive = attemptOf(five.questions, [0, 0, 0, 1, 1]);
    const multiplier = (attempt: QuizAttempt) =>
      scoreFlight(chemWork(), { attempt, courseOfQuestion: courseOf }).assignments[0]!.quiz;
    test("disputing the missed questions raises Q", () => {
      expect(multiplier(threeOfFive)).toBeCloseTo(1.0);
      // Two wrong questions removed: 3 of 3, Q = 1, M_quiz 1.15.
      expect(multiplier(dispute(threeOfFive, "4", "5"))).toBeCloseTo(1.15);
      // One removed: 3 of 4, Q 0.75, M_quiz 0.775 + 0.28125 = 1.05625.
      expect(multiplier(dispute(threeOfFive, "4"))).toBeCloseTo(1.05625);
    });
    test("disputing a right answer lowers Q", () => {
      // Remove one correct: 2 of 4, Q 0.5, M_quiz 0.9625.
      expect(multiplier(dispute(threeOfFive, "1"))).toBeCloseTo(0.9625);
    });
    test("disputing down to two counted questions makes the quiz unavailable", () => {
      // Two right of five is 0.925. Removing the three wrong ones leaves 2 counted questions.
      const poor = attemptOf(five.questions, [1, 1, 1, 0, 0]);
      expect(multiplier(poor)).toBeCloseTo(0.925);
      expect(multiplier(dispute(poor, "1", "2", "3"))).toBe(1);
    });
  });
});
