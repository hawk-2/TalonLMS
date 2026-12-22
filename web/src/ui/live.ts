import type { SchoolHomework } from "../core/live/index.ts";
import type { GenerateQuestions } from "../core/learning/index.ts";
import type { Candidate, Proposer } from "../core/test-dates/index.ts";

export type AccountId = "blackbaud" | "google";
export interface AccountStatus {
  id: AccountId;
  name: string;
  /** False when this copy of Talon hasn't been set up for it. */
  ready: boolean;
  linked: boolean;
  signIn: { state: "idle" | "waiting" | "finishing" | "failed"; message?: string; url?: string };
}
/** What can be linked, from the helper on this computer or the hosted copy of Talon. */
export interface HelperStatus {
  helper: true;
  /** True on a website, where the sign-in opens in a new tab. */
  hosted?: true;
  ai: boolean;
  accounts: AccountStatus[];
}

export type Mode = "demo" | "live";
const MODE_KEY = "talon-mode";
const LINKED_KEY = "talon-linked";

/**
 * What opens: the student's own homework if they have been here before, and otherwise the linking
 * screen. Mock data opens only where it was turned on: it lasts for that tab, so the next visit
 * never starts in it. A linked school always wins over it.
 */
export function openMode(
  url: string,
  storage: Pick<Storage, "getItem"> | undefined,
  tab: Pick<Storage, "getItem" | "setItem"> | undefined,
): { mode: Mode; begun: boolean } {
  const params = new URL(url).searchParams;
  if (params.has("scene")) return { mode: "demo", begun: true };
  const asked = params.get("mode") === "demo";
  try {
    if (storage?.getItem(LINKED_KEY)) return { mode: "live", begun: true };
    if (asked) tab?.setItem(MODE_KEY, "demo");
    if (asked || tab?.getItem(MODE_KEY) === "demo") return { mode: "demo", begun: true };
    return { mode: "live", begun: storage?.getItem(MODE_KEY) === "live" };
  } catch {
    return { mode: asked ? "demo" : "live", begun: false };
  }
}

/** Remembers the choice: mock data for this tab, the rest for later visits. False if it can't. */
export function rememberMode(mode: Mode | "connect"): boolean {
  try {
    if (mode === "demo") {
      sessionStorage.setItem(MODE_KEY, "demo");
      return true;
    }
    sessionStorage.removeItem(MODE_KEY);
    if (mode === "connect") localStorage.removeItem(MODE_KEY);
    else localStorage.setItem(MODE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}
export function rememberLinked(linked: boolean) {
  try {
    if (linked) localStorage.setItem(LINKED_KEY, "1");
    else localStorage.removeItem(LINKED_KEY);
  } catch {
    /* The helper is asked again on the next visit. */
  }
}

const post = (path: string, body: object, ms: number) =>
  fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });

const isStatus = (v: unknown): v is HelperStatus =>
  typeof v === "object" &&
  v !== null &&
  (v as { helper?: unknown }).helper === true &&
  Array.isArray((v as { accounts?: unknown }).accounts);

/** The helper only ever runs on the student's own computer. A website links in the browser. */
const onThisComputer = () => ["127.0.0.1", "localhost"].includes(location.hostname);
/** Loaded with the first status, so a button press can open the sign-in tab straight away. */
let hosted: typeof import("./hosted.ts") | undefined;

export async function helperStatus(): Promise<HelperStatus | null> {
  if (!onThisComputer()) {
    try {
      hosted ??= await import("./hosted.ts");
      return await hosted.status();
    } catch {
      return null;
    }
  }
  try {
    const response = await fetch("/live/status", { signal: AbortSignal.timeout(5000) });
    const value: unknown = await response.json();
    return isStatus(value) ? value : null;
  } catch {
    return null;
  }
}

async function change(path: string, body: object): Promise<HelperStatus> {
  let value: unknown;
  try {
    value = await (await post(path, body, 10_000)).json();
  } catch {
    throw new Error("Talon's helper stopped. Start it again on this computer.");
  }
  if (isStatus(value)) return value;
  const error = (value as { error?: unknown } | null)?.error;
  throw new Error(
    typeof error === "string" ? error : "Too many tries. Wait a minute, then try again.",
  );
}
export const pasteCallback = (url: string) => hosted!.paste(url);
export const signIn = (account: AccountId, username = "", manual = false) =>
  hosted
    ? hosted.link(username, manual)
    : change("/live/sign-in", { account, ...(username ? { username } : {}) });
export const signOut = (account: AccountId) =>
  hosted ? hosted.unlink() : change("/live/sign-out", { account });

export async function readHomework(): Promise<SchoolHomework> {
  if (hosted) return hosted.read();
  let value: { snapshot?: SchoolHomework; error?: unknown };
  try {
    const response = await fetch("/live/homework", { signal: AbortSignal.timeout(60_000) });
    value = await response.json();
  } catch {
    throw new Error("Talon couldn't read your homework. Check your connection and try again.");
  }
  if (!value.snapshot)
    throw new Error(typeof value.error === "string" ? value.error : "Your homework didn't load.");
  return value.snapshot;
}

export const askQuestions: GenerateQuestions = async (input) => {
  const { questions } = (await (await post("/quiz", input, 60_000)).json()) as {
    questions?: unknown;
  };
  return Array.isArray(questions) ? questions : [];
};

export const askDates: Proposer = async (source, timeZone) => {
  const reply = (await (await post("/test-dates", { ...source, timeZone }, 30_000)).json()) as {
    ok?: boolean;
    candidates?: Candidate[];
  };
  return reply.ok && Array.isArray(reply.candidates) ? reply.candidates : null;
};
