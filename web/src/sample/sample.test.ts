import { describe, expect, test } from "bun:test";
import { readState, serializeState } from "../core/records/index.ts";
import { SettableClock } from "../core/clock/index.ts";
import { Store } from "../core/store/index.ts";
import { openScene, sampleState, sceneFromLink, sceneLink, SCENES } from "./index.ts";

describe("sample", () => {
  test("resets identically and uses the saved-data reader", () => {
    for (const scene of Object.keys(SCENES) as (keyof typeof SCENES)[]) {
      const first = sampleState(scene);
      expect(sampleState(scene)).toEqual(first);
      expect(readState(JSON.parse(serializeState(first)))).toEqual(first);
      expect(sceneFromLink(sceneLink(scene))).toBe(scene);
      expect(openScene(scene).clock.now().getTime()).toBe(new Date(SCENES[scene]).getTime());
    }
  });
  test("includes comparable history and traceable questions", () => {
    const state = sampleState();
    expect(state.assignments).toHaveLength(5);
    expect(state.fixedEvents).toHaveLength(2);
    expect(state.finishedWork).toHaveLength(6);
    expect(
      state.finishedWork.filter(
        (w) => w.assignment?.course === "Chemistry" && w.assignment.type === "reading",
      ),
    ).toHaveLength(3);
    expect(state.questions).toHaveLength(6);
    for (const q of state.questions)
      expect(state.sources.find((s) => s.id === q.sourceId)?.text).toContain(q.sourceSentence);
  });
});
test("reader preserves usable entries and isolates returned state", () => {
  const sample = sampleState();
  const read = readState({
    version: 1,
    state: { ...sample, assignments: [sample.assignments[0], { id: 2 }], fixedEvents: "bad" },
  });
  expect(read.assignments).toHaveLength(1);
  expect(read.fixedEvents).toEqual([]);
  read.assignments[0]!.title = "Changed";
  expect(sample.assignments[0]!.title).not.toBe("Changed");
  expect(readState({ version: 999, state: sample }).assignments).toEqual([]);
});
test("store notifies and stays usable when storage throws", () => {
  const store = new Store({
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("full");
    },
  });
  let calls = 0;
  const unsubscribe = store.subscribe((state) => {
    calls++;
    state.assignments.length = 0;
  });
  store.set(sampleState());
  expect(store.get().assignments).toHaveLength(5);
  expect(store.persistenceError).toBeInstanceOf(Error);
  expect(calls).toBe(1);
  unsubscribe();
  store.set(sampleState());
  expect(calls).toBe(1);
});
test("clock pauses, moves and changes speed without jumps", () => {
  let now = 1000;
  const clock = new SettableClock(5000, { now: () => new Date(now) });
  now += 100;
  expect(clock.now().getTime()).toBe(5000);
  clock.setSpeed(3);
  now += 100;
  expect(clock.now().getTime()).toBe(5300);
  clock.move(200);
  expect(clock.now().getTime()).toBe(5500);
  clock.setSpeed(0);
  now += 100;
  expect(clock.now().getTime()).toBe(5500);
});
