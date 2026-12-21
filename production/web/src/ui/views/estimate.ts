import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import type { Assignment } from "../../core/records/index.ts";
import { estimateView } from "../../core/estimates/index.ts";
import { NO_INSTRUCTIONS } from "../../core/live/index.ts";
import { format } from "../time.ts";

/** The slider stops at four hours, unless a longer time was already saved. */
const LONGEST = 240;

function row(app: TalonApp, a: Assignment, i: number): TemplateResult {
  const { talon } = estimateView(app.state, a.id);
  const minutes = app.minutesFor(a.id);
  if (!talon || minutes === undefined)
    return html`<li class="time-item">
      <div class="time-row">${text(a)}<span class="time-value">Estimating…</span></div>
    </li>`;
  const open = app.adjusting === a.id;
  const changed = minutes !== talon.shownMinutes;
  const set = (e: Event) => app.setMinutes(a.id, Number((e.target as HTMLInputElement).value));
  return html`<li class="time-item">
    <button
      class="time-row"
      aria-expanded=${open}
      aria-controls="time-${i}"
      @click=${() => (app.adjusting = open ? "" : a.id)}
    >
      ${text(a)}
      <span class="time-value"
        ><span><span class="num">${minutes}</span> <span class="unit">min</span></span> ${
          changed
            ? html`<span class="time-note">Talon said ${talon.shownMinutes}</span>`
            : talon.rough
              ? html`<span class="time-note">rough estimate</span>`
              : nothing
        }</span
      >
    </button>
    <div id="time-${i}" class="time-edit" ?hidden=${!open}>
      ${
        open
          ? html`<input
                type="range"
                min="5"
                max=${Math.max(LONGEST, minutes)}
                step="5"
                .value=${String(minutes)}
                aria-label="Minutes for ${a.title}"
                aria-valuetext="${minutes} minutes"
                @input=${set}
                @change=${() => app.save()}
              />
              <p class="reason">${talon.reason}</p>
              ${
                a.instructions && a.instructions !== NO_INSTRUCTIONS
                  ? html`<p class="instructions">${a.instructions}</p>`
                  : nothing
              }
              ${
                changed
                  ? html`<button
                      @click=${() => {
                        app.setMinutes(a.id, talon.shownMinutes);
                        app.save();
                      }}
                    >
                      Use Talon's ${talon.shownMinutes} minutes
                    </button>`
                  : nothing
              }`
          : nothing
      }
    </div>
  </li>`;
}
const text = (a: Assignment) =>
  html`<span class="work-text"
    ><strong>${a.title}</strong
    ><span class="work-due">${a.course} · due ${format(a.dueAt)}</span></span
  >`;

export function estimatesView(app: TalonApp): TemplateResult {
  const ready = app.work.every((a) => app.minutesFor(a.id) !== undefined);
  return html`<section class="estimate">
    <p class="note">These are Talon's estimates. Press one to change it.</p>
    <ul class="time-list">
      ${app.work.map((a, i) => row(app, a, i))}
    </ul>
    <div class="action-bar">
      <button class="back" @click=${app.back}>Back</button>
      <button class="primary" ?disabled=${!ready} @click=${app.finishEstimates}>Continue</button>
    </div>
  </section>`;
}
