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
import { classRecords } from "./class-records";

const configuredGateway = (import.meta.env.VITE_TALON_GATEWAY ?? "https://talon-hawk2.fly.dev").replace(/\/+$/, "");
const gateway = import.meta.env.DEV ? "" : configuredGateway;
const storageKey = `talon.blackbaud.v1:${configuredGateway || location.origin}`;
const gatewayFetch = (url: string, init?: RequestInit) => {
  const timeout = AbortSignal.timeout(120_000);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(url, { ...init, redirect: "error", signal });
};

function savedAccount(): Account | undefined {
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

function storeAccount(account?: Account) {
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
  private attempt?: { url: string; attempt: string; teamCode: string };
  private account?: Account;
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
  };

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("storage", this.onStorage);
  }

  disconnectedCallback() {
    window.removeEventListener("storage", this.onStorage);
    super.disconnectedCallback();
  }

  protected firstUpdated() {
    this.account = savedAccount();
    if (this.account) this.refresh();
  }

  private notify() {
    this.dispatchEvent(new CustomEvent<BlackbaudState>("blackbaud-state", {
      detail: {
        signedIn: Boolean(this.account),
        records: this.records,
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
      const result = await startSignIn(gatewayFetch, gateway, teamCode, username);
      const url = new URL(result.url);
      if (url.protocol !== "https:" || url.username || url.password) {
        throw new AccountError("unavailable", "The gateway returned an invalid sign-in link.");
      }
      form.reset();
      this.attempt = { ...result, teamCode };
    });
  }

  private finish(event: SubmitEvent) {
    event.preventDefault();
    const attempt = this.attempt;
    if (!attempt || this.pending) return;
    const form = event.currentTarget as HTMLFormElement;
    const callback = String(new FormData(form).get("callback")).trim();
    const params = isBlackbaudCallback(callback) ? new URL(callback).searchParams : undefined;
    if (!params?.get("code") || !params.get("state")) {
      this.error = "Paste the full Blackbaud callback URL, including its code and state.";
      return;
    }
    form.reset();
    this.attempt = undefined;
    void this.run(async () => {
      const blackbaud = await finishSignIn(gatewayFetch, gateway, attempt.teamCode, attempt.attempt, callback);
      this.account = { teamCode: attempt.teamCode, blackbaud };
      storeAccount(this.account);
      await this.readClasses(this.account);
    });
  }

  private async readClasses(account: Account) {
    this.notify();
    let current: Account | undefined = account;
    const snapshot = await loadSnapshot(gatewayFetch, gateway, account, (next) => {
      if (this.account !== current) return;
      current = next.blackbaud ? next : undefined;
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
    };
  }

  async assignment(id: string, progress?: Progress, signal?: AbortSignal): Promise<AssignmentDetail> {
    const account = this.account;
    if (!account?.blackbaud) throw new AccountError("expired", "Sign in to Blackbaud first.");
    const response = await gatewayFetch(`${gateway}/api/blackbaud/assignment`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${account.teamCode}`,
        "x-talon-blackbaud-session": account.blackbaud.session,
      },
      body: JSON.stringify({ id, progress }),
      signal,
    });
    if (this.account !== account) throw new AccountError("expired", "The sign-in changed. Reopen the assignment.");
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const message = typeof body.error === "string" && body.error !== "not found"
        ? body.error
        : "Assignment details are unavailable from the gateway.";
      throw new Error(message);
    }
    return response.json();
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
            ${this.records ? classRecords(this.records) : ""}
          `
        : attempt
          ? html`<form autocomplete="off" @submit=${this.finish}>
              <p>Sign in in the new tab, then copy the full Blackbaud callback URL from the
                address bar and paste it here.</p>
              <al-button variant="outline" @click=${() => window.open(attempt.url, "_blank", "noopener,noreferrer")}>
                Open Blackbaud sign-in
              </al-button>
              <al-text-field label="Sign-in URL" .value=${attempt.url} readonly
                @focusin=${(event: FocusEvent) => (event.currentTarget as HTMLInputElement).select()}></al-text-field>
              <al-text-field name="callback" label="Blackbaud callback URL" type="password" required></al-text-field>
              <al-button type="submit">Finish sign-in</al-button>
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
