import { describe, expect, test } from "bun:test";
import { matchesSite, parseSite, STARTING_SITES, updateVisit } from "../visits.js";

const minute = 60_000;
const block = { id: "work", end: 15 * minute };
const step = (state, now, listed, current = block) =>
  updateVisit(state, { now, block: current, listed });

describe("visits", () => {
  test("records the original start, block ID and nearest whole minute", () => {
    const started = step(null, minute, true);
    const ended = step(started, 3.6 * minute, false);
    expect(ended.active).toBeNull();
    expect(ended.visits).toEqual([
      { id: started.active.id, start: minute, blockId: block.id, minutes: 3 },
    ]);
    expect(started.visits).toEqual([]);
  });

  test("ignores anything below two minutes before rounding", () => {
    expect(step(step(null, 0, true), 2 * minute - 1, false).visits).toEqual([]);
    expect(step(step(null, 0, true), 2 * minute, false).visits[0].minutes).toBe(2);
  });

  test("switching between listed sites keeps one visit", () => {
    const urls = ["https://youtube.com", "https://m.reddit.com", "https://example.com"];
    let state = null;
    for (const [index, url] of urls.entries()) {
      state = step(state, index * minute, matchesSite(url, STARTING_SITES));
    }
    expect(state.visits).toHaveLength(1);
    expect(state.visits[0]).toMatchObject({ start: 0, minutes: 2 });
  });

  test("losing window focus ends timing even when the active tab stays listed", () => {
    const url = "https://youtube.com";
    const focused = (windowFocused) => windowFocused && matchesSite(url, STARTING_SITES);
    const started = step(null, 0, focused(true));
    const unfocused = step(started, 2 * minute, focused(false));
    expect(unfocused.active).toBeNull();
    const returned = step(unfocused, 4 * minute, focused(true));
    expect(returned.visits[0].minutes).toBe(2);
    expect(returned.active.start).toBe(4 * minute);
    expect(returned.active.id).not.toBe(started.active.id);
  });

  test("the worker can restart halfway through a visit", () => {
    const started = step(null, 0, true);
    const resumed = step(JSON.parse(JSON.stringify(started)), minute, true);
    const ended = step(resumed, 2 * minute, false);
    expect(ended.visits[0]).toMatchObject({ id: started.active.id, start: 0, minutes: 2 });
  });

  test("sleep ends a visit at its last observation and starts fresh on wake", () => {
    const started = step(null, 0, true);
    const last = step(started, 2 * minute, true);
    const woke = step(last, 5 * minute + 1, true);
    expect(woke.visits[0]).toMatchObject({ start: 0, minutes: 2 });
    expect(woke.active.start).toBe(5 * minute + 1);
    expect(step(started, 8 * minute, false).visits).toEqual([]);
  });

  test("a three-minute gap does not count as sleep", () => {
    expect(step(step(null, 0, true), 3 * minute, false).visits[0].minutes).toBe(3);
  });

  test("block end caps a visit without a Talon message", () => {
    const ending = { ...block, end: 2 * minute };
    const started = step(null, 0, true, ending);
    const ended = step(started, 2.4 * minute, true, ending);
    expect(ended.visits[0].minutes).toBe(2);
    expect(ended.active).toBeNull();
    const shortened = step(step(null, 0, true), 2.4 * minute, true, ending);
    expect(shortened.visits[0].minutes).toBe(2);
  });

  test("no block, a planned break, or a changed block stops timing", () => {
    expect(step(null, 0, true, null).active).toBeNull();
    const started = step(null, 0, true);
    const paused = step(started, 2 * minute, true, null);
    expect(paused.active).toBeNull();
    expect(step(paused, 3 * minute, true, null).visits).toHaveLength(1);
    const changed = step(started, 2 * minute, true, { ...block, id: "review" });
    expect(changed.visits[0].blockId).toBe("work");
    expect(changed.active.blockId).toBe("review");
  });
});

describe("site input", () => {
  test("matches the host and real subdomain labels", () => {
    for (const url of ["https://youtube.com", "http://M.youtube.com./watch"]) {
      expect(matchesSite(url, ["youtube.com"])).toBe(true);
    }
    for (const url of [
      "https://notyoutube.com",
      "https://youtube.com.example.com",
      "https://youtube.com@example.com/",
      "ftp://youtube.com",
      undefined,
    ]) {
      expect(matchesSite(url, ["youtube.com"])).toBe(false);
    }
  });

  test("normalizes a hostname or a full address", () => {
    expect(parseSite(" youtube.com ")).toBe("youtube.com");
    expect(parseSite("https://YouTube.com./watch?v=1")).toBe("youtube.com");
    expect(parseSite("https://www.youtube.com/watch?v=1")).toBe("youtube.com");
    expect(parseSite("www.com")).toBe("www.com");
  });

  test("rejects unusable site entries", () => {
    for (const site of [
      "",
      "bad site",
      "..",
      "example..com",
      "*.example.com",
      "-example.com",
      "localhost",
      "127.0.0.1",
      "https://",
      "https:///example.com",
      "https://example.com:4190",
      "https://user@example.com",
      "ftp://example.com",
      "javascript:alert(1)",
      "https://example.com\\path",
    ]) {
      expect(parseSite(site)).toBeNull();
    }
  });
});
