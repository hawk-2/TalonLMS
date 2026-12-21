import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";
import { createGatewayServer, createHandler, limiter, type Route } from "@hawk/gateway-kit";
import {
  AccountError,
  finishSignIn,
  loadSnapshot,
  startSignIn,
  type Account,
  type Blackbaud,
  type Snapshot,
} from "@hawk/lms-client";
import { estimateRoute } from "../estimates/server.ts";
import type { Rater } from "../estimates/rating.ts";
import { quizRoute } from "../quiz/server.ts";
import { testDatesRoute } from "../test-dates/server.ts";
import type { GenerateQuestions } from "../../web/src/core/learning/index.ts";
import type { Proposer } from "../../web/src/core/test-dates/index.ts";
import type { OpenSignIn } from "./chrome.ts";
import { LoginExpired, type Classroom } from "./google.ts";

/** Keeps the school session on this computer, readable by this user only. */
export interface SessionStore {
  read(): Promise<Blackbaud | undefined>;
  save(value: Blackbaud): Promise<void>;
  clear(): Promise<void>;
}

export function fileSession(folder: string): SessionStore {
  const file = join(folder, "blackbaud.json");
  return {
    async read() {
      try {
        const v = JSON.parse(await readFile(file, "utf8")) as Partial<Blackbaud>;
        return v.session && v.renewal && v.instance ? (v as Blackbaud) : undefined;
      } catch {
        return undefined;
      }
    },
    async save(value) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      // Written beside the old file, then swapped in: a renewal that is lost can't be used again.
      const next = `${file}.next`;
      await writeFile(next, JSON.stringify(value), { mode: 0o600 });
      await chmod(next, 0o600);
      await rename(next, file);
    },
    clear: () => rm(file, { force: true }),
  };
}

export type AccountId = "blackbaud" | "google";
export interface SignInStatus {
  state: "idle" | "waiting" | "finishing" | "failed";
  message?: string;
}
export interface AccountStatus {
  id: AccountId;
  name: string;
  /** False when this copy of Talon hasn't been set up for it. */
  ready: boolean;
  linked: boolean;
  signIn: SignInStatus;
}
export interface LiveStatus {
  helper: true;
  ai: boolean;
  accounts: AccountStatus[];
}

export interface LiveOptions {
  gateway?: string;
  teamCode?: string;
  session: SessionStore;
  openSignIn: OpenSignIn;
  classroom?: Classroom;
  fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Absent without a model key. The app then uses its fixed estimates and offers no quiz. */
  ai?: { rater: Rater; generate: GenerateQuestions; propose: Proposer };
  webRoot: string;
  signInTimeoutMs?: number;
}

const ENDED = {
  closed: "The sign-in window was closed before it finished.",
  blocked: "Google wouldn't sign in from this window. Use your Blackbaud password there instead.",
  unavailable: "Talon couldn't open Google Chrome. Install it, then try again.",
} as const;
const GOOGLE_FAILED = "Google sign-in didn't finish. Try again, and leave every permission ticked.";

/** One account's sign-in. Starting or stopping it makes any older attempt count for nothing. */
class SignIn {
  status: SignInStatus = { state: "idle" };
  private number = 0;
  private cancel?: () => void;
  stop() {
    this.number++;
    this.cancel?.();
    this.cancel = undefined;
    this.status = { state: "idle" };
  }
  /** `run` returns a message when it failed, and nothing when the account is linked. */
  async start(
    run: (attempt: {
      current: () => boolean;
      onCancel: (cancel: () => void) => void;
      finishing: () => void;
    }) => Promise<string | undefined>,
    failure: (error: unknown) => string,
  ) {
    this.stop();
    const mine = this.number;
    const current = () => mine === this.number;
    this.status = { state: "waiting" };
    let message: string | undefined;
    try {
      message = await run({
        current,
        onCancel: (cancel) => (this.cancel = cancel),
        finishing: () => (this.status = { state: "finishing" }),
      });
    } catch (error) {
      message = failure(error);
    }
    if (!current()) return;
    this.cancel = undefined;
    this.status = message ? { state: "failed", message } : { state: "idle" };
  }
}

type SourceRead = Pick<Snapshot, "assignments" | "announcements" | "materials"> & {
  sources: (Snapshot["sources"][number] & { message?: string })[];
};
const failed = (id: string, name: string, message: string): SourceRead => ({
  sources: [{ id, name, ok: false, message }],
  assignments: [],
  announcements: [],
  materials: [],
});

export function liveRoutes(options: LiveOptions): Route[] {
  const { gateway, teamCode = "", session, openSignIn, classroom } = options;
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const signIns = { blackbaud: new SignIn(), google: new SignIn() };
  let reading: Promise<{ status: number; body: unknown }> | undefined;

  const failure = (error: unknown) =>
    error instanceof AccountError
      ? error.message
      : "Talon couldn't reach the school service. Try again.";

  const linkBlackbaud = (username: string) =>
    signIns.blackbaud.start(async ({ current, onCancel, finishing }) => {
      const { url, attempt } = await startSignIn(fetchFn, gateway!, teamCode, username);
      if (!current()) return;
      if (!url.startsWith("https://")) throw new Error("unexpected address");
      const window = openSignIn(url);
      onCancel(() => window.close());
      const timer = setTimeout(() => window.close(), options.signInTimeoutMs ?? 10 * 60_000);
      const end = await window.result;
      clearTimeout(timer);
      if (!current()) return;
      if (end.kind !== "callback") return ENDED[end.kind];
      finishing();
      const account = await finishSignIn(fetchFn, gateway!, teamCode, attempt, end.url);
      if (current()) await session.save(account);
    }, failure);

  const linkGoogle = () =>
    signIns.google.start(
      async ({ onCancel }) => {
        const { done, cancel } = classroom!.signIn();
        onCancel(cancel);
        return (await done) ? undefined : GOOGLE_FAILED;
      },
      () => GOOGLE_FAILED,
    );

  async function readBlackbaud(): Promise<SourceRead | undefined> {
    const blackbaud = await session.read();
    if (!gateway || !blackbaud) return;
    let expired = false;
    let latest = blackbaud;
    try {
      const snapshot: Snapshot = await loadSnapshot(
        fetchFn,
        gateway,
        { teamCode, blackbaud },
        async (next: Account) => {
          latest = next.blackbaud!;
          await session.save(latest);
        },
        AbortSignal.timeout(45_000),
        { onExpired: () => (expired = true) },
      );
      if (!expired) return snapshot;
      // Leave a sign-in that finished while this read was running.
      if ((await session.read())?.renewal === latest.renewal) await session.clear();
      return failed("corvus", "Blackbaud", "Your Blackbaud sign-in ran out. Link it again.");
    } catch (error) {
      return failed("corvus", "Blackbaud", failure(error));
    }
  }

  async function readGoogle(): Promise<SourceRead | undefined> {
    if (!classroom || !(await classroom.linked())) return;
    const name = "Google Classroom";
    try {
      const records = await classroom.read();
      return { sources: [{ id: "merlin", name, ok: true }], ...records };
    } catch (error) {
      if (!(error instanceof LoginExpired))
        return failed("merlin", name, "Talon couldn't read Google Classroom. Try again.");
      await classroom.signOut();
      return failed("merlin", name, "Your Google sign-in ran out. Link it again.");
    }
  }

  async function read(): Promise<{ status: number; body: unknown }> {
    const reads = (await Promise.all([readBlackbaud(), readGoogle()])).filter((r) => !!r);
    if (!reads.length) return { status: 401, body: { error: "Link your school first." } };
    return {
      status: 200,
      body: {
        snapshot: {
          sources: reads.flatMap((r) => r.sources),
          assignments: reads.flatMap((r) => r.assignments),
          announcements: reads.flatMap((r) => r.announcements),
          materials: reads.flatMap((r) => r.materials ?? []),
        },
      },
    };
  }

  const status = async () =>
    ({
      helper: true,
      ai: Boolean(options.ai),
      accounts: [
        {
          id: "blackbaud",
          name: "Blackbaud",
          ready: Boolean(gateway),
          linked: Boolean(gateway && (await session.read())),
          signIn: signIns.blackbaud.status,
        },
        {
          id: "google",
          name: "Google Classroom",
          ready: Boolean(await classroom?.ready()),
          linked: Boolean(await classroom?.linked()),
          signIn: signIns.google.status,
        },
      ],
    }) satisfies LiveStatus;
  const starts = limiter({ max: 6, windowMs: 60_000 });
  const fields = (body: string | undefined): { account?: unknown; username?: unknown } => {
    try {
      return (JSON.parse(body ?? "") ?? {}) as object;
    } catch {
      return {};
    }
  };
  const unknown = { status: 400, body: { error: "Choose Blackbaud or Google Classroom." } };
  const missing = {
    status: 503,
    body: { error: "This copy of Talon isn't set up for that account yet." },
  };

  return [
    {
      method: "GET",
      path: "/live/status",
      handler: async () => ({ status: 200, body: await status() }),
    },
    {
      method: "POST",
      path: "/live/sign-in",
      bodyLimit: 1000,
      limiter: () => starts(),
      handler: async ({ body }) => {
        const { account, username } = fields(body);
        if (account === "google") {
          if (!(await classroom?.ready())) return missing;
          void linkGoogle();
          return { status: 202, body: await status() };
        }
        if (account !== "blackbaud") return unknown;
        if (!gateway) return missing;
        if (typeof username !== "string" || !username.trim() || username.length > 200)
          return { status: 400, body: { error: "Enter your school username or email." } };
        void linkBlackbaud(username.trim());
        return { status: 202, body: await status() };
      },
    },
    {
      method: "POST",
      path: "/live/sign-out",
      bodyLimit: 1000,
      handler: async ({ body }) => {
        const { account } = fields(body);
        if (account !== "blackbaud" && account !== "google") return unknown;
        signIns[account].stop();
        if (account === "blackbaud") await session.clear();
        else await classroom?.signOut();
        return { status: 200, body: await status() };
      },
    },
    {
      method: "GET",
      path: "/live/homework",
      handler: () => {
        // Blackbaud renewals work once, so two reads never run together.
        reading ??= read().finally(() => (reading = undefined));
        return reading;
      },
    },
    ...(options.ai
      ? [
          estimateRoute(options.ai.rater),
          quizRoute(options.ai.generate),
          testDatesRoute(options.ai.propose),
        ]
      : []),
  ] as Route[];
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

/** Serves the built app and the live routes on this computer only. */
export async function startLiveServer(options: LiveOptions & { port?: number }) {
  const routes = liveRoutes(options);
  const paths = new Set(routes.map((r) => r.path));
  const api = createHandler({ webOrigins: [], routes });
  const server = createGatewayServer(async (request: any, response: any) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (paths.has(path) || path.startsWith("/live/") || request.method !== "GET")
      return api(request, response);
    try {
      const wanted = normalize(decodeURIComponent(path === "/" ? "/index.html" : path));
      const file = join(options.webRoot, wanted);
      if (!file.startsWith(options.webRoot + sep)) throw new Error("outside the app");
      const data = await readFile(file);
      response.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-cache",
        "content-security-policy": "frame-ancestors 'self'",
      });
      response.end(data);
    } catch {
      response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4190, "127.0.0.1", () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
