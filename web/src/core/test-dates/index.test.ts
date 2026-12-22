import { describe, expect, test } from "bun:test";
import { SettableClock } from "../clock/index.ts";
import { readState } from "../records/index.ts";
import { sampleAnnouncements } from "../../sample/announcements.ts";
import {
  confirmDate,
  datesInSentence,
  findTestDates,
  fixDate,
  planningDates,
  type DateSource,
} from "./index.ts";

const timeZone = "America/New_York";
const clock = new SettableClock("2026-12-20T15:00:00Z");
const source = (text: string, postedAt = "2026-12-20T12:00:00-05:00"): DateSource => ({
  id: text,
  course: "Chemistry",
  text,
  postedAt,
  where: "Class announcement",
});
describe("test dates", () => {
  test("sample and no model: only the precise assessment is a guess", async () => {
    const dates = await findTestDates(sampleAnnouncements, clock, timeZone);
    expect(dates).toHaveLength(1);
    expect(dates[0]).toMatchObject({
      course: "Chemistry",
      date: "2026-12-24",
      timeZone,
      sentence: "The chemistry test is this Thursday.",
      where: "Sample chemistry announcement",
      confirmed: false,
      guess: true,
      kind: "test",
    });
    expect(planningDates(dates)).toEqual({ confirmed: [], probably: dates });
  });
  test("rejects invented, partial, past, invalid and unsupported dates", async () => {
    const s = source("The test is on December 18, 2026. The quiz is on December 24, 2026.");
    const entries = await findTestDates([s], clock, timeZone, async () => [
      { course: "Chemistry", date: "2026-12-24", kind: "quiz", sentence: "The quiz was invented." },
      {
        course: "Chemistry",
        date: "2026-12-24",
        kind: "quiz",
        sentence: "quiz is on December 24, 2026.",
      },
      {
        course: "Chemistry",
        date: "2026-12-18",
        kind: "test",
        sentence: "The test is on December 18, 2026.",
      },
      {
        course: "Chemistry",
        date: "2026-02-30",
        kind: "quiz",
        sentence: "The quiz is on December 24, 2026.",
      },
      {
        course: "Chemistry",
        date: "2026-12-25",
        kind: "quiz",
        sentence: "The quiz is on December 24, 2026.",
      },
      {
        course: "Chemistry",
        date: "2026-12-24",
        kind: "quiz",
        sentence: "The quiz is on December 24, 2026.",
      },
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.guess).toBe(false);
  });
  test("relative dates use post date and vague weeks are skipped", () => {
    expect(datesInSentence("The exam is next Thursday.", "2026-12-21T12:00:00Z", timeZone)).toEqual(
      ["2026-12-31"],
    );
    expect(datesInSentence("The exam is next week.", "2026-12-20T12:00:00Z", timeZone)).toEqual([]);
    expect(datesInSentence("Quiz February 30, 2027.", "2026-12-20T12:00:00Z", timeZone)).toEqual(
      [],
    );
  });
  test("uses New York's Tuesday for an evening post even when UTC is Wednesday", async () => {
    const post = "2026-12-23T01:00:00Z";
    expect(datesInSentence("The test is this Thursday.", post, timeZone)).toEqual(["2026-12-24"]);
    expect(datesInSentence("The test is tomorrow.", post, timeZone)).toEqual(["2026-12-23"]);
    expect(datesInSentence("The test is next Thursday.", post, timeZone)).toEqual(["2026-12-31"]);
    const today = await findTestDates(
      [source("The test is December 22, 2026.", post)],
      new SettableClock(post),
      timeZone,
    );
    expect(today[0]).toMatchObject({ date: "2026-12-22", timeZone });
    expect(fixDate(today[0]!, "2026-12-22", new SettableClock(post)).date).toBe("2026-12-22");
    expect(() => fixDate(today[0]!, "2026-12-21", new SettableClock(post))).toThrow();
  });
  test("a post just after local midnight uses the new local day", async () => {
    const post = "2026-12-23T05:10:00Z";
    expect(datesInSentence("The quiz is tomorrow.", post, timeZone)).toEqual(["2026-12-24"]);
    const dates = await findTestDates(
      [source("The quiz is December 22, 2026.", post)],
      new SettableClock(post),
      timeZone,
    );
    expect(dates).toEqual([]);
  });
  test("both occurrences of the repeated hour on daylight saving's end use Sunday", () => {
    for (const post of ["2026-11-01T05:30:00Z", "2026-11-01T06:30:00Z"]) {
      expect(datesInSentence("The exam is tomorrow.", post, timeZone)).toEqual(["2026-11-02"]);
      expect(datesInSentence("The exam is this Thursday.", post, timeZone)).toEqual(["2026-11-05"]);
    }
    expect(datesInSentence("The test is tomorrow.", "2026-11-02T05:30:00Z", timeZone)).toEqual([
      "2026-11-03",
    ]);
  });
  test("requires an IANA zone and a timestamp with an offset", async () => {
    await expect(findTestDates([], clock, "Not/A_Zone")).rejects.toThrow();
    expect(datesInSentence("A test is tomorrow.", "2026-12-22T20:00:00", timeZone)).toEqual([]);
  });
  test("deduplicates and updates explicit later moves, preserving the old date as notice", async () => {
    const items = await findTestDates(
      [
        source("The test is on December 24, 2026."),
        source("Our test is December 24, 2026.", "2026-12-21T12:00:00Z"),
        source(
          "The test moved from December 24, 2026 to December 28, 2026.",
          "2026-12-22T12:00:00Z",
        ),
      ],
      clock,
      timeZone,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      date: "2026-12-28",
      movedFrom: "2026-12-24",
      confirmed: false,
    });
    const repeated = await findTestDates(
      [source("The test is on December 24, 2026.")],
      clock,
      timeZone,
      undefined,
      items,
    );
    expect(repeated).toEqual(items);
    expect(readState({ testDates: items }).testDates).toEqual(items);
    expect(readState({ testDates: [{ ...items[0], movedFrom: "bad" }] }).testDates).toEqual([]);
  });
  test("student confirms or fixes, a failed proposer falls back", async () => {
    const [item] = await findTestDates(
      [source("The quiz is Thursday.")],
      clock,
      timeZone,
      async () => {
        throw new Error("offline");
      },
    );
    expect(item).toBeDefined();
    expect(planningDates([confirmDate(item!)]).confirmed).toHaveLength(1);
    expect(fixDate(item!, "2026-12-29", clock)).toMatchObject({
      date: "2026-12-29",
      confirmed: true,
    });
    expect(() => fixDate(item!, "2026-02-30", clock)).toThrow();
    expect(() => fixDate(item!, "2026-12-19", clock)).toThrow();
  });
});
