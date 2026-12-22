import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";

const list = (names: string[]) => names.join(" and ");

/** The only place to sign out, and the only way to mock data once a school is linked. */
export function settingsView(app: TalonApp): TemplateResult {
  const linked = app.linkedAccounts;
  return html`<section class="settings">
    ${
      app.live
        ? html`<h2>School accounts</h2>
            ${
              linked.length
                ? html`<ul class="accounts">
                      ${linked.map(
                        (a) =>
                          html`<li class="account account-row">
                            <div>
                              <h3>${a.name}</h3>
                              <p class="account-state"><b>Linked</b></p>
                            </div>
                            <button
                              aria-label="Sign out of ${a.name}"
                              ?disabled=${app.linking}
                              @click=${() => app.unlink(a.id)}
                            >
                              Sign out
                            </button>
                          </li>`,
                      )}
                    </ul>
                    <p class="note">
                      Signing out stops Talon reading that account. Plans you made stay in this
                      browser.
                    </p>`
                : html`<p class="note">
                    ${app.helperChecked ? "No school is linked." : "Checking your accounts…"}
                  </p>`
            }
            ${
              app.helper?.accounts.some((a) => a.ready && !a.linked) || !linked.length
                ? html`<button @click=${app.openConnect}>
                    ${linked.length ? "Link another account" : "Link a school"}
                  </button>`
                : nothing
            }`
        : nothing
    }
    <h2>Mock data</h2>
    ${
      app.live
        ? html`<p class="note" id="mock-note">
              ${
                linked.length
                  ? `Sign out of ${list(linked.map((a) => a.name))} to use mock data.`
                  : "A made-up student with a full evening of homework. Your own plans are kept."
              }
            </p>
            <button
              aria-describedby="mock-note"
              ?disabled=${linked.length > 0 || !app.helperChecked || app.linking}
              @click=${() => app.switchTo("demo")}
            >
              Turn on mock data
            </button>`
        : html`<p class="note">
              Mock data is on. You're looking at a made-up student, and nothing here comes from a
              school.
            </p>
            <button @click=${() => app.switchTo("connect")}>Turn off mock data</button>`
    }
    <div class="action-bar">
      <button class="primary" @click=${app.closePanel}>Done</button>
    </div>
  </section>`;
}
