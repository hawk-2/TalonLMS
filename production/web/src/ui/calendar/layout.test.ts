import { describe, expect, test } from "bun:test";
import {
  CLASS_COLORS,
  courseColor,
  courseOrder,
  findSpanOverlaps,
  layoutLanes,
  linesThatFit,
  overlapRanges,
  shownEnd,
  type Span,
} from "./layout.ts";

const min = (m: number) => m * 60_000;
const span = (key: string, from: number, to: number, fixed = false): Span => ({
  key,
  start: min(from),
  end: min(to),
  fixed,
});

describe("class colors", () => {
  test("follow the sorted course names, not the order assignments arrive in", () => {
    const a = courseOrder(["Math", "English", "Math", "Chemistry"]);
    const b = courseOrder(["Chemistry", "Math", "English"]);
    expect(a).toEqual(["Chemistry", "English", "Math"]);
    expect(b).toEqual(a);
    expect(courseColor("Chemistry", a)).toBe(CLASS_COLORS[0]);
    expect(courseColor("Math", a)).toBe(CLASS_COLORS[2]);
  });
  test("wrap after five courses and give an unknown course the next color", () => {
    const order = courseOrder(["a", "b", "c", "d", "e", "f"]);
    expect(courseColor("f", order)).toBe(CLASS_COLORS[0]);
    expect(courseColor("zzz", order)).toBe(CLASS_COLORS[6 % 5]);
  });
});

describe("lanes", () => {
  test("a lone span fills the column", () => {
    expect(layoutLanes([span("a", 0, 30)]).get("a")).toEqual({ lane: 0, lanes: 1 });
  });
  test("touching spans that only share an edge stay in one lane", () => {
    const lanes = layoutLanes([span("a", 0, 30), span("b", 30, 60)]);
    expect(lanes.get("a")).toEqual({ lane: 0, lanes: 1 });
    expect(lanes.get("b")).toEqual({ lane: 0, lanes: 1 });
  });
  test("overlapping spans split into two equal lanes", () => {
    const lanes = layoutLanes([span("dinner", 0, 30, true), span("calc", 15, 50)]);
    expect(lanes.get("dinner")).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get("calc")).toEqual({ lane: 1, lanes: 2 });
  });
  test("a chain reuses the first lane and keeps one width for the group", () => {
    const lanes = layoutLanes([span("a", 0, 30), span("b", 20, 50), span("c", 40, 70)]);
    expect(lanes.get("a")).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get("b")).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get("c")).toEqual({ lane: 0, lanes: 2 });
  });
  test("separate groups lay out on their own", () => {
    const lanes = layoutLanes([span("a", 0, 30), span("b", 10, 20), span("c", 90, 120)]);
    expect(lanes.get("c")).toEqual({ lane: 0, lanes: 1 });
    expect(lanes.get("a")?.lanes).toBe(2);
  });
});

describe("overlaps", () => {
  test("reports the shared minutes between a block and a fixed event", () => {
    const [overlap, ...rest] = findSpanOverlaps([
      span("dinner", 0, 30, true),
      span("calc", 15, 50),
    ]);
    expect(rest).toEqual([]);
    expect(overlap?.minutes).toBe(15);
    expect(overlap?.start).toBe(min(15));
    expect(overlap?.end).toBe(min(30));
  });
  test("ignores edge contact and two fixed events", () => {
    expect(findSpanOverlaps([span("a", 0, 30), span("b", 30, 60)])).toEqual([]);
    expect(findSpanOverlaps([span("x", 0, 30, true), span("y", 10, 40, true)])).toEqual([]);
  });
  test("merges the shared stretches inside one span", () => {
    const big = span("big", 0, 120);
    const ranges = overlapRanges(big, [
      big,
      span("a", 10, 30),
      span("b", 20, 40),
      span("c", 90, 100, true),
    ]);
    expect(ranges).toEqual([
      { start: min(10), end: min(40) },
      { start: min(90), end: min(100) },
    ]);
  });
  test("a fixed event does not shade itself against another fixed event", () => {
    const a = span("a", 0, 60, true);
    expect(overlapRanges(a, [a, span("b", 10, 20, true)])).toEqual([]);
  });
});

describe("text lines", () => {
  test("never less than one line", () => {
    expect(linesThatFit(24)).toBe(1);
    expect(linesThatFit(48)).toBe(2);
    expect(linesThatFit(120)).toBe(6);
  });
});

describe("shownEnd", () => {
  const hours = (h: number) => h * 60 * 60_000;
  test("shows eight hours of a longer round", () => {
    expect(shownEnd(0, hours(18), [])).toBe(hours(8));
    expect(shownEnd(0, hours(18), [hours(7)])).toBe(hours(8));
  });
  test("grows to keep an hour free after the latest item", () => {
    expect(shownEnd(0, hours(18), [hours(8)])).toBe(hours(9));
    expect(shownEnd(0, hours(18), [hours(2), hours(9.5)])).toBe(hours(11));
  });
  test("never passes the stop time", () => {
    expect(shownEnd(0, hours(4), [])).toBe(hours(4));
    expect(shownEnd(0, hours(18), [hours(17.5)])).toBe(hours(18));
  });
  test("ignores invalid times", () => {
    expect(shownEnd(0, hours(18), [NaN])).toBe(hours(8));
  });
});
