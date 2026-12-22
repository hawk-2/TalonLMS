// Links Blackbaud from a hosted copy of Talon, where no helper runs. The sign-in opens in its own
// tab, and the school session is kept in this browser.
import {
  AccountError,
  finishSignIn,
  isBlackbaudCallback,
  loadSnapshot,
  openSignInPopup,
  startSignIn,
  waitForCallback,
  type Account,
} from "@hawk2/osprey";
import type { SchoolHomework } from "../core/live/index.ts";
import type { AccountStatus, HelperStatus } from "./live.ts";

const KEY = "talon-blackbaud";
/** Blackbaud attempts run out after a while, and so does this wait. */
const WAIT_MS = 10 * 60_000;

let signIn: AccountStatus["signIn"] = { state: "idle" };
let cancel: (() => void) | undefined;
let attemptNumber = 0;
let available: boolean | undefined;
/** Whether the site's model service answered, and when it was last asked. */
let ai = false;
let aiAsked = 0;

/** The site sends /ai/ to its model service. A copy put online without one answers with a page, which reads as no. */
async function checkAi() {
  if (ai || Date.now() - aiAsked < 60_000) return;
  aiAsked = Date.now();
  try {
    const reply = await fetch("/ai/healthz", { signal: AbortSignal.timeout(6000) });
    ai = reply.ok && ((await reply.json()) as { ok?: unknown }).ok === true;
  } catch {
    ai = false;
  }
}

// Some cross-site frames cannot access browser storage. Keep their session
// only for the lifetime of this document.
let temporary: Account | undefined;
function saved(): Account | undefined {
  if (temporary) return temporary;
  try {
    const account = JSON.parse(localStorage.getItem(KEY) ?? "null") as Account | null;
    const b = account?.blackbaud;
    return b?.session && b.renewal && b.instance ? { teamCode: "", blackbaud: b } : undefined;
  } catch {
    return undefined;
  }
}
function save(account: Account) {
  try {
    localStorage.setItem(KEY, JSON.stringify(account));
    temporary = undefined;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "SecurityError")) throw error;
    temporary = account;
  }
}
function forget() {
  temporary = undefined;
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "SecurityError")) throw error;
  }
}

const request = (url: string, init: RequestInit = {}) => {
  const limit = AbortSignal.timeout(60_000);
  return fetch(url, {
    ...init,
    redirect: "error",
    signal: init.signal ? AbortSignal.any([init.signal, limit]) : limit,
  });
};
const explain = (error: unknown) =>
  error instanceof AccountError && !["unavailable", "bad-code"].includes(error.kind)
    ? error.message
    : "Talon couldn't reach the school service. Try again.";

/** Null when this copy was put online without a relay, and so can't link anything. */
export async function status(): Promise<HelperStatus | null> {
  if (available === undefined) {
    try {
      const reply = await fetch("/signin/config.json", { signal: AbortSignal.timeout(5000) });
      available = Boolean(((await reply.json()) as { relay?: string }).relay);
    } catch {
      return null;
    }
  }
  if (!available) return null;
  await checkAi();
  return current();
}

const current = (): HelperStatus => ({
  helper: true,
  hosted: true,
  ai,
  accounts: [
    { id: "blackbaud", name: "Blackbaud", ready: true, linked: Boolean(saved()), signIn },
    {
      id: "google",
      name: "Google Classroom",
      ready: false,
      linked: false,
      signIn: { state: "idle" },
    },
  ],
});

/** Call this straight from the button press, or the browser blocks the new tab. */
export async function link(username: string, manual = false): Promise<HelperStatus> {
  cancel?.();
  const mine = ++attemptNumber;
  const tab = manual ? null : openSignInPopup();
  if (!manual && !tab)
    throw new Error("Your browser blocked the sign-in tab. Allow pop-ups, then try again.");
  signIn = { state: "waiting" };
  cancel = () => tab?.close();
  try {
    const { url, attempt } = await startSignIn(request, "", "", username);
    if (mine !== attemptNumber) return current();
    if (!tab) {
      signIn = { state: "waiting", url };
      const timer = setTimeout(() => {
        if (mine !== attemptNumber) return;
        cancel?.();
        signIn = { state: "failed", message: "Sign-in expired. Try again." };
      }, WAIT_MS);
      manualAttempt = { mine, attempt };
      cancel = () => {
        clearTimeout(timer);
        manualAttempt = undefined;
      };
      return current();
    }
    void finish(tab, mine, attempt);
    tab.location.href = `/signin/#${new URLSearchParams({ url, attempt })}`;
  } catch (error) {
    if (mine === attemptNumber) {
      tab?.close();
      signIn = { state: "failed", message: explain(error) };
    }
  }
  return current();
}

async function finish(tab: Window, mine: number, attempt: string) {
  const callback = await new Promise<string | undefined>((resolve) => {
    const started = Date.now();
    const settle = (url?: string) => {
      clearInterval(timer);
      stop();
      resolve(url);
    };
    const stop = waitForCallback(attempt, settle);
    const timer = setInterval(() => {
      // Closing and sending can happen together, so the address gets a moment to arrive.
      if (tab.closed || Date.now() - started > WAIT_MS) {
        clearInterval(timer);
        setTimeout(settle, 500);
      }
    }, 500);
    cancel = () => {
      settle();
      tab?.close();
    };
  });
  if (mine !== attemptNumber) return;
  tab?.close();
  if (!callback) {
    signIn = { state: "failed", message: "The sign-in tab was closed before it finished." };
    return;
  }
  await complete(mine, attempt, callback);
}

let manualAttempt: { mine: number; attempt: string } | undefined;

export async function paste(callback: string) {
  if (!manualAttempt) throw new Error("Start sign-in again.");
  if (
    !isBlackbaudCallback(callback) ||
    !new URL(callback).searchParams.get("state") ||
    !new URL(callback).searchParams.get("code")
  )
    throw new Error("Paste the full Blackbaud callback URL with code and state.");
  const { mine, attempt } = manualAttempt;
  cancel?.();
  await complete(mine, attempt, callback);
  return current();
}

async function complete(mine: number, attempt: string, callback: string) {
  signIn = { state: "finishing" };
  try {
    const blackbaud = await finishSignIn(request, "", "", attempt, callback);
    if (mine !== attemptNumber) return;
    save({ teamCode: "", blackbaud });
    signIn = { state: "idle" };
  } catch (error) {
    if (mine === attemptNumber) signIn = { state: "failed", message: explain(error) };
  }
}

export async function unlink(): Promise<HelperStatus> {
  attemptNumber++;
  cancel?.();
  cancel = undefined;
  signIn = { state: "idle" };
  forget();
  return current();
}

const failed = (message: string): SchoolHomework => ({
  sources: [{ id: "corvus", name: "Blackbaud", ok: false, message }],
  assignments: [],
  announcements: [],
});

/** Renewals work once, so two tabs never read at the same time. */
export async function read(): Promise<SchoolHomework> {
  return !temporary && navigator.locks ? await navigator.locks.request(KEY, readNow) : readNow();
}

async function readNow(): Promise<SchoolHomework> {
  const account = saved();
  if (!account) throw new Error("Link your school first.");
  let latest = account;
  let expired = false;
  /** False once the student has signed out or linked again while this was running. */
  const still = () => saved()?.blackbaud?.renewal === latest.blackbaud?.renewal;
  try {
    const snapshot = await loadSnapshot(
      request,
      "",
      account,
      (next) => {
        if (!still()) return;
        latest = next;
        save(next);
      },
      undefined,
      { onExpired: () => (expired = true) },
    );
    if (!expired) return snapshot;
    if (still()) forget();
    return failed("Your Blackbaud sign-in ran out. Link it again.");
  } catch (error) {
    return failed(explain(error));
  }
}
