import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import type { AccountStatus } from "../live.ts";

const SIGNING_IN = {
  blackbaud: "Use the Chrome window that opened to sign in.",
  hosted: "Use the tab that opened to sign in. Keep this one open too.",
  google: "Use the browser tab that opened to sign in. Leave every permission ticked.",
} as const;

function account(app: TalonApp, a: AccountStatus): TemplateResult {
  const { state, message } = a.signIn;
  const busy = state === "waiting" || state === "finishing";
  return html`<li class="account">
    <h3>${a.name}</h3>
    ${
      a.linked && !busy
        ? html`<p class="account-state" role="status"><b>Linked</b></p>`
        : busy
          ? html`${
                a.signIn.url
                  ? html`<form autocomplete="off" @submit=${(e: SubmitEvent) => app.paste(e)}>
                      <p>
                        Copy this link into a separate browser tab. After signing in, paste the
                        final address here. Keep both links private.
                      </p>
                      <label
                        >Sign-in URL<input
                          readonly
                          .value=${a.signIn.url}
                          @click=${(e: Event) => (e.target as HTMLInputElement).select()}
                      /></label>
                      <label
                        >Blackbaud callback URL<input name="callback" type="password" required
                      /></label>
                      <button ?disabled=${app.linking}>Finish sign-in</button>
                    </form>`
                  : html`<p role="status">
                      ${state === "waiting" ? SIGNING_IN[app.helper?.hosted ? "hosted" : a.id] : "Finishing sign-in. This takes a few seconds."}
                    </p>`
              }
              <button aria-label="Cancel ${a.name} sign-in" @click=${() => app.unlink(a.id)}>
                Cancel
              </button>`
          : !a.ready
            ? html`<p class="account-state">
                ${a.id !== "google" ? "Not set up in this copy of Talon." : app.helper?.hosted ? "Can't be linked on this site yet." : "Not available yet. It still needs a Google app file on this computer."}
              </p>`
            : html`${message ? html`<p role="alert" class="warning">${message}</p>` : nothing}
                <form @submit=${(e: SubmitEvent) => app.link(e, a.id)}>
                  ${
                    a.id === "blackbaud"
                      ? html`<label
                          >School username or email
                          <input
                            name="username"
                            autocomplete="username"
                            autocapitalize="off"
                            spellcheck="false"
                            required
                            maxlength="200"
                        /></label>`
                      : nothing
                  }
                  <button
                    class=${app.linkedAccounts.length ? "" : "primary"}
                    ?disabled=${app.linking}
                  >
                    Link ${a.name}
                  </button>
                  ${app.helper?.hosted && a.id === "blackbaud" ? html`<button value="manual" ?disabled=${app.linking}>Copy sign-in link instead</button>` : nothing}
                </form>`
    }
  </li>`;
}

/** The first screen: link a school, or look around with mock data. */
export function connectView(app: TalonApp): TemplateResult {
  const accounts = app.helper?.accounts ?? [];
  const linked = app.linkedAccounts.length > 0;
  const canLink = accounts.some((a) => a.ready);
  return html`<section class="connect">
    <div class="connect-main">
      <p class="lead">Talon reads your classes and homework, then helps you plan the evening.</p>
      ${
        !app.helperChecked
          ? html`<p class="note" role="status">Checking your accounts…</p>`
          : canLink
            ? html`<ul class="accounts">
                  ${accounts.map((a) => account(app, a))}
                </ul>
                <p class="note">
                  ${app.helper?.hosted ? "By default, Blackbaud's sign-in page opens in a new tab. Your browser encrypts your password before sending it, so Talon's servers can't read it." : "You sign in on Blackbaud's or Google's own page. Talon never sees your password."}
                </p>`
            : html`<ul class="accounts">
                  ${["Blackbaud", "Google Classroom"].map(
                    (name) =>
                      html`<li class="account">
                        <h3>${name}</h3>
                        <p class="account-state">Can't be linked on this site yet.</p>
                      </li>`,
                  )}
                </ul>
                <p class="note">
                  School accounts only link when Talon runs on your own computer. You can still add
                  your homework by hand.
                </p>`
      }
    </div>
    ${
      linked
        ? nothing
        : html`<aside class="card connect-side" aria-label="Without a school account">
            <h3>Not linking a school?</h3>
            <p>Add your own homework, or turn on mock data to look around as a made-up student.</p>
            <button
              class=${app.helperChecked && !canLink ? "primary" : ""}
              ?disabled=${app.linking}
              @click=${app.enter}
            >
              Add my homework by hand
            </button>
            <button class="link" ?disabled=${app.linking} @click=${() => app.switchTo("demo")}>
              Turn on mock data
            </button>
          </aside>`
    }
    ${
      linked
        ? html`<div class="action-bar">
            <button class="primary" ?disabled=${app.linking} @click=${app.enter}>
              Continue to homework
            </button>
          </div>`
        : nothing
    }
  </section>`;
}
