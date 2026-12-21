import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { guessChoices, estimateView as estimateState } from "../../core/estimates/index.ts";
import { format } from "../time.ts";

const minutes = (n: number) => html`<span class="num">${n}</span> <span class="unit">min</span>`;

export function estimateView(app: TalonApp): TemplateResult | typeof nothing {
  const a = app.work[app.index];
  if (!a) return nothing;
  const view = estimateState(app.state, a.id);
  return html`<section class="estimate">
    <div class="estimate-main">
      <h2 class="assignment-title">${a.title}</h2>
      <p class="due">Due ${format(a.dueAt)}</p>
      <p class="details">${a.course} · Assignment ${app.index + 1} of ${app.work.length}</p>
      <p class="instructions">${a.instructions}</p>
      ${
        app.busy
          ? html`<p role="status">${app.busy}</p>`
          : !view.talon
            ? html`<h3 class="step">How long do you think?</h3>
                <div class="minute-row">
                  ${guessChoices(a).map(
                    (n) =>
                      html`<button aria-label="${n} minutes" @click=${() => app.guess(n)}>
                        <span class="num">${n}</span> <span class="unit">min</span>
                      </button>`,
                  )}
                </div>
                <form
                  id="guess-form"
                  class="custom"
                  @submit=${(e: SubmitEvent) => {
                    e.preventDefault();
                    app.guess(Number(new FormData(e.target as HTMLFormElement).get("minutes")));
                  }}
                >
                  <label
                    >Or enter minutes
                    <input name="minutes" type="number" min="5" max="600" required
                  /></label>
                </form>
                <div class="action-bar">
                  <button class="primary" form="guess-form">Save guess</button>
                </div>`
            : html`<div class="reveal">
                  <div class="reveal-pair">
                    <div>
                      <span class="reveal-label">Your estimate</span>
                      <span class="reveal-value"
                        >${view.guessMinutes === undefined ? "–" : minutes(view.guessMinutes)}</span
                      >
                    </div>
                    <div>
                      <span class="reveal-label">Talon's estimate</span>
                      <span class="reveal-value">${minutes(view.talon.shownMinutes)}</span>
                      ${view.talon.rough ? html`<span class="tag">rough estimate</span>` : nothing}
                    </div>
                  </div>
                  <p class="reason">${view.talon.reason}</p>
                  <p class="range">Range: ${view.talon.range[0]}–${view.talon.range[1]} minutes</p>
                </div>
                <h3 class="step">Planned time</h3>
                <form
                  id="final-form"
                  class="custom planned"
                  @submit=${(e: SubmitEvent) => {
                    e.preventDefault();
                    app.final(Number(new FormData(e.target as HTMLFormElement).get("minutes")));
                  }}
                >
                  <label
                    ><span class="sr-only">Final minutes</span>
                    <input
                      name="minutes"
                      type="number"
                      min="5"
                      max="600"
                      required
                      .value=${String(view.talon.shownMinutes)}
                  /></label>
                </form>
                <div class="action-bar">
                  <button class="primary" form="final-form">Save and continue</button>
                </div>`
      }
    </div>
    <div class="assignments">
      <h3>Assignments</h3>
      <ul>
        ${app.work.map(
          (x, i) => html`<li aria-current=${i === app.index ? "step" : "false"}>${x.title}</li>`,
        )}
      </ul>
    </div>
  </section>`;
}
