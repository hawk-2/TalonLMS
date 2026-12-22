import { describe, expect, test } from "bun:test";
import { readState, type Assignment, type State } from "../records/index.ts";
import { SettableClock } from "../clock/index.ts";
import {
  difficulty,
  estimateView,
  expectedMinutes,
  FIXED_MINUTES,
  historyFactor,
  httpRater,
  kindOf,
  median,
  prepareTalon,
  needsRating,
  rangeOf,
  readRating,
  recordFinal,
  similarWork,
  talonNumber,
  thinInstructions,
  validReason,
  type Rating,
  type Rater,
} from "./index.ts";

const assignment = (change: Partial<Assignment> = {}): Assignment => ({
  id: "a1",
  title: "Titration reading",
  course: "Chemistry",
  type: "reading",
  dueAt: "2026-12-21T09:00:00-05:00",
  instructions:
    "Read the chapter on titration and answer the six questions at the end. Show the calculation for each one.",
  schoolStatus: "assigned",
  source: "sample",
  ...change,
});
const rating = (change: Partial<Rating> = {}): Rating => ({
  complexity: 5,
  volume: 4,
  reason: "Six questions at the end of the titration chapter.",
  ...change,
});
const now = new Date("2026-12-20T15:05:00-05:00");
const finished = (
  id: string,
  type: string,
  reportedMinutes: number,
  extra: Partial<State> = {},
) => ({
  assignmentId: id,
  assignment: assignment({ id, title: id, type, instructions: "Some earlier work." }),
  reportedMinutes,
  doneAt: "2026-12-01T19:00:00-05:00",
});
const empty = () => readState({ finishedWork: [] });

describe("formula", () => {
  test("difficulty is 0.6 x complexity + 0.4 x volume and time is 5 x D^1.4", () => {
    expect(difficulty(10, 1)).toBeCloseTo(6.4);
    expect(expectedMinutes(10, 1)).toBeCloseTo(5 * Math.pow(6.4, 1.4));
    expect(expectedMinutes(1, 1)).toBeCloseTo(5);
    expect(expectedMinutes(10, 10)).toBeCloseTo(5 * Math.pow(10, 1.4));
  });
  test("a rating outside 1 to 10, or not a whole number, is unusable", () => {
    expect(readRating(rating(), assignment())).toEqual(rating());
    for (const bad of [
      { complexity: 0, volume: 4 },
      { complexity: 5, volume: 11 },
      { complexity: 4.5, volume: 4 },
      { complexity: "5", volume: 4 },
    ])
      expect(readRating({ ...rating(), ...bad }, assignment())).toBeNull();
    expect(readRating(null, assignment())).toBeNull();
    expect(readRating([5, 4], assignment())).toBeNull();
  });
  test("the reason is one sentence that quotes or names something in the instructions", () => {
    expect(validReason("Six questions at the end of the titration chapter.", assignment())).toBe(
      true,
    );
    expect(validReason("Answer the six questions. Then check them.", assignment())).toBe(false);
    expect(validReason("A lengthy paper.", assignment())).toBe(false);
    expect(validReason("", assignment())).toBe(false);
    expect(validReason(42, assignment())).toBe(false);
    expect(readRating(rating({ reason: "A lengthy paper." }), assignment())).toBeNull();
  });
});

describe("Talon's number", () => {
  const base = empty();
  test("comes from the ratings through the formula, and the score keeps T on its own", async () => {
    const state = await prepareTalon(
      base,
      assignment(),
      async () => rating({ complexity: 6, volume: 5 }),
      () => now,
    );
    const t = expectedMinutes(6, 5);
    const view = estimateView(state, "a1").talon!;
    expect(view.scoreMinutes).toBeCloseTo(t);
    expect(view.talonMinutes).toBe(Math.round(t));
    expect(view.shownMinutes).toBe(5 * Math.round(t / 5));
    expect(view).toMatchObject({
      rough: false,
      thin: false,
      similarCount: 0,
      complexity: 6,
      volume: 5,
    });
    expect(view.reason).toBe(rating().reason);
    expect(state.estimates[0]).toMatchObject({
      assignmentId: "a1",
      talonSetAt: now.toISOString(),
    });
  });
  test("is asked for once, and needs no guess", async () => {
    let calls = 0;
    const rater = async () => (calls++, rating());
    const first = await prepareTalon(base, assignment(), rater, () => now);
    await prepareTalon(first, assignment(), rater, () => now);
    expect(calls).toBe(1);
  });
  test("a rough number is asked about again once a model answers", async () => {
    const rough = await prepareTalon(
      base,
      assignment(),
      async () => null,
      () => now,
    );
    expect(estimateView(rough, "a1").talon?.rough).toBe(true);
    // Still no model: nothing to ask, and the rough number stays.
    expect(await prepareTalon(rough, assignment(), undefined, () => now)).toBe(rough);
    // A model that fails again keeps the stored number as it was.
    expect(
      await prepareTalon(
        rough,
        assignment(),
        async () => null,
        () => now,
      ),
    ).toBe(rough);
    const rated = await prepareTalon(
      rough,
      assignment(),
      async () => rating(),
      () => now,
    );
    expect(estimateView(rated, "a1").talon).toMatchObject({ rough: false, complexity: 5 });
  });
  test("a rough number the student already changed is left alone", async () => {
    const rough = await prepareTalon(base, assignment(), undefined, () => now);
    const changed = recordFinal(rough, "a1", 50, now);
    let calls = 0;
    await prepareTalon(
      changed,
      assignment(),
      async () => (calls++, rating()),
      () => now,
    );
    expect(calls).toBe(0);
    expect(needsRating(changed, "a1", true)).toBe(false);
  });
  test("a rating that arrives late is still stored once, with the time it arrived", async () => {
    const clock = new SettableClock(now);
    let release!: (value: Rating | null) => void;
    const pending = prepareTalon(
      base,
      assignment(),
      () => new Promise((resolve) => (release = resolve)),
      () => clock.now(),
    );
    clock.move(2_000);
    release(rating());
    const state = await pending;
    expect(state.estimates[0]?.talonSetAt).toBe(new Date(now.getTime() + 2_000).toISOString());
  });
  test("with no key, a failed call or an unusable reply, uses the fixed estimate by kind of work and says it is rough", async () => {
    const raters: (Rater | undefined)[] = [
      undefined,
      async () => null,
      async () => {
        throw new Error("offline");
      },
      async () => rating({ complexity: 11 }),
      async () => ({ complexity: 5 }) as unknown as Rating,
      async () => rating({ reason: "A lengthy paper." }),
    ];
    for (const rater of raters) {
      const state = await prepareTalon(base, assignment(), rater, () => now);
      const view = estimateView(state, "a1").talon!;
      expect(view).toMatchObject({
        rough: true,
        talonMinutes: 30,
        shownMinutes: 30,
        complexity: null,
      });
      expect(view.reason).toBe("Rough estimate: the usual time for a reading.");
    }
    expect(FIXED_MINUTES.reading).toBe(30);
  });
  test("each kind of work has its own fixed estimate", () => {
    expect(
      talonNumber(assignment({ type: "lab report", title: "Acid-base lab" }), null, base)
        .talonMinutes,
    ).toBe(60);
    expect(
      talonNumber(assignment({ type: "practice", title: "Quadratic methods" }), null, base)
        .talonMinutes,
    ).toBe(40);
    expect(talonNumber(assignment({ type: "writing" }), null, base).talonMinutes).toBe(35);
    expect(
      talonNumber(assignment({ type: "other", title: "Bring supplies" }), null, base).talonMinutes,
    ).toBe(40);
  });
});

describe("range", () => {
  const base = empty();
  test("thin instructions give a wider range and say so", () => {
    const thin = talonNumber(assignment({ instructions: "Read chapter 4." }), rating(), base);
    const full = talonNumber(assignment(), rating(), base);
    expect(thin.thin).toBe(true);
    expect(thin.rangeNote).toContain("range is wider");
    expect(thin.range[1] - thin.range[0]).toBeGreaterThan((full.range[1] - full.range[0]) * 1.5);
    expect(full.thin).toBe(false);
    expect(thinInstructions("Do every problem.")).toBe(true);
  });
  test("a rough estimate has a wider range than a rated one", () => {
    expect(rangeOf(40, true, false)[1] - rangeOf(40, true, false)[0]).toBeGreaterThan(
      rangeOf(40, false, false)[1] - rangeOf(40, false, false)[0],
    );
  });
});

describe("similar past work", () => {
  const lab = assignment({ id: "new", type: "lab report", title: "Acid-base lab" });
  const past = (
    list: { id: string; type: string; minutes: number }[],
    estimates: State["estimates"] = [],
  ) =>
    readState({
      finishedWork: list.map((item) => ({
        ...finished(item.id, item.type, item.minutes),
        doneAt: `2026-12-${String(28 - list.findIndex((x) => x.id === item.id)).padStart(2, "0")}T19:00:00-05:00`,
      })),
      estimates,
    });
  test("matches finished work by kind, across courses", () => {
    const state = past([
      { id: "bio", type: "lab report", minutes: 70 },
      { id: "essay", type: "writing", minutes: 20 },
      { id: "phys", type: "Lab: pendulums", minutes: 55 },
      { id: "quiz", type: "quiz", minutes: 10 },
    ]);
    // Newest finished first.
    expect(similarWork(lab, state).map((m) => m.assignmentId)).toEqual(["bio", "phys"]);
    expect(kindOf("Lab: pendulums")).toBe("lab report");
    expect(kindOf("quiz")).toBe("other");
  });
  test("one reliable, close match shifts by at most 15 percent", () => {
    const one = (minutes: number) =>
      similarWork(lab, past([{ id: "bio", type: "lab report", minutes }]));
    expect(historyFactor(one(66).map((m) => m.ratio))).toEqual({ factor: 1.1, used: 1 });
    expect(historyFactor(one(75).map((m) => m.ratio))).toEqual({ factor: 1.15, used: 1 });
    expect(historyFactor(one(78).map((m) => m.ratio))).toEqual({ factor: 1.15, used: 1 });
    expect(historyFactor(one(45).map((m) => m.ratio))).toEqual({ factor: 0.85, used: 1 });
    expect(historyFactor(one(150).map((m) => m.ratio))).toEqual({ factor: 1, used: 0 });
    expect(historyFactor(one(36).map((m) => m.ratio))).toEqual({ factor: 1, used: 0 });
    const number = talonNumber(
      lab,
      rating(),
      past([{ id: "bio", type: "lab report", minutes: 120 }]),
    );
    expect(number.shownMinutes).toBe(5 * Math.round(number.talonMinutes / 5));
    expect(number.similarCount).toBe(0);
  });
  test("two matches still move it by at most 15 percent", () => {
    const two = similarWork(
      lab,
      past([
        { id: "a", type: "lab report", minutes: 78 },
        { id: "b", type: "lab report", minutes: 70 },
      ]),
    ).map((m) => m.ratio);
    expect(historyFactor(two)).toEqual({ factor: 1.15, used: 2 });
  });
  test("with three or more, the median error is used, and it says how many", () => {
    const three = past([
      { id: "a", type: "lab report", minutes: 72 },
      { id: "b", type: "lab report", minutes: 54 },
      { id: "c", type: "lab report", minutes: 180 },
    ]);
    expect(median([1.2, 0.9, 3])).toBe(1.2);
    const number = talonNumber(lab, rating(), three);
    expect(number.similarCount).toBe(3);
    expect(number.shownMinutes).toBe(5 * Math.round((number.talonMinutes * 1.2) / 5));
    expect(historyFactor([0.5, 0.6, 0.7, 1.9]).factor).toBe(0.67);
    expect(historyFactor([3, 3.5, 3.8]).factor).toBe(1.5);
  });
  test("work without a reported time, or of another kind, is not used", () => {
    const state = past([{ id: "bio", type: "lab report", minutes: 60 }]);
    state.finishedWork[0]!.reportedMinutes = undefined;
    expect(similarWork(lab, state)).toEqual([]);
  });
});

describe("final number", () => {
  test("is stored apart from Talon's number, each with its own time", async () => {
    const clock = new SettableClock(now);
    clock.move(60_000);
    const talon = await prepareTalon(
      empty(),
      assignment(),
      async () => rating(),
      () => clock.now(),
    );
    clock.move(60_000);
    const final = recordFinal(talon, "a1", 50, clock.now());
    expect(final.estimates[0]).toMatchObject({
      talonSetAt: "2026-12-20T20:06:00.000Z",
      finalMinutes: 50,
      finalSetAt: "2026-12-20T20:07:00.000Z",
    });
    expect(estimateView(final, "a1")).toMatchObject({ finalMinutes: 50 });
    expect(estimateView(final, "a1").talon?.talonMinutes).not.toBe(50);
  });
  test("needs Talon's number first, and is checked", async () => {
    expect(recordFinal(readState({}), "a1", 50, now).estimates).toEqual([]);
    const talon = await prepareTalon(empty(), assignment(), undefined, () => now);
    for (const bad of [0, 12.5, 601])
      expect(recordFinal(talon, "a1", bad, now).estimates[0]?.finalMinutes).toBeUndefined();
  });
  test("survives saving and loading with its detail", async () => {
    const state = await prepareTalon(
      empty(),
      assignment(),
      async () => rating(),
      () => now,
    );
    const loaded = readState(JSON.parse(JSON.stringify({ version: 1, state })));
    expect(estimateView(loaded, "a1")).toEqual(estimateView(state, "a1"));
  });
});

describe("rater over HTTP", () => {
  test("sends the assignment as data and accepts only a reply that says ok", async () => {
    const sent: unknown[] = [];
    const send = (async (_url: unknown, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return new Response(JSON.stringify({ ok: true, rating: rating() }));
    }) as unknown as typeof fetch;
    expect(await httpRater(send, "http://127.0.0.1/estimate")(assignment())).toEqual(rating());
    expect(sent).toMatchObject([
      {
        title: "Titration reading",
        course: "Chemistry",
        type: "reading",
        instructions: assignment().instructions,
      },
    ]);
    const failing = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    expect(await httpRater(failing, "http://127.0.0.1/estimate")(assignment())).toBeNull();
    const fallback = (async () =>
      new Response(JSON.stringify({ ok: false }))) as unknown as typeof fetch;
    expect(await httpRater(fallback, "http://127.0.0.1/estimate")(assignment())).toBeNull();
    expect(
      await httpRater(
        (async () => {
          throw new Error("offline");
        }) as unknown as typeof fetch,
        "http://x/",
      )(assignment()),
    ).toBeNull();
  });
});
