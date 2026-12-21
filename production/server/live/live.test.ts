import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OpenSignIn, WindowEnd } from "./chrome.ts";
import { LoginExpired, type Classroom } from "./google.ts";
import { fileSession, startLiveServer, type LiveStatus } from "./server.ts";

const CALLBACK = "https://sts.sky.blackbaud.com/azureadb2c/v2/callback/bbid?state=s&code=c";
const EMPTY = { assignments: [], announcements: [], materials: [] };
const ok = (body: unknown, status = 200) => Response.json(body, { status });
const closers: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function setup(
  end: WindowEnd | Promise<WindowEnd>,
  gateway: (path: string, init: RequestInit) => Response,
  classroom?: Classroom,
) {
  const folder = await mkdtemp(join(tmpdir(), "talon-live-"));
  await writeFile(join(folder, "index.html"), "<title>Talon</title>");
  const session = fileSession(join(folder, "data"));
  const calls: string[] = [];
  const openSignIn: OpenSignIn = () => ({ result: Promise.resolve(end), close() {} });
  const server = await startLiveServer({
    port: 0,
    gateway: "https://school.test",
    teamCode: "code",
    session,
    openSignIn,
    ...(classroom ? { classroom } : {}),
    webRoot: folder,
    fetchFn: async (input, init = {}) => {
      const path = new URL(input).pathname;
      calls.push(path);
      return gateway(path, init);
    },
  });
  closers.push(server.close, () => rm(folder, { recursive: true, force: true }));
  const get = (path: string) => fetch(server.url + path);
  const post = (path: string, body: object = {}, headers: Record<string, string> = {}) =>
    fetch(server.url + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const settled = async (id = "blackbaud") => {
    for (let i = 0; i < 100; i++) {
      const status = (await (await get("/live/status")).json()) as LiveStatus;
      const account = status.accounts.find((a) => a.id === id)!;
      if (!["waiting", "finishing"].includes(account.signIn.state)) return account;
      await Bun.sleep(5);
    }
    throw new Error("sign-in never settled");
  };
  const homework = async () => ((await (await get("/live/homework")).json()) as any).snapshot;
  return { folder, session, calls, get, post, settled, homework };
}
const account = (n: number) => ({
  session: `session-${n}`,
  renewal: `renewal-${n}`,
  instance: "i",
});
const START = { url: "https://login.test/", attempt: "attempt" };

test("signs in, keeps the session private and never shows it to the page", async () => {
  const t = await setup({ kind: "callback", url: CALLBACK }, (path, init) => {
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer code");
    if (path.endsWith("start")) return ok(START);
    expect(JSON.parse(String(init.body))).toEqual({ attempt: "attempt", callback: CALLBACK });
    return ok(account(1));
  });
  expect((await t.post("/live/sign-in", { account: "blackbaud", username: "student" })).status).toBe(202);
  const status = await t.settled();
  expect(status).toMatchObject({ linked: true, signIn: { state: "idle" } });
  expect(JSON.stringify(status)).not.toContain("session-1");
  expect(await t.session.read()).toEqual(account(1));
  const file = await stat(join(t.folder, "data", "blackbaud.json"));
  expect(file.mode & 0o777).toBe(0o600);
  await t.post("/live/sign-out", { account: "blackbaud" });
  expect(await t.session.read()).toBeUndefined();
});

test("a closed window says so and saves nothing", async () => {
  const t = await setup({ kind: "closed" }, () => ok(START));
  await t.post("/live/sign-in", { account: "blackbaud", username: "student" });
  const status = await t.settled();
  expect(status.signIn).toEqual({
    state: "failed",
    message: "The sign-in window was closed before it finished.",
  });
  expect(status.linked).toBe(false);
});

test("a cancelled sign-in can't finish later", async () => {
  let arrive!: (end: WindowEnd) => void;
  const t = await setup(new Promise<WindowEnd>((r) => (arrive = r)), (path) =>
    path.endsWith("start") ? ok(START) : ok(account(1)),
  );
  await t.post("/live/sign-in", { account: "blackbaud", username: "student" });
  await Bun.sleep(20);
  await t.post("/live/sign-out", { account: "blackbaud" });
  arrive({ kind: "callback", url: CALLBACK });
  await Bun.sleep(20);
  expect(await t.session.read()).toBeUndefined();
  expect(t.calls.some((c) => c.endsWith("finish"))).toBe(false);
});

const refused = {
  ...EMPTY,
  sources: [{ id: "corvus", name: "Blackbaud", ok: false, reason: "permission" }],
};
const working = { ...EMPTY, sources: [{ id: "corvus", name: "Blackbaud", ok: true }] };

test("two reads at once renew the session once", async () => {
  let renewals = 0;
  const t = await setup({ kind: "closed" }, (path, init) => {
    if (path.endsWith("renew")) return ok(account(++renewals + 1));
    const used = (init.headers as Record<string, string>)["x-talon-blackbaud-session"];
    return ok(used === "session-2" ? working : refused);
  });
  await t.session.save(account(1));
  const both = await Promise.all([t.get("/live/homework"), t.get("/live/homework")]);
  for (const r of both) expect(((await r.json()) as any).snapshot.sources[0].ok).toBe(true);
  expect(renewals).toBe(1);
  expect(await t.session.read()).toEqual(account(2));
});

test("a spent sign-in asks for a new one", async () => {
  const t = await setup({ kind: "closed" }, (path) =>
    path.endsWith("renew") ? ok({ error: "expired" }, 401) : ok(refused),
  );
  await t.session.save(account(1));
  expect((await t.homework()).sources).toEqual([
    {
      id: "corvus",
      name: "Blackbaud",
      ok: false,
      message: "Your Blackbaud sign-in ran out. Link it again.",
    },
  ]);
  expect(await t.session.read()).toBeUndefined();
  expect((await t.get("/live/homework")).status).toBe(401);
});

test("a service that's down keeps the sign-in", async () => {
  const t = await setup({ kind: "closed" }, () => ok({}, 503));
  await t.session.save(account(1));
  expect((await t.homework()).sources[0]).toMatchObject({ id: "corvus", ok: false });
  expect(await t.session.read()).toEqual(account(1));
});

test("other sites can't use the helper, and files outside the app stay private", async () => {
  const t = await setup({ kind: "closed" }, () => ok(START));
  const other = await t.post(
    "/live/sign-in",
    { account: "blackbaud", username: "student" },
    { origin: "https://example.com" },
  );
  expect(other.status).toBe(403);
  await t.session.save(account(1));
  expect(await (await t.get("/")).text()).toContain("Talon");
  expect((await t.get("/..%2f..%2fetc%2fpasswd")).status).toBe(404);
  expect((await t.post("/live/sign-in", { account: "blackbaud", username: " " })).status).toBe(400);
  expect((await t.post("/live/sign-in", { username: "student" })).status).toBe(400);
  expect((await t.post("/live/sign-out")).status).toBe(400);
});

/** A Classroom connection that keeps its login in memory. */
function fakeClassroom(over: Partial<Classroom> = {}) {
  let login = false;
  const classroom: Classroom = {
    ready: async () => true,
    linked: async () => login,
    signIn: () => ({ done: Promise.resolve((login = true)), cancel() {} }),
    read: async () => ({ ...EMPTY, announcements: [{ id: "google-1" } as never] }),
    signOut: async () => void (login = false),
    ...over,
  };
  return classroom;
}
const link = (t: Awaited<ReturnType<typeof setup>>) =>
  t.post("/live/sign-in", { account: "google" });

test("Google Classroom links, reads and signs out without touching Blackbaud", async () => {
  const t = await setup({ kind: "closed" }, () => ok(working), fakeClassroom());
  await t.session.save(account(1));
  expect((await link(t)).status).toBe(202);
  expect(await t.settled("google")).toMatchObject({ linked: true, signIn: { state: "idle" } });
  const both = await t.homework();
  expect(both.sources.map((s: any) => [s.id, s.ok])).toEqual([
    ["corvus", true],
    ["merlin", true],
  ]);
  expect(both.announcements).toEqual([{ id: "google-1" }]);
  await t.post("/live/sign-out", { account: "google" });
  expect((await t.settled("google")).linked).toBe(false);
  expect((await t.settled("blackbaud")).linked).toBe(true);
});

test("one account failing leaves the other one's homework", async () => {
  const t = await setup(
    { kind: "closed" },
    () => ok({}, 503),
    fakeClassroom({ linked: async () => true }),
  );
  await t.session.save(account(1));
  const both = await t.homework();
  expect(both.sources.map((s: any) => s.ok)).toEqual([false, true]);
  expect(both.announcements).toHaveLength(1);
});

test("an expired Google login is dropped and says so", async () => {
  const t = await setup(
    { kind: "closed" },
    () => ok(START),
    fakeClassroom({ read: () => Promise.reject(new LoginExpired()) }),
  );
  await link(t);
  await t.settled("google");
  expect((await t.homework()).sources[0].message).toBe(
    "Your Google sign-in ran out. Link it again.",
  );
  expect((await t.settled("google")).linked).toBe(false);
});

test("a Google page that's left unfinished says so", async () => {
  const t = await setup(
    { kind: "closed" },
    () => ok(START),
    fakeClassroom({ signIn: () => ({ done: Promise.resolve(false), cancel() {} }) }),
  );
  await link(t);
  expect(await t.settled("google")).toMatchObject({ linked: false, signIn: { state: "failed" } });
});

test("signing out stops a Google sign-in that's still open", async () => {
  let cancelled = false;
  const t = await setup(
    { kind: "closed" },
    () => ok(START),
    fakeClassroom({
      signIn: () => ({ done: new Promise(() => {}), cancel: () => (cancelled = true) }),
    }),
  );
  await link(t);
  await t.post("/live/sign-out", { account: "google" });
  expect(cancelled).toBe(true);
  expect((await t.settled("google")).signIn.state).toBe("idle");
});

test("an account that isn't set up here can't be linked", async () => {
  const t = await setup({ kind: "closed" }, () => ok(START));
  expect((await link(t)).status).toBe(503);
  expect(await t.settled("google")).toMatchObject({ ready: false, linked: false });
});
