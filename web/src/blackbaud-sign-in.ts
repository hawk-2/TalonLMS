import { isTauri } from "@tauri-apps/api/core";
import { LitElement, html } from "lit";
import {
  AccountError,
  askChat,
  finishSignIn,
  isBlackbaudCallback,
  loadSnapshot,
  startSignIn,
  type Account,
} from "../../mobile/src/data/account";
import type { Workspace } from "../../mobile/src/data/chat-workspace";
import type { Records } from "../../mobile/lmspec/direct.mjs";
import type { AssignmentCapabilities, AssignmentDetail, Progress } from "./blackbaud-assignment";

const configuredGateway = (import.meta.env.VITE_TALON_GATEWAY ?? "https://talon-hawk2.fly.dev").replace(/\/+$/, "");
const gateway = import.meta.env.DEV ? "" : configuredGateway;
const storageKey = `talon.blackbaud.v1:${configuredGateway || location.origin}`;
const configuredProxy = (import.meta.env.VITE_TALON_SIGNIN_PROXY ?? "/signin-proxy/").trim();
// The desktop window has no service workers, so sign-in there happens in the system browser.
const signinProxy = isTauri() || configuredProxy === "off" ? "" : configuredProxy.replace(/\/+$/, "");
const gatewayFetch = (url: RequestInfo | URL, init?: RequestInit) => {
  const timeout = AbortSignal.timeout(120_000);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(url, { ...init, redirect: "error", signal });
};

type BrowserAccount = Account & { historyOwner?: string };
type SignInAttempt = { url: string; attempt: string; teamCode: string; username: string };

function savedAccount(): BrowserAccount | undefined {
  try {
    const account = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (typeof account?.teamCode !== "string" || !account.teamCode) return;
    const blackbaud = account.blackbaud;
    if (blackbaud && [blackbaud.session, blackbaud.renewal, blackbaud.instance]
      .every((value) => typeof value === "string" && value)) return account;
  } catch {
    // Storage can be disabled or contain malformed data.
  }
}

export const hasSavedBlackbaudSignIn = () => Boolean(savedAccount());

function storeAccount(account?: BrowserAccount) {
  try {
    if (account) localStorage.setItem(storageKey, JSON.stringify(account));
    else localStorage.removeItem(storageKey);
  } catch {
    // The account can still be used in this window if storage is unavailable.
  }
}

export type BlackbaudState = {
  signedIn: boolean;
  records?: Records;
  historyKey?: string;
  syncing: boolean;
  capabilities?: AssignmentCapabilities;
  error: string;
};

export class BlackbaudSignIn extends LitElement {
  static properties = {
    pending: { state: true },
    error: { state: true },
    attempt: { state: true },
    account: { state: true },
    records: { state: true },
  };

  private pending = false;
  private error = "";
  private attempt?: SignInAttempt;
  private account?: BrowserAccount;
  private records?: Records;
  private capabilities?: AssignmentCapabilities;

  createRenderRoot() {
    return this;
  }

  private onStorage = (event: StorageEvent) => {
    if (event.key === storageKey && event.newValue === null && this.account) {
      this.account = undefined;
      this.records = undefined;
      this.notify();
    }
    if (event.key === "talon.signin.callback" && event.newValue) {
      try { this.onProxyCallback(JSON.parse(event.newValue)); } catch {}
    }
  };
  private proxyBc?: BroadcastChannel;

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("storage", this.onStorage);
    try {
      this.proxyBc = new BroadcastChannel("talon-signin");
      this.proxyBc.onmessage = (event) => this.onProxyCallback(event.data);
    } catch {}
  }

  disconnectedCallback() {
    window.removeEventListener("storage", this.onStorage);
    try { this.proxyBc?.close(); } catch {}
    this.proxyBc = undefined;
    super.disconnectedCallback();
  }

  protected firstUpdated() {
    this.account = savedAccount();
    this.consumeProxyRedirect();
    if (this.account) {
      if (typeof this.account.historyOwner !== "string" || !this.account.historyOwner) {
        this.account.historyOwner = `session:${crypto.randomUUID()}`;
        storeAccount(this.account);
      }
      this.refresh();
    }
  }

  private onProxyCallback(raw: unknown) {
    const data = raw as { type?: string; url?: string; attempt?: string } | null;
    if (data?.type !== "talon:blackbaud-callback" || typeof data.url !== "string") return;
    const attempt = this.attempt;
    if (!attempt || (data.attempt && data.attempt !== attempt.attempt) || this.pending) return;
    void this.finishWith(attempt, data.url);
  }

  private consumeProxyRedirect() {
    const params = new URLSearchParams(location.search);
    const callback = params.get("talon_signin_callback");
    const attemptId = params.get("talon_signin_attempt");
    if (!callback || !attemptId) return;
    params.delete("talon_signin_callback");
    params.delete("talon_signin_attempt");
    history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);

    const attempt = this.attempt;
    if (attempt && attempt.attempt === attemptId) {
      void this.finishWith(attempt, callback);
      return;
    }
    // Page-load redirect case (proxy navigated back): recover the pending attempt.
    try {
      const raw = sessionStorage.getItem("talon.signin.attempt");
      const saved = raw ? JSON.parse(raw) as SignInAttempt : undefined;
      if (saved && saved.attempt === attemptId) {
        this.attempt = saved;
        void this.finishWith(saved, callback);
        return;
      }
    } catch {}
    // No matching attempt; show callback for manual completion.
    this.error = "Sign-in callback captured. Paste it below to finish sign-in.";
    const input = this.querySelector<HTMLInputElement>("input[name='callback']");
    if (input) input.value = callback;
  }

  private notify() {
    this.dispatchEvent(new CustomEvent<BlackbaudState>("blackbaud-state", {
      detail: {
        signedIn: Boolean(this.account),
        records: this.records,
        historyKey: this.account?.blackbaud && this.account.historyOwner
          ? `talon.chat.v1:${JSON.stringify([storageKey, this.account.blackbaud.instance, this.account.historyOwner])}`
          : undefined,
        capabilities: this.capabilities,
        syncing: Boolean(this.account) && this.pending,
        error: this.error,
      },
      bubbles: true,
    }));
  }

  private async run(action: () => Promise<void>) {
    if (this.pending) return;
    this.pending = true;
    this.error = "";
    try {
      await action();
    } catch (error) {
      if (error instanceof AccountError && error.kind === "bad-code" && this.account) this.clear();
      this.error = error instanceof AccountError ? error.message : "Could not reach the Talon gateway. Try again.";
    } finally {
      this.pending = false;
      this.notify();
    }
  }

  private async startAttempt(username: string, teamCode: string, form?: HTMLFormElement) {
    const result = await startSignIn(gatewayFetch, gateway, teamCode, username);
    const url = new URL(result.url);
    if (url.protocol !== "https:" || url.username || url.password) {
      throw new AccountError("unavailable", "The gateway returned an invalid sign-in link.");
    }
    form?.reset();
    this.attempt = { ...result, teamCode, username };
    return this.attempt;
  }

  private start(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const username = String(data.get("username")).trim();
    const teamCode = String(data.get("teamCode")).trim();
    if (!username || !teamCode) {
      this.error = "Enter your school username and team code.";
      return;
    }
    void this.run(async () => {
      await this.startAttempt(username, teamCode, form);
    });
  }

  private async finishWith(attempt: SignInAttempt, callback: string) {
    const params = isBlackbaudCallback(callback) ? new URL(callback).searchParams : undefined;
    if (!params?.get("code") || !params.get("state")) {
      this.error = "Paste the full Blackbaud callback URL, including its code and state.";
      return;
    }
    this.attempt = undefined;
    try { sessionStorage.removeItem("talon.signin.attempt"); } catch {}
    try { localStorage.removeItem("talon.signin.callback"); } catch {}
    await this.run(async () => {
      const blackbaud = await finishSignIn(gatewayFetch, gateway, attempt.teamCode, attempt.attempt, callback);
      this.account = { teamCode: attempt.teamCode, blackbaud, historyOwner: `user:${attempt.username.toLowerCase()}` };
      storeAccount(this.account);
      await this.readClasses(this.account);
    });
  }

  private finish(event: SubmitEvent) {
    event.preventDefault();
    const attempt = this.attempt;
    if (!attempt || this.pending) return;
    const form = event.currentTarget as HTMLFormElement;
    const callback = String(new FormData(form).get("callback")).trim();
    form.reset();
    void this.finishWith(attempt, callback);
  }

  private openAttempt(attempt: SignInAttempt) {
    if (signinProxy) {
      const url = new URL(signinProxy, location.origin);
      if (!url.pathname.endsWith(".html") && !url.pathname.endsWith("/")) {
        // /signin-proxy -> /signin-proxy/index.html (works in dev and static builds)
        if (url.pathname.endsWith("/signin-proxy")) url.pathname += "/index.html";
      } else if (url.pathname.endsWith("/")) {
        url.pathname += "index.html";
      }
      url.searchParams.set("url", attempt.url);
      url.searchParams.set("attempt", attempt.attempt);
      try { sessionStorage.setItem("talon.signin.attempt", JSON.stringify(attempt)); } catch {}
      const popup = window.open(url.toString(), "talon-signin");
      if (popup) {
        const proxyOrigin = url.origin;
        let done = false;
        const complete = (raw: unknown) => {
          const data = raw as { type?: string; url?: string; attempt?: string } | null;
          if (data?.type !== "talon:blackbaud-callback" || typeof data.url !== "string") return;
          if (data.attempt && data.attempt !== attempt.attempt) return;
          if (this.attempt?.attempt !== attempt.attempt) return;
          if (done) return;
          done = true;
          window.removeEventListener("message", onMessage);
          window.removeEventListener("storage", onStorage);
          bc?.close();
          window.clearInterval(timer);
          try { popup.close(); } catch {}
          void this.finishWith(attempt, data.url);
        };
        const onMessage = (event: MessageEvent) => {
          if (event.origin !== proxyOrigin) return;
          complete(event.data);
        };
        const onStorage = (event: StorageEvent) => {
          if (event.key !== "talon.signin.callback" || !event.newValue) return;
          try { complete(JSON.parse(event.newValue)); } catch {}
        };
        let bc: BroadcastChannel | undefined;
        try {
          bc = new BroadcastChannel("talon-signin");
          bc.onmessage = (event) => complete(event.data);
        } catch {}
        window.addEventListener("message", onMessage);
        window.addEventListener("storage", onStorage);
        const timer = window.setInterval(() => {
          if (!popup.closed) return;
          window.clearInterval(timer);
          window.removeEventListener("message", onMessage);
          window.removeEventListener("storage", onStorage);
          bc?.close();
          // popup closed (possibly navigated itself back); check for a stored callback
          try {
            const raw = localStorage.getItem("talon.signin.callback");
            if (raw) complete(JSON.parse(raw));
          } catch {}
        }, 500);
        return;
      }
    }
    window.open(attempt.url, "_blank", "noopener,noreferrer");
  }

  private async readClasses(account: BrowserAccount) {
    this.notify();
    let current: BrowserAccount | undefined = account;
    const snapshot = await loadSnapshot(gatewayFetch, gateway, account, (next) => {
      if (this.account !== current) return;
      current = next.blackbaud ? { ...next, historyOwner: account.historyOwner } : undefined;
      this.account = current;
      storeAccount(current);
      if (!current) this.records = undefined;
    });
    if (this.account !== current) return;
    if (!current) {
      this.error = "Your Blackbaud session expired. Sign in again.";
      return;
    }
    const corvus = snapshot.sources.find((source) => source.id === "corvus") as
      { ok: boolean; capabilities?: AssignmentCapabilities } | undefined;
    if (!corvus?.ok) {
      this.error = "Could not load your Blackbaud classes. Try refreshing.";
      return;
    }
    this.capabilities = corvus.capabilities;
    this.records = {
      assignments: snapshot.assignments.filter(({ id }) => id.startsWith("corvus:")),
      announcements: snapshot.announcements.filter(({ id }) => id.startsWith("corvus:")),
      materials: (snapshot.materials ?? []).filter(({ id }) => id.startsWith("corvus:")),
    };
  }

  async assignment(id: string, progress?: Progress, signal?: AbortSignal, expectedProgress?: Progress): Promise<AssignmentDetail> {
    const account = this.account;
    if (!account?.blackbaud) throw new AccountError("expired", "Sign in to Blackbaud first.");
    if (progress && (!this.capabilities?.updateProgress ||
      !this.records?.assignments.some((item) => item.id === id && item.id.startsWith("corvus:")))) {
      throw new Error("Blackbaud does not allow changing progress for this assignment.");
    }
    const { readCorvusAssignment } = await import("./corvus-rpc");
    if (this.account !== account) throw new AccountError("expired", "The sign-in changed. Reopen the assignment.");
    const result = await readCorvusAssignment({
      endpoint: gateway || location.origin,
      instance: account.blackbaud.instance,
      headers: {
        authorization: `Bearer ${account.teamCode}`,
        "x-talon-blackbaud-session": account.blackbaud.session,
      },
      fetch: gatewayFetch,
      capabilities: this.capabilities,
    }, id, progress, signal, expectedProgress);
    if (this.account !== account) throw new AccountError("expired", "The sign-in changed. Reopen the assignment.");
    return result;
  }

  ask(deviceId: string, messages: Parameters<typeof askChat>[4], workspace: Workspace, signal: AbortSignal) {
    if (!this.account) throw new AccountError("expired", "Sign in to Blackbaud to use Chat.");
    return askChat(
      (url, init) => gatewayFetch(url, { ...init, signal }),
      gateway,
      this.account.teamCode,
      deviceId,
      messages,
      workspace,
      signal,
    );
  }

  refresh() {
    const account = this.account;
    if (account) void this.run(() => this.readClasses(account));
  }

  private clear() {
    this.attempt = undefined;
    this.account = undefined;
    storeAccount();
    this.records = undefined;
    this.error = "";
    this.notify();
  }

  render() {
    const attempt = this.attempt;
    return html`<al-card>
      <h2>Blackbaud</h2>
      ${this.error ? html`<al-alert tone="error" role="alert">${this.error}</al-alert>` : ""}
      ${this.pending ? html`<al-progress label="Working…"></al-progress>` : ""}
      ${this.account
        ? html`
            <p>Signed in to Blackbaud.</p>
            <al-button ?disabled=${this.pending} @click=${this.refresh}>Refresh classes</al-button>
            <al-button variant="outline" ?disabled=${this.pending} @click=${this.clear}>Sign out</al-button>
          `
        : attempt
          ? html`<form autocomplete="off" @submit=${this.finish}>
              <p>${signinProxy
                ? "Sign in in the new tab. Talon will finish automatically when the sign-in returns."
                : "Sign in in the new tab, then copy the full Blackbaud callback URL from the address bar and paste it here."}</p>
              <al-button variant="outline" @click=${() => this.openAttempt(attempt)}>
                Open Blackbaud sign-in
              </al-button>
              <al-text-field label="Sign-in URL" .value=${attempt.url} readonly
                @focusin=${(event: FocusEvent) => (event.currentTarget as HTMLInputElement).select()}></al-text-field>
              ${signinProxy ? "" : html`
                <al-text-field name="callback" label="Blackbaud callback URL" type="password" required></al-text-field>
                <al-button type="submit">Finish sign-in</al-button>
              `}
              <al-button variant="outline" @click=${this.clear}>Start over</al-button>
            </form>`
          : html`<form autocomplete="off" @submit=${this.start}>
              <al-text-field name="username" label="School username or email" ?disabled=${this.pending} required></al-text-field>
              <al-text-field name="teamCode" label="Talon team code" type="password" ?disabled=${this.pending} required></al-text-field>
              <al-button type="submit" ?disabled=${this.pending}>Start sign-in</al-button>
            </form>`}
    </al-card>`;
  }
}

customElements.define("talon-blackbaud-sign-in", BlackbaudSignIn);
