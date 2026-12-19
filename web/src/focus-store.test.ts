import { test } from "node:test";
import assert from "node:assert/strict";
import { FocusStore } from "./focus-store.ts";
import type { Assignment } from "../../mobile/src/data/types.ts";
const task: Assignment = { id: "a", title: "Math", course: "Math", source: "Blackbaud", status: "open" };
function setup() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
  let now = new Date(2026, 11, 18, 16).getTime();
  let failPost = false;
  let failProfile = false;
  const profiles: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/sessions") && failPost) return new Response("", { status: 500 });
    if (url.includes("/focus/profile")) {
      if (failProfile) return new Response("", { status: 500 });
      profiles.push(JSON.parse(String(init?.body)).displayName);
      return new Response(null, { status: 204 });
    }
    if (url.includes("/current") && init?.method === "GET") return Response.json({ session: null });
    if (url.includes("/difficulty"))
      return Response.json({
        assignmentId: "a",
        difficulty: 5,
        minutes: 30,
        reason: "Work",
        fallback: false,
        version: 2,
      });
    if (url.includes("/leaderboard"))
      return Response.json({ group: "mock", date: "2026-12-18", rows: [], formulasPending: false });
    return new Response(null, { status: 204 });
  };
  const make = () =>
    new FocusStore(
      { key: "one", gateway: "https://test.invalid", teamCode: "test", fetch: fetcher },
      { storage, now: () => now },
    );
  return {
    make,
    storage,
    data,
    advance: (ms: number) => {
      now += ms;
    },
    fail: (value: boolean) => {
      failPost = value;
    },
    failProfile: (value: boolean) => {
      failProfile = value;
    },
    profiles,
  };
}
test("sessions and queued posts survive a restart", async () => {
  const env = setup();
  const store = env.make();
  store.start();
  store.setAssignments([task]);
  assert.equal(store.startFocus(task), true);
  assert.equal(store.takeUnlock(5), true);
  assert.equal(store.pauseFocus(), true);
  env.advance(60_000);
  assert.equal(store.resumeFocus(), true);
  env.fail(true);
  assert.equal(await store.finishFocus("done"), true);
  assert.equal(store.unsentCount, 1);
  store.stop();
  env.fail(false);
  const next = env.make();
  next.start();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(next.unsentCount, 0);
  next.stop();
});
test("malformed data and shared storage do not break changes", () => {
  const env = setup();
  env.storage.setItem("one", "{");
  const one = env.make();
  const two = env.make();
  one.setDisplayName("Taylor");
  two.setBedtime("23:00");
  assert.equal(env.make().displayName, "Taylor");
  assert.equal(env.make().bedtime, "23:00");
});
test("empty assignments do not end a session, submission does", async () => {
  const env = setup();
  const store = env.make();
  store.start();
  store.startFocus(task);
  store.setAssignments([]);
  assert.ok(store.current);
  store.setAssignments([{ ...task, status: "submitted" }]);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(store.current, null);
  store.stop();
});
test("closed rounds have no leaderboard and report completed work", async () => {
  const env = setup();
  const store = env.make();
  store.start();
  store.startFocus(task);
  env.advance(600_000);
  await store.finishFocus("done");
  store.stop();
  env.advance(17 * 60 * 60_000);
  const next = env.make();
  next.start();
  assert.ok(next.report);
  assert.equal(next.leaderboard, null);
  next.stop();
});
test("stopping silences a late difficulty reply", async () => {
  let resolveRating: ((response: Response) => void) | undefined;
  const fetcher: typeof fetch = async (input) => {
    if (String(input).includes("/difficulty"))
      return new Promise<Response>((resolve) => {
        resolveRating = resolve;
      });
    return Response.json({ group: "mock", date: "2026-12-18", rows: [], formulasPending: false });
  };
  const store = new FocusStore(
    { key: "one", gateway: "https://test.invalid", teamCode: "test", fetch: fetcher },
    { now: () => new Date(2026, 11, 18, 16).getTime() },
  );
  store.setAssignments([task]);
  store.start();
  let changes = 0;
  store.addEventListener("change", () => {
    changes++;
  });
  store.stop();
  resolveRating?.(
    Response.json({
      assignmentId: "a",
      difficulty: 5,
      minutes: 30,
      reason: "Work",
      fallback: false,
      version: 2,
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(changes, 0);
  assert.equal(store.difficulty.a, undefined);
});

test("saves a display name to the gateway and retries an offline save", async () => {
  const env = setup();
  const store = env.make();
  store.start();
  store.setDisplayName("Taylor");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(env.profiles, ["Taylor"]);
  assert.equal(JSON.parse(env.data.get("one")!).profilePending, null);
  store.stop();

  env.failProfile(true);
  const offline = env.make();
  offline.start();
  offline.setDisplayName("River");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(offline.displayName, "River");
  assert.deepEqual(env.profiles, ["Taylor"]);
  assert.equal(JSON.parse(env.data.get("one")!).profilePending, "River");
  offline.stop();

  env.failProfile(false);
  const online = env.make();
  online.start();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(env.profiles, ["Taylor", "River"]);
  assert.equal(JSON.parse(env.data.get("one")!).profilePending, null);
  online.stop();
});
