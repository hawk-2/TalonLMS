import { describe, expect, test } from "bun:test";
import {
  fitScore,
  placeTasks,
  urgency,
  windowEfficiency,
  windowOf,
  type Gap,
  type PlanTask,
  type WorkWindow,
} from "./index.ts";

const NY = "America/New_York";
/** Local time in New York on 20 December 2026 (UTC-5), as an ISO string. */
const dec = (day: number, hhmm: string) =>
  `2026-12-${String(day).padStart(2, "0")}T${hhmm}:00-05:00`;
const tonight = (hhmm: string) => dec(20, hhmm);

describe("windowOf (11)", () => {
  const at = (iso: string, zone = NY) => windowOf(iso, zone);
  test("3 to 6 PM, 6 to 9 PM and 9 PM to 1 AM by start time", () => {
    expect(at(tonight("14:59"))).toBeNull();
    expect(at(tonight("15:00"))).toBe("afternoon");
    expect(at(tonight("17:59"))).toBe("afternoon");
    expect(at(tonight("18:00"))).toBe("evening");
    expect(at(tonight("20:59"))).toBe("evening");
    expect(at(tonight("21:00"))).toBe("night");
    expect(at(tonight("23:59"))).toBe("night");
    expect(at(dec(21, "00:00"))).toBe("night");
    expect(at(dec(21, "00:59"))).toBe("night");
    expect(at(dec(21, "01:00"))).toBeNull();
  });
  test("study hall, early morning and weekend mornings belong to no window", () => {
    for (const time of ["01:00", "08:00", "10:30", "12:00", "14:00"])
      expect(at(dec(19, time))).toBeNull();
  });
  test("a block that starts at 5:50 PM and runs past 6 counts toward the afternoon", () => {
    expect(at(tonight("17:50"))).toBe("afternoon");
  });
  test("uses the student's time zone, not the machine's", () => {
    const instant = "2026-12-20T20:00:00Z"; // 3 PM in New York
    expect(windowOf(instant, NY)).toBe("afternoon");
    expect(windowOf(instant, "America/Los_Angeles")).toBeNull(); // noon
    expect(windowOf(instant, "Asia/Kolkata")).toBeNull(); // 1:30 AM
    expect(windowOf("2026-12-20T09:30:00Z", "Asia/Kolkata")).toBe("afternoon"); // 3 PM there
    expect(windowOf("2026-12-21T04:00:00Z", "Pacific/Auckland")).toBe("afternoon"); // 5 PM NZDT
  });
  test("follows daylight saving time", () => {
    expect(windowOf("2026-03-08T15:30:00-04:00", NY)).toBe("afternoon"); // after spring forward
    expect(windowOf("2026-03-08T19:00:00Z", NY)).toBe("afternoon"); // 3 PM EDT
    expect(windowOf("2026-11-01T04:30:00Z", NY)).toBe("night"); // 12:30 AM EDT
    expect(windowOf("2026-11-01T05:30:00Z", NY)).toBeNull(); // 1:30 AM EDT
    expect(windowOf("2026-11-01T06:30:00Z", NY)).toBeNull(); // 1:30 AM EST, the repeated hour
    expect(windowOf("2026-11-01T20:00:00Z", NY)).toBe("afternoon"); // 3 PM EST
  });
  test("accepts dates and timestamps", () => {
    expect(windowOf(new Date("2026-12-20T20:00:00Z"), NY)).toBe("afternoon");
    expect(windowOf(Date.parse("2026-12-21T02:00:00Z"), NY)).toBe("night");
  });
  test("rejects an unknown zone or an invalid time", () => {
    expect(() => windowOf(tonight("16:00"), "Not/AZone")).toThrow(RangeError);
    expect(() => windowOf("not a time", NY)).toThrow(RangeError);
    expect(() => windowOf(Number.NaN, NY)).toThrow(RangeError);
  });
});

describe("window efficiency μ_b (11)", () => {
  const session = (hhmm: string, expectedMinutes: number, leaderboardMinutes: number) => ({
    start: tonight(hhmm),
    expectedMinutes,
    leaderboardMinutes,
  });
  test("a window with no sessions is 1.0", () => {
    expect(windowEfficiency([], NY)).toEqual({ afternoon: 1, evening: 1, night: 1 });
  });
  test("is (3 + Σ ratio) / (3 + n) per window", () => {
    // Afternoon: ratios 1.2 and 0.8, so (3 + 2) / 5 = 1.0. Evening: one ratio of 1.5, so 4.5 / 4.
    const mu = windowEfficiency(
      [session("15:00", 60, 50), session("16:00", 40, 50), session("19:00", 60, 40)],
      NY,
    );
    expect(mu.afternoon).toBeCloseTo(1.0, 10);
    expect(mu.evening).toBeCloseTo(1.125, 10);
    expect(mu.night).toBe(1);
  });
  test("one very fast block can't swamp a window", () => {
    // 60 / 3 = 20 is held to 2: (3 + 2) / 4 = 1.25, not (3 + 20) / 4.
    expect(windowEfficiency([session("15:00", 60, 3)], NY).afternoon).toBeCloseTo(1.25, 10);
  });
  test("one very slow block can't sink a window", () => {
    // 10 / 100 = 0.1 is held to 0.5: (3 + 0.5) / 4 = 0.875.
    expect(windowEfficiency([session("21:30", 10, 100)], NY).night).toBeCloseTo(0.875, 10);
  });
  test("a block counts toward the window it started in", () => {
    const mu = windowEfficiency([session("17:50", 60, 30)], NY); // runs to 6:40, ratio held to 2
    expect(mu.afternoon).toBeCloseTo(1.25, 10);
    expect(mu.evening).toBe(1);
  });
  test("blocks outside every window, and sessions with no usable time, are left out", () => {
    const mu = windowEfficiency(
      [
        session("12:00", 60, 30),
        session("16:00", 60, 0),
        session("16:00", 60, -5),
        session("16:00", 0, 30),
        session("16:00", Number.NaN, 30),
        session("16:00", 60, Number.POSITIVE_INFINITY),
      ],
      NY,
    );
    expect(mu).toEqual({ afternoon: 1, evening: 1, night: 1 });
  });
});

describe("urgency (13) and FitScore (12)", () => {
  const now = tonight("13:00");
  test("is 24 over the hours until due", () => {
    expect(urgency(tonight("15:00"), now)).toBe(12);
    expect(urgency(dec(21, "13:00"), now)).toBe(1);
    expect(urgency(dec(22, "13:00"), now)).toBe(0.5);
    expect(urgency(tonight("19:00"), now)).toBe(4);
  });
  test("is the maximum for work due within the hour or overdue", () => {
    expect(urgency(tonight("14:00"), now)).toBe(24);
    expect(urgency(tonight("13:30"), now)).toBe(24);
    expect(urgency(tonight("13:00"), now)).toBe(24);
    expect(urgency(tonight("09:00"), now)).toBe(24);
    expect(urgency(dec(1, "09:00"), now)).toBe(24);
  });
  test("FitScore is D · μ plus urgency", () => {
    expect(fitScore(8, 1.35, 0)).toBeCloseTo(10.8, 10);
    expect(fitScore(2, 1.05, 12)).toBeCloseTo(14.1, 10);
  });
  // The spec's example: μ afternoon 1.15, night 0.85, both tasks due in 24 hours (urgency 1).
  const dayOut = urgency(new Date(Date.parse(now) + 24 * 3_600_000), now);
  test("the worked example: 12.9 against 11.1", () => {
    expect(dayOut).toBe(1);
    const calcAfternoon = fitScore(8, 1.15, dayOut) + fitScore(2, 0.85, dayOut);
    const calcNight = fitScore(8, 0.85, dayOut) + fitScore(2, 1.15, dayOut);
    expect(calcAfternoon).toBeCloseTo(12.9, 10);
    expect(calcNight).toBeCloseTo(11.1, 10);
  });
  test("urgency cancels: vocab due in 2 hours adds 12 to both totals", () => {
    const vocab = urgency(tonight("15:00"), now);
    expect(vocab).toBe(12);
    const calcAfternoon = fitScore(8, 1.15, dayOut) + fitScore(2, 0.85, vocab);
    const calcNight = fitScore(8, 0.85, dayOut) + fitScore(2, 1.15, vocab);
    expect(calcAfternoon).toBeCloseTo(23.9, 10);
    expect(calcNight).toBeCloseTo(22.1, 10);
    expect(calcAfternoon - calcNight).toBeCloseTo(1.8, 10);
  });
});

describe("placeTasks", () => {
  const now = tonight("13:00");
  const mu = { afternoon: 1.35, evening: 1.0, night: 1.05 };
  const options = { now, timeZone: NY, mu };
  // One hour in the afternoon holds Calc but not Calc and vocab, as in the spec's example.
  const afternoon: Gap = { start: tonight("15:30"), end: tonight("16:30") };
  const afternoonLong: Gap = { start: tonight("15:30"), end: tonight("17:30") };
  const night: Gap = { start: tonight("21:30"), end: tonight("23:30") };
  const calc = (change: Partial<PlanTask> = {}): PlanTask => ({
    id: "calc",
    difficulty: 8,
    minutes: 60,
    due: dec(21, "08:00"),
    ...change,
  });
  const vocab = (change: Partial<PlanTask> = {}): PlanTask => ({
    id: "vocab",
    difficulty: 2,
    minutes: 20,
    due: dec(21, "08:00"),
    ...change,
  });
  const byId = (p: ReturnType<typeof placeTasks>, id: string) => p.placed.find((t) => t.id === id)!;
  const ms = (s: string) => Date.parse(s);

  test("the worked example: Calc takes the afternoon and vocab the night, total 12.9", () => {
    const result = placeTasks([calc(), vocab()], [afternoon, night], options);
    expect(byId(result, "calc").window).toBe("afternoon");
    expect(byId(result, "calc").start).toBe(new Date(tonight("15:30")).toISOString());
    expect(byId(result, "vocab").window).toBe("night");
    expect(byId(result, "vocab").start).toBe(new Date(tonight("21:30")).toISOString());
    expect(result.total).toBeCloseTo(12.9, 10);
    expect(result.unplaced).toEqual([]);
    expect(result.method).toBe("exhaustive");
  });
  test("if night were the better window the hard task goes there instead", () => {
    const flipped = { ...options, mu: { afternoon: 1.05, evening: 1.0, night: 1.35 } };
    const oneHourNight: Gap = { start: tonight("21:30"), end: tonight("22:30") };
    const result = placeTasks([calc(), vocab()], [afternoon, oneHourNight], flipped);
    expect(byId(result, "calc").window).toBe("night");
    expect(byId(result, "vocab").window).toBe("afternoon");
    expect(result.total).toBeCloseTo(12.9, 10);
  });
  test("urgency does not change which window a task goes in, while deadlines allow both", () => {
    // Vocab due 11:45 PM (urgency about 2.2) and due at 10 PM (urgency about 2.7) both still fit
    // either gap, so the arrangement is the same as with a far deadline.
    for (const due of [tonight("23:45"), tonight("22:00"), dec(25, "08:00")]) {
      const result = placeTasks([calc(), vocab({ due })], [afternoon, night], options);
      expect(byId(result, "calc").window).toBe("afternoon");
      expect(byId(result, "vocab").window).toBe("night");
      expect(result.total).toBeCloseTo(12.9, 10);
    }
  });
  test("fit scores report the urgency of each task", () => {
    const result = placeTasks(
      [calc(), vocab({ due: tonight("23:45") })],
      [afternoon, night],
      options,
    );
    expect(byId(result, "vocab").fit).toBeCloseTo(2 * 1.05 + 24 / 10.75, 10);
    expect(byId(result, "calc").fit).toBeCloseTo(8 * 1.35 + 24 / 19, 10);
  });

  describe("deadlines are hard limits", () => {
    test("vocab due at 5 PM can't go to the 9 PM window", () => {
      const result = placeTasks(
        [calc(), vocab({ due: tonight("17:00") })],
        [afternoonLong, night],
        options,
      );
      expect(byId(result, "vocab").window).toBe("afternoon");
      expect(byId(result, "calc").window).toBe("afternoon");
      expect(result.unplaced).toEqual([]);
      // Earliest deadline first inside the window: vocab 3:30 to 3:50, then Calc to 4:50.
      expect(byId(result, "vocab").start).toBe(new Date(tonight("15:30")).toISOString());
      expect(byId(result, "vocab").end).toBe(new Date(tonight("15:50")).toISOString());
      expect(byId(result, "calc").end).toBe(new Date(tonight("16:50")).toISOString());
      expect(result.total).toBeCloseTo(8 * 1.35 + 2 * 1.35, 10);
    });
    test("a task may finish exactly at its due time but not a minute later", () => {
      const exact = placeTasks([calc({ due: tonight("16:30") })], [afternoon], options);
      expect(exact.placed).toHaveLength(1);
      const late = placeTasks([calc({ due: tonight("16:29") })], [afternoon], options);
      expect(late.placed).toEqual([]);
      expect(late.unplaced).toEqual([{ id: "calc", reason: "deadline" }]);
    });
    test("work due before any free time is reported, not squeezed in", () => {
      const result = placeTasks([vocab({ due: tonight("15:00") })], [afternoon, night], options);
      expect(result.unplaced).toEqual([{ id: "vocab", reason: "deadline" }]);
    });
    test("a gap that straddles the deadline is used up to the deadline", () => {
      const result = placeTasks(
        [vocab({ minutes: 30, due: tonight("16:00") })],
        [{ start: tonight("15:00"), end: tonight("20:00") }],
        options,
      );
      expect(byId(result, "vocab").end).toBe(new Date(tonight("15:30")).toISOString());
    });
    test("every placed task finishes by its due time and inside a free gap", () => {
      const tasks = [
        calc({ due: tonight("22:30") }),
        vocab({ due: tonight("17:00") }),
        { id: "essay", difficulty: 6, minutes: 45, due: dec(21, "07:00") },
      ];
      const result = placeTasks(tasks, [afternoonLong, night], options);
      expect(result.unplaced).toEqual([]);
      for (const placed of result.placed) {
        const task = tasks.find((t) => t.id === placed.id)!;
        expect(ms(placed.end)).toBeLessThanOrEqual(ms(task.due as string));
        expect(
          [afternoonLong, night].some(
            (g) =>
              ms(placed.start) >= ms(g.start as string) && ms(placed.end) <= ms(g.end as string),
          ),
        ).toBe(true);
      }
    });
  });

  describe("when the free time is short", () => {
    const short: Gap = { start: tonight("15:30"), end: tonight("16:30") };
    test("the more urgent task gets the slot even though the other is harder", () => {
      const hard = calc({ id: "hard", difficulty: 9 });
      const soon = vocab({ id: "soon", difficulty: 3, minutes: 60, due: tonight("17:30") });
      const result = placeTasks([hard, soon], [short], options);
      expect(result.placed.map((t) => t.id)).toEqual(["soon"]);
      expect(result.unplaced).toEqual([{ id: "hard", reason: "no-room" }]);
    });
    test("the order tasks are given in doesn't matter", () => {
      const hard = calc({ id: "hard", difficulty: 9 });
      const soon = vocab({ id: "soon", difficulty: 3, minutes: 60, due: tonight("17:30") });
      const result = placeTasks([soon, hard], [short], options);
      expect(result.placed.map((t) => t.id)).toEqual(["soon"]);
    });
    test("with equal urgency the harder task wins", () => {
      const a = calc({ id: "a", difficulty: 9, due: tonight("17:30") });
      const b = calc({ id: "b", difficulty: 4, due: tonight("17:30") });
      expect(placeTasks([b, a], [short], options).placed.map((t) => t.id)).toEqual(["a"]);
    });
    test("an overdue task keeps no deadline and is placed first", () => {
      const late = vocab({ id: "late", difficulty: 2, minutes: 60, due: tonight("09:00") });
      const hard = calc({ id: "hard", difficulty: 9 });
      const result = placeTasks([hard, late], [short], options);
      expect(result.placed.map((t) => t.id)).toEqual(["late"]);
      expect(result.unplaced).toEqual([{ id: "hard", reason: "no-room" }]);
    });
    test("small tasks still fill what's left after the urgent one", () => {
      const result = placeTasks(
        [
          calc({ id: "big", minutes: 40, due: tonight("17:30"), difficulty: 5 }),
          vocab({ id: "small", minutes: 20 }),
          calc({ id: "huge", minutes: 60, difficulty: 9 }),
        ],
        [short],
        options,
      );
      expect(result.placed.map((t) => t.id).sort()).toEqual(["big", "small"]);
      expect(result.unplaced).toEqual([{ id: "huge", reason: "no-room" }]);
    });
  });

  describe("gaps are split at window boundaries", () => {
    test("a gap across 6 PM is two pieces with different windows", () => {
      const across: Gap = { start: tonight("17:00"), end: tonight("19:00") };
      const result = placeTasks([calc({ minutes: 45 }), vocab({ minutes: 45 })], [across], options);
      // 45 minutes each can't share the hour before 6 or the hour after.
      expect(byId(result, "calc").window).toBe("afternoon");
      expect(byId(result, "calc").start).toBe(new Date(tonight("17:00")).toISOString());
      expect(byId(result, "vocab").window).toBe("evening");
      expect(byId(result, "vocab").start).toBe(new Date(tonight("18:00")).toISOString());
    });
    test("a task longer than every piece is reported as too long", () => {
      const across: Gap = { start: tonight("17:00"), end: tonight("19:00") };
      const result = placeTasks([calc({ minutes: 90 })], [across], options);
      expect(result.unplaced).toEqual([{ id: "calc", reason: "too-long" }]);
    });
    test("time outside every window counts as μ = 1", () => {
      const result = placeTasks(
        [vocab({ minutes: 30, difficulty: 5 })],
        [{ start: tonight("12:00"), end: tonight("16:00") }],
        options,
      );
      expect(byId(result, "vocab").window).toBe("afternoon"); // 1.35 beats 1
      const noWindow = placeTasks(
        [vocab({ minutes: 30, difficulty: 5 })],
        [{ start: tonight("13:30"), end: tonight("14:30") }],
        options,
      );
      expect(byId(noWindow, "vocab").window).toBeNull();
      expect(byId(noWindow, "vocab").value).toBe(5);
    });
    test("touching and overlapping gaps are merged", () => {
      const result = placeTasks(
        [calc({ minutes: 100 })],
        [
          { start: tonight("15:00"), end: tonight("16:00") },
          { start: tonight("15:30"), end: tonight("16:00") },
          { start: tonight("16:00"), end: tonight("17:00") },
        ],
        options,
      );
      expect(byId(result, "calc").start).toBe(new Date(tonight("15:00")).toISOString());
      expect(byId(result, "calc").end).toBe(new Date(tonight("16:40")).toISOString());
    });
    test("free time before now is ignored and a gap already begun starts at now", () => {
      const late = { ...options, now: tonight("16:00") };
      const result = placeTasks(
        [vocab({ minutes: 30 })],
        [
          { start: tonight("12:00"), end: tonight("17:00") },
          { start: tonight("08:00"), end: tonight("09:00") },
        ],
        late,
      );
      expect(byId(result, "vocab").start).toBe(new Date(tonight("16:00")).toISOString());
    });
    test("cuts at 3, 6 and 9 PM on the days clocks change, and in other zones", () => {
      // A 170-minute task fits one 180-minute piece each. Better windows take the harder tasks.
      const tasks = [
        { id: "a", difficulty: 7, minutes: 170, due: "2027-01-01T00:00:00Z" },
        { id: "b", difficulty: 6, minutes: 170, due: "2027-01-01T00:00:00Z" },
        { id: "c", difficulty: 5, minutes: 170, due: "2027-01-01T00:00:00Z" },
      ];
      const m = { afternoon: 1.3, evening: 1.2, night: 1.1 };
      const run = (zone: string, start: string, end: string, nowAt: string) =>
        placeTasks(tasks, [{ start, end }], { now: nowAt, timeZone: zone, mu: m });
      // Spring forward in New York, 8 March 2026: 12 PM to 10 PM EDT is UTC-4.
      const spring = run(
        NY,
        "2026-03-08T12:00:00-04:00",
        "2026-03-08T22:00:00-04:00",
        "2026-03-08T09:00:00-04:00",
      );
      expect(spring.placed.map((t) => [t.id, t.start, t.window])).toEqual([
        ["c", "2026-03-08T16:00:00.000Z", null],
        ["a", "2026-03-08T19:00:00.000Z", "afternoon"],
        ["b", "2026-03-08T22:00:00.000Z", "evening"],
      ]);
      // Fall back, 1 November 2026: 12 PM to 10 PM EST is UTC-5.
      const fall = run(
        NY,
        "2026-11-01T12:00:00-05:00",
        "2026-11-01T22:00:00-05:00",
        "2026-11-01T09:00:00-05:00",
      );
      expect(fall.placed.map((t) => [t.id, t.start, t.window])).toEqual([
        ["c", "2026-11-01T17:00:00.000Z", null],
        ["a", "2026-11-01T20:00:00.000Z", "afternoon"],
        ["b", "2026-11-01T23:00:00.000Z", "evening"],
      ]);
      // Kolkata is UTC+5:30, so 3 PM is 09:30 UTC.
      const india = run(
        "Asia/Kolkata",
        "2026-12-20T06:30:00Z",
        "2026-12-20T16:30:00Z",
        "2026-12-20T05:00:00Z",
      );
      expect(india.placed.map((t) => [t.id, t.start, t.window])).toEqual([
        ["c", "2026-12-20T06:30:00.000Z", null],
        ["a", "2026-12-20T09:30:00.000Z", "afternoon"],
        ["b", "2026-12-20T12:30:00.000Z", "evening"],
      ]);
    });
  });

  describe("search", () => {
    // Afternoon holds 60 minutes at μ 1.5, evening holds 60 at μ 1.0.
    const pairs = { afternoon: 1.5, evening: 1.0, night: 1.0 };
    const twoGaps: Gap[] = [
      { start: tonight("16:00"), end: tonight("17:00") },
      { start: tonight("19:00"), end: tonight("20:00") },
    ];
    const triple: PlanTask[] = [
      { id: "x", difficulty: 10, minutes: 35, due: dec(21, "08:00") },
      { id: "y", difficulty: 9, minutes: 30, due: dec(21, "08:00") },
      { id: "z", difficulty: 8, minutes: 30, due: dec(21, "08:00") },
    ];
    test("exhaustive search beats placing the hardest task first", () => {
      // Hardest-first puts x (35) in the afternoon, then y and z can't share it: 15 + 9 + 8 = 32.
      // The best pairing sends y and z (30 + 30) to the afternoon and x to the evening: 25.5 + 10.
      const result = placeTasks(triple, twoGaps, { now, timeZone: NY, mu: pairs });
      expect(result.method).toBe("exhaustive");
      expect(result.total).toBeCloseTo(35.5, 10);
      expect(byId(result, "x").window).toBe("evening");
      expect(byId(result, "y").window).toBe("afternoon");
      expect(byId(result, "z").window).toBe("afternoon");
    });
    test("matches a brute-force search on random small cases", () => {
      let seed = 12345;
      const random = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      const gaps: Gap[] = [
        { start: tonight("15:00"), end: tonight("17:00") }, // afternoon 120
        { start: tonight("18:00"), end: tonight("19:30") }, // evening 90
        { start: tonight("21:00"), end: tonight("22:00") }, // night 60
      ];
      const capacity = [120, 90, 60];
      const windows: WorkWindow[] = ["afternoon", "evening", "night"];
      let compared = 0;
      for (let round = 0; round < 60; round++) {
        const m = {
          afternoon: 0.8 + random() * 0.8,
          evening: 0.8 + random() * 0.8,
          night: 0.8 + random() * 0.8,
        };
        const tasks: PlanTask[] = Array.from({ length: 2 + Math.floor(random() * 4) }, (_, i) => ({
          id: `t${i}`,
          difficulty: 1 + Math.floor(random() * 10),
          minutes: 15 + 5 * Math.floor(random() * 10),
          due: dec(22, "08:00"),
        }));
        let best = -1;
        const assign = (i: number, load: number[], value: number) => {
          if (i === tasks.length) return void (best = Math.max(best, value));
          for (const g of [0, 1, 2])
            if (load[g]! + tasks[i]!.minutes <= capacity[g]!) {
              load[g] = load[g]! + tasks[i]!.minutes;
              assign(i + 1, load, value + tasks[i]!.difficulty * m[windows[g]!]);
              load[g] = load[g]! - tasks[i]!.minutes;
            }
        };
        assign(0, [0, 0, 0], 0);
        if (best < 0) continue; // not everything fits, so selection rules apply instead
        const result = placeTasks(tasks, gaps, { now, timeZone: NY, mu: m });
        expect(result.unplaced).toEqual([]);
        expect(result.total).toBeCloseTo(best, 9);
        compared++;
      }
      expect(compared).toBeGreaterThan(30);
    });
    test("is deterministic", () => {
      const run = () =>
        placeTasks([...triple].reverse(), twoGaps, { now, timeZone: NY, mu: pairs });
      expect(run()).toEqual(run());
      expect(placeTasks(triple, twoGaps, { now, timeZone: NY, mu: pairs })).toEqual(run());
    });
    test("eight tasks across a dozen pieces finish quickly", () => {
      const gaps: Gap[] = [];
      for (let day = 21; day < 25; day++)
        for (const [from, to] of [
          ["15:00", "18:00"],
          ["18:00", "21:00"],
          ["21:00", "23:30"],
        ] as const)
          gaps.push({ start: dec(day, from), end: dec(day, to) });
      const tasks: PlanTask[] = Array.from({ length: 8 }, (_, i) => ({
        id: `t${i}`,
        difficulty: 2 + i,
        minutes: 50 + 10 * i,
        due: "2027-01-10T00:00:00Z",
      }));
      const started = performance.now();
      const result = placeTasks(tasks, gaps, { now, timeZone: NY, mu });
      expect(performance.now() - started).toBeLessThan(5000);
      expect(result.unplaced).toEqual([]);
      expect(result.method).toBe("exhaustive");
    });
  });

  describe("more than 8 tasks", () => {
    const gaps: Gap[] = [
      { start: tonight("15:00"), end: tonight("18:00") },
      { start: tonight("18:00"), end: tonight("21:00") },
      { start: tonight("21:00"), end: dec(21, "00:30") },
    ];
    const tasks: PlanTask[] = Array.from({ length: 10 }, (_, i) => ({
      id: `t${i}`,
      difficulty: 1 + i,
      minutes: 30,
      due: dec(21, "08:00"),
    }));
    test("places the hardest tasks first, each in the best window that fits", () => {
      const result = placeTasks(tasks, gaps, options);
      expect(result.method).toBe("hardest-first");
      expect(result.unplaced).toEqual([]);
      // Afternoon (1.35) holds six 30-minute tasks: the six hardest, D 10 down to 5.
      const afternoonIds = result.placed.filter((t) => t.window === "afternoon").map((t) => t.id);
      expect(afternoonIds.sort()).toEqual(["t4", "t5", "t6", "t7", "t8", "t9"]);
      // Night (1.05) is next best and holds the other four, so evening stays empty.
      const nightIds = result.placed.filter((t) => t.window === "night").map((t) => t.id);
      expect(nightIds.sort()).toEqual(["t0", "t1", "t2", "t3"]);
    });
    test("respects deadlines and never overlaps", () => {
      const urgent = tasks.map((t, i) => (i < 3 ? { ...t, due: tonight("19:00") } : t));
      const result = placeTasks(urgent, gaps, options);
      for (const p of result.placed) {
        const t = urgent.find((x) => x.id === p.id)!;
        expect(Date.parse(p.end)).toBeLessThanOrEqual(Date.parse(t.due as string));
      }
      const sorted = [...result.placed].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
      for (const [i, p] of sorted.entries())
        if (i) expect(Date.parse(p.start)).toBeGreaterThanOrEqual(Date.parse(sorted[i - 1]!.end));
    });
    test("urgent tasks still claim scarce time first", () => {
      const tight: Gap[] = [{ start: tonight("15:00"), end: tonight("17:00") }]; // room for four
      const mixed = tasks.map((t, i) => (i === 0 ? { ...t, due: tonight("17:00") } : t));
      const result = placeTasks(mixed, tight, options);
      expect(result.placed).toHaveLength(4);
      expect(result.placed.some((p) => p.id === "t0")).toBe(true);
    });
  });

  describe("bad input", () => {
    test("no tasks, no gaps", () => {
      expect(placeTasks([], [afternoon], options)).toEqual({
        placed: [],
        unplaced: [],
        total: 0,
        method: "exhaustive",
      });
      const none = placeTasks([calc()], [], options);
      expect(none.unplaced).toEqual([{ id: "calc", reason: "no-free-time" }]);
    });
    test("empty or backwards gaps are ignored", () => {
      const result = placeTasks(
        [vocab()],
        [
          { start: tonight("16:00"), end: tonight("16:00") },
          { start: tonight("17:00"), end: tonight("16:00") },
        ],
        options,
      );
      expect(result.unplaced).toEqual([{ id: "vocab", reason: "no-free-time" }]);
    });
    test("rejects duplicate ids, non-positive minutes and difficulty, and invalid times", () => {
      expect(() => placeTasks([calc(), calc()], [afternoon], options)).toThrow(RangeError);
      expect(() => placeTasks([calc({ minutes: 0 })], [afternoon], options)).toThrow(RangeError);
      expect(() => placeTasks([calc({ minutes: Number.NaN })], [afternoon], options)).toThrow(
        RangeError,
      );
      expect(() => placeTasks([calc({ difficulty: 0 })], [afternoon], options)).toThrow(RangeError);
      expect(() => placeTasks([calc({ id: "" })], [afternoon], options)).toThrow(RangeError);
      expect(() => placeTasks([calc({ due: "soon" })], [afternoon], options)).toThrow(RangeError);
      expect(() => placeTasks([calc()], [{ start: "x", end: "y" }], options)).toThrow(RangeError);
      expect(() => placeTasks([calc()], [afternoon], { ...options, timeZone: "Nowhere" })).toThrow(
        RangeError,
      );
      expect(() => placeTasks([calc()], [afternoon], { ...options, mu: { night: 0 } })).toThrow(
        RangeError,
      );
      expect(() => placeTasks([calc()], [afternoon], { ...options, now: "later" })).toThrow(
        RangeError,
      );
    });
    test("a missing μ counts as 1.0", () => {
      const result = placeTasks([calc()], [afternoon], { now, timeZone: NY });
      expect(result.total).toBe(8);
    });
  });
});
