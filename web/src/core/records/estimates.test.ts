import { describe, expect, test } from "bun:test";
import { readState, serializeState, type Estimate } from "./index.ts";

describe("estimate records", () => {
  test("saving and loading preserves scoring and display details", () => {
    const record: Estimate = {
      assignmentId: "a",
      guessMinutes: 30,
      guessSetAt: "2026-12-20T20:05:00.000Z",
      talonMinutes: 42,
      talonSetAt: "2026-12-20T20:06:00.000Z",
      reason: "Six questions.",
      scoreMinutes: 42.347,
      shownMinutes: 45,
      range: [20, 70],
      rough: false,
      thin: true,
      rangeNote: "The instructions are brief, so the range is wider.",
      similarCount: 3,
      complexity: 5,
      volume: 4,
      kind: "reading",
      finalMinutes: 50,
      finalSetAt: "2026-12-20T20:07:00.000Z",
    };
    const state = readState({ estimates: [record] });
    expect(JSON.parse(serializeState(state)).state.estimates).toEqual([record]);
    expect(readState(JSON.parse(serializeState(state))).estimates).toEqual([record]);
    expect(readState({ estimates: [{ ...record, range: [70, 20] }] }).estimates).toEqual([]);
    expect(readState({ estimates: [{ ...record, similarCount: -1 }] }).estimates).toEqual([]);
  });
});
