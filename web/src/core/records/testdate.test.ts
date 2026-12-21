import { expect, test } from "bun:test";
import { emptyState, readState, serializeState } from "./index.ts";

test("a test date keeps its time zone through saving and loading", () => {
  const state = emptyState();
  state.testDates.push({
    course: "Chemistry",
    date: "2026-12-24",
    sentence: "The titration test is this Thursday.",
    where: "announcement",
    confirmed: false,
    timeZone: "America/New_York",
  });
  const loaded = readState(JSON.parse(serializeState(state)));
  expect(loaded.testDates[0]?.timeZone).toBe("America/New_York");
});
