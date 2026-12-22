import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import type { Readable, Writable } from "node:stream";
import { isBlackbaudCallback, isGoogleBlock } from "@hawk/lms-client";

const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

export type WindowEnd =
  | { kind: "callback"; url: string }
  | { kind: "blocked" }
  | { kind: "closed" }
  | { kind: "unavailable" };

export interface SignInWindow {
  result: Promise<WindowEnd>;
  close(): void;
}

export type OpenSignIn = (url: string) => SignInWindow;

/** The only address held back. Everything else loads as it would in any Chrome window. */
export const CALLBACK_PATTERN = "https://sts.sky.blackbaud.com/azureadb2c/v2/callback/bbid*";

export const findChrome = (given = process.env.CHROME_PATH) =>
  given ? (existsSync(given) ? given : undefined) : CHROME_PATHS.find((p) => existsSync(p));

/**
 * Opens the school's own sign-in page in a separate Chrome profile and waits for the address it
 * redirects to. It reads page addresses only: never the page, a form or a keystroke. Chrome is
 * controlled over a private pipe, so no debugging port is opened on this computer.
 */
export function chromeSignIn(options: {
  profile: string;
  chrome?: string;
  args?: string[];
}): OpenSignIn {
  return (url) => {
    const chrome = options.chrome ?? findChrome();
    if (!chrome) return { result: Promise.resolve({ kind: "unavailable" }), close() {} };
    let child: ChildProcess;
    try {
      child = spawn(
        chrome,
        [
          `--user-data-dir=${options.profile}`,
          "--remote-debugging-pipe",
          "--no-first-run",
          "--no-default-browser-check",
          "--window-size=560,760",
          ...(options.args ?? []),
          "about:blank",
        ],
        { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
      );
    } catch {
      return { result: Promise.resolve({ kind: "unavailable" }), close() {} };
    }
    const input = child.stdio[3] as Writable;
    const output = child.stdio[4] as Readable;
    let nextId = 0;
    let settled = false;
    let opened = false;
    let settle!: (end: WindowEnd) => void;
    const result = new Promise<WindowEnd>((resolve) => (settle = resolve));
    const send = (method: string, params: object = {}, sessionId?: string) => {
      try {
        input.write(`${JSON.stringify({ id: ++nextId, method, params, sessionId })}\0`);
      } catch {
        /* Chrome has gone; its exit ends the attempt. */
      }
    };
    const finish = (end: WindowEnd) => {
      if (settled) return;
      settled = true;
      settle(end);
      send("Browser.close");
      // Browser.close saves the profile first. This is for a Chrome that doesn't answer it.
      setTimeout(() => child.kill(), 3000).unref();
    };
    const see = (address: unknown) => {
      if (typeof address !== "string") return;
      if (isBlackbaudCallback(address)) finish({ kind: "callback", url: address });
      else if (isGoogleBlock(address)) finish({ kind: "blocked" });
    };
    const onMessage = (text: string) => {
      const m = JSON.parse(text) as { method?: string; params?: any; sessionId?: string };
      if (m.method === "Target.attachedToTarget") {
        const { sessionId, targetInfo } = m.params;
        if (targetInfo.type === "page") {
          send("Fetch.enable", { patterns: [{ urlPattern: CALLBACK_PATTERN }] }, sessionId);
          if (!opened) {
            opened = true;
            send("Page.navigate", { url }, sessionId);
          }
        }
        send("Runtime.runIfWaitingForDebugger", {}, sessionId);
      } else if (m.method === "Fetch.requestPaused") {
        // The code in this address works once, so Blackbaud's page must not use it first.
        const requestId = m.params.requestId;
        if (isBlackbaudCallback(m.params.request.url)) {
          send("Fetch.failRequest", { requestId, errorReason: "Aborted" }, m.sessionId);
          see(m.params.request.url);
        } else send("Fetch.continueRequest", { requestId }, m.sessionId);
      } else if (m.method === "Target.targetInfoChanged") {
        if (m.params.targetInfo.type === "page") see(m.params.targetInfo.url);
      }
    };
    let rest = Buffer.alloc(0);
    output.on("data", (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      for (let end = rest.indexOf(0); end >= 0; end = rest.indexOf(0)) {
        const text = rest.subarray(0, end).toString("utf8");
        rest = rest.subarray(end + 1);
        try {
          onMessage(text);
        } catch {
          /* One odd message is no reason to stop watching. */
        }
      }
    });
    input.on("error", () => {});
    output.on("error", () => {});
    child.on("error", () => finish({ kind: "unavailable" }));
    child.on("exit", () => finish({ kind: "closed" }));
    send("Target.setDiscoverTargets", { discover: true });
    send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    return { result, close: () => finish({ kind: "closed" }) };
  };
}
