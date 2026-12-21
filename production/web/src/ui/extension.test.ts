import { expect, test } from "bun:test";
import { createFlightState } from "../core/flight/index.ts";
import { openScene } from "../sample/index.ts";
import { extensionMessage, visitStatus } from "./extension.ts";

const source = {} as Window;
const origin = "http://127.0.0.1:4190";
const { state, clock } = openScene("block-ending");
const now = clock.now().getTime();
const visit = { id: "visit-1", blockId: "block-chem", start: now - 12 * 60_000, minutes: 12 };
const payload = { source: "talon-extension", type: "visit", visit };
const read = (data: unknown, overrides: Partial<MessageEvent> = {}) =>
  extensionMessage({ source, origin, data, ...overrides } as MessageEvent, source, origin);
const flight = () =>
  createFlightState(
    state.flights[0]!,
    state.fixedEvents,
    state.assignments,
    state.estimates,
    clock,
  );

test("accepts only recognized messages from the same window and origin", () => {
  expect(read(payload)).toEqual({ type: "visit", visit });
  expect(read({ source: "talon-extension", type: "hello", version: "1.0.0" })).toEqual({
    type: "hello",
    version: "1.0.0",
  });
  expect(read(payload, { origin: "https://example.com" })).toBeNull();
  expect(read(payload, { source: null })).toBeNull();
  expect(read({ ...payload, source: "talon-page" })).toBeNull();
  expect(read({ ...payload, type: "block" })).toBeNull();
  expect(read({ ...payload, type: "hello", version: 1 })).toBeNull();
});

test("rejects malformed visits and copies only recognized fields", () => {
  for (const override of [
    { id: "" },
    { blockId: 1 },
    { start: "yesterday" },
    { start: 9e15 },
    { start: NaN },
    { minutes: Infinity },
    { minutes: 1 },
    { minutes: 2.5 },
  ]) {
    expect(read({ ...payload, visit: { ...visit, ...override } })).toBeNull();
  }
  expect(read({ ...payload, visit: null })).toBeNull();
  expect(read({ ...payload, visit: { ...visit, url: "https://youtube.com" } })).toEqual({
    type: "visit",
    visit,
  });
});

test("checks the Flight, block bounds, and the app clock, with room for rounding", () => {
  const runner = flight();
  expect(visitStatus(visit, runner, now)).toBe("offer");
  expect(visitStatus(visit, runner, now - 20_000)).toBe("offer");
  expect(visitStatus(visit, runner, now - 31_000)).toBe("ignore");
  expect(visitStatus(visit, null, now)).toBe("ignore");
  expect(visitStatus({ ...visit, blockId: "other" }, runner, now)).toBe("ignore");
  expect(visitStatus({ ...visit, start: now + 1 }, runner, now)).toBe("ignore");
  expect(visitStatus({ ...visit, start: now - 45 * 60_000 }, runner, now)).toBe("ignore");
  expect(visitStatus({ ...visit, minutes: 15 }, runner, now + 60_000)).toBe("ignore");
});

test("marks a visit that intersects a planned or unplanned break as overlapping", () => {
  const runner = flight();
  for (const kind of ["planned", "unplanned"] as const) {
    runner.breaks = [
      {
        id: "break",
        kind,
        start: new Date(visit.start - 60_000).toISOString(),
        end: new Date(visit.start + 60_000).toISOString(),
      },
    ];
    expect(visitStatus(visit, runner, now)).toBe("overlap");
    runner.breaks[0]!.end = new Date(visit.start).toISOString();
    expect(visitStatus(visit, runner, now)).toBe("offer");
  }
});
