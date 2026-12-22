import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { timeLeft } from "../../core/flight/index.ts";
import type { Block } from "../../core/records/index.ts";
import { format } from "../time.ts";
import { nightBackdrop } from "../scene/backdrop.ts";
import "../scene/hold-button.ts";
import { title } from "./shared.ts";

/** Whole seconds left, rounded up, so the display never shows 00:00 early. */
const wholeSeconds = (minutes: number) => Math.max(0, Math.ceil(minutes * 60 - 1e-6));

/** "MM:SS" with every digit in its own equal-width cell so the timer does not jitter. */
function digits(seconds: number): TemplateResult[] {
  const text = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return [...text].map((ch) =>
    ch === ":" ? html`<span class="colon">:</span>` : html`<span class="cell">${ch}</span>`,
  );
}

const spoken = (seconds: number) => `${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`;

function plannedMinutes(app: TalonApp, running: Block): number {
  const planned = app.runner?.flight.confirmedPlan?.blocks.find((b) => b.id === running.id);
  const { start, end } = planned ?? running;
  return Math.round((Date.parse(end) - Date.parse(start)) / 60000);
}

function minutesForm(app: TalonApp): TemplateResult | typeof nothing {
  const request = app.requestedAction;
  if (!request) return nothing;
  const chip = (n: number) =>
    html`<button
      type="button"
      @click=${(e: Event) => {
        const input = (e.currentTarget as HTMLElement)
          .closest("form")
          ?.querySelector<HTMLInputElement>('input[name="minutes"]');
        if (input) input.value = String(n);
      }}
    >
      <span class="num">${n}</span> min
    </button>`;
  return html`<form class="card sheet" @submit=${app.submitMinutes}>
    ${
      request.type === "move"
        ? html`<label
            >Move no earlier than
            <input name="start" type="datetime-local" required .value=${app.clockText}
          /></label>`
        : html`<label
              >${request.type === "break" ? "Break length in minutes" : "How many more minutes?"}
              <input name="minutes" type="number" min="1" max="600" required value="10"
            /></label>
            <div class="chips">${chip(5)}${chip(10)}${chip(15)}</div>`
    }
    <div class="actions">
      <button class="primary">Update plan</button
      ><button type="button" @click=${() => (app.requestedAction = null)}>Cancel</button>
    </div>
  </form>`;
}

export function flightView(app: TalonApp): TemplateResult {
  const now = app.clock.now();
  const running = app.runner?.flight.blocks.find((b) => b.state === "running");
  const open = app.runner?.flight.blocks.filter((b) => b.state === "unconfirmed") ?? [];
  const pause = app.runner?.breaks.find(
    (p) => Date.parse(p.start) <= now.getTime() && now.getTime() < Date.parse(p.end),
  );
  const left = running ? wholeSeconds(timeLeft(app.runner!, running.id, app.clock)) : 0;
  const pauseLeft = pause ? wholeSeconds((Date.parse(pause.end) - now.getTime()) / 60000) : 0;
  const shown = pause ? pauseLeft : left;
  return html`<section
    class=${
      running && !app.requestedAction && !open.length
        ? "night-scene flight-scene tall"
        : "night-scene flight-scene"
    }
  >
    ${nightBackdrop(now)}
    <div class="stage" data-pose=${pause ? "dip" : "cruise"}>
      ${
        running
          ? html`${
                pause
                  ? html`<h3 class="block-title">Break paused</h3>
                      <p class="time-label">${title(running, app.state.assignments)}</p>`
                  : html`<h3 class="block-title">${title(running, app.state.assignments)}</h3>
                      <p class="time-label">Time left</p>`
              }
              <div
                class="digits"
                role="timer"
                aria-label=${`${pause ? "Break time left" : "Time left"}: ${spoken(shown)}`}
              >
                ${digits(shown)}
              </div>
              <p class="planned">
                <span class="num">${plannedMinutes(app, running)}</span> min planned
              </p>`
          : html`<p class="block-title">Waiting for the next block.</p>`
      }${app.requestedAction ? nothing : html`<div class="hawk-slot" aria-hidden="true" data-hawk></div>`}
    </div>
    ${minutesForm(app)}${open.map(
      (b) =>
        html`<div class="card">
          <h3>${title(b, app.state.assignments)} ended</h3>
          <div class="actions">
            <button class="primary" @click=${() => app.doAction({ type: "done", blockId: b.id })}>
              Done</button
            ><button
              @click=${() => (app.requestedAction = { type: running ? "go-back" : "more", blockId: b.id })}
            >
              ${running ? `Go back to ${app.state.assignments.find((a) => a.id === b.assignmentId)?.course ?? b.topic}, I need more time` : "Need more time"}</button
            ><button @click=${() => (app.requestedAction = { type: "move", blockId: b.id })}>
              Move it
            </button>
          </div>
        </div>`,
    )}
    <div class="after">
      <div class="stage-links">
        <button @click=${app.endFlight}>End Flight</button
        ><button class="ghost" @click=${app.allowNotifications}>
          Enable browser notifications
        </button>
      </div>
      <h3 class="schedule-title">Flight schedule</h3>
      <ul class="schedule">
        ${app.runner?.flight.blocks.map((b) => html`<li>${title(b, app.state.assignments)}: ${format(b.start)} – ${format(b.end)} · ${b.state}</li>`)}
      </ul>
      ${
        app.runner?.deferred.length
          ? html`<h3 class="schedule-title">Work to defer</h3>
              <ul class="schedule">
                ${app.runner.deferred.map((d) => html`<li>${title(d.block, app.state.assignments)}: ${d.minutes} minutes</li>`)}
              </ul>`
          : nothing
      }
    </div>
    ${
      running && !app.requestedAction
        ? html`<div class="dock">
            <div class="dock-primary">
              <hold-button
                label="Hold to finish"
                @finish=${() => app.doAction({ type: "done", blockId: running.id })}
              ></hold-button>
            </div>
            <div class="dock-bar">
              <button
                @click=${() => (app.requestedAction = { type: "break", blockId: running.id })}
              >
                Take a break</button
              ><button
                @click=${() => (app.requestedAction = { type: "more", blockId: running.id })}
              >
                More time
              </button>
            </div>
          </div>`
        : nothing
    }
  </section>`;
}
