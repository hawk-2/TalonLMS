import { expect, test } from "bun:test";
import { readState } from "./index.ts";

test("a goal saved with one class becomes a list", () => {
  expect(readState({ goal: { course: "Chemistry", difficulty: "Labs" } }).goal).toEqual({
    courses: ["Chemistry"],
    difficulty: "Labs",
  });
});
test("ticking nothing and writing nothing is still an answer", () => {
  expect(readState({ goal: { courses: [], difficulty: "" } }).goal).toEqual({
    courses: [],
    difficulty: "",
  });
  expect(readState({ goal: { courses: [3], difficulty: "" } }).goal).toBeNull();
  expect(readState({ goal: null }).goal).toBeNull();
});
