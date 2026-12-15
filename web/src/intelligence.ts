import { html, LitElement } from "lit";
import { clock, conflict, type Block } from "./planner";
const steps = [
  ["Organize results", "Prepare table and check units."],
  ["Graph and analyze", "Plot data; explain trends and uncertainty."],
  [
    "Write conclusion and review",
    "Check claims against the rubric and proofread.",
  ],
];
const duration = (minutes: number) =>
  minutes >= 60
    ? Math.floor(minutes / 60) +
      " h" +
      (minutes % 60 ? " " + (minutes % 60) + " min" : "")
    : minutes + " min";
export class Analysis extends LitElement {
  static properties = {
    minutes: { state: true },
    edit: { state: true },
    availability: { state: true },
    end: { state: true },
    submitted: { type: Boolean },
  };
  minutes = [10, 20, 15];
  edit = false;
  availability = false;
  end = 1095;
  submitted = false;
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    try {
      const saved = JSON.parse(
        localStorage.getItem("talon.estimates") ?? "null",
      );
      if (
        Array.isArray(saved) &&
        saved.length === 3 &&
        saved.every((x) => Number.isInteger(x) && x > 0 && x <= 120)
      )
        this.minutes = saved;
    } catch {}
  }
  action(page: string) {
    this.dispatchEvent(new CustomEvent("navigate", { detail: page }));
  }
  render() {
    const estimate = this.minutes.reduce((a, b) => a + b);
    const unavailable = (minute: number) =>
      (minute >= 1005 && minute < 1020) || (minute >= 1065 && minute < 1080);
    const remaining = this.submitted ? 0 : estimate;
    const free = Array.from(
      { length: this.end - 960 },
      (_, i) => 960 + i,
    ).filter((m) => !unavailable(m)).length;
    return html`<div class="grid">
      <div>
        <al-card
          ><header>
            <h2>Estimated workload</h2>
            <al-badge>Demo estimate</al-badge>
          </header>
          <div class="effort">
            <div>
              Total effort<b>${duration(remaining + 85)}</b
              ><small
                >Range:
                ${duration(remaining + 55)}–${duration(remaining + 125)}</small
              >
            </div>
            <div>
              Available today<b>${duration(free)}</b
              ><small>After existing commitments</small>
            </div>
            <div>
              Due today<b
                >${this.submitted ? "1 assignment" : "2 assignments"}</b
              ><small>Prioritize tonight</small>
            </div>
          </div>
          <al-divider></al-divider>Estimates are editable, not grades or
          judgments about your ability.</al-card
        >
        <al-card
          ><h2>Lab report: energy transfer</h2>
          <p>
            Physics · Talon native LMS ·
            ${this.submitted ? "Submitted · Excluded from remaining effort" : "Due today, 11:59 PM"}
          </p>
          <h2>
            ${estimate} min estimated ·
            ${Math.max(1, estimate - 10)}–${estimate + 15} min range
          </h2>
          <al-divider></al-divider>
          ${steps.map(
            ([title, description], i) =>
              html`<header class="step">
                <div>
                  <h3>${i + 1}. ${title}</h3>
                  <small>${description}</small>
                </div>
                ${
                  this.edit
                    ? html`<al-select
                        label=${title + " minutes"}
                        .value=${String(this.minutes[i])}
                        @change=${(e: Event) => {
                          this.minutes = this.minutes.map((n, j) =>
                            j === i
                              ? Number((e.target as HTMLSelectElement).value)
                              : n,
                          );
                          localStorage.setItem(
                            "talon.estimates",
                            JSON.stringify(this.minutes),
                          );
                        }}
                        >${Array.from({ length: 24 }, (_, i) => html`<option value=${(i + 1) * 5}>${(i + 1) * 5} min</option>`)}</al-select
                      >`
                    : html`<al-button
                        variant="outline"
                        @click=${() => (this.edit = true)}
                        >${this.minutes[i]} min</al-button
                      >`
                }
              </header>`,
          )}
          <al-button variant="outline" @click=${() => (this.edit = !this.edit)}
            >${this.edit ? "Done" : "Adjust breakdown"}</al-button
          ></al-card
        >
        <al-card
          ><h2>Other assignments</h2>
          <p>
            Algebra II problem set · 45 min　 |　 History source analysis · 40
            min
          </p></al-card
        >
      </div>
      <div>
        <al-card
          ><h2>Why this estimate?</h2>
          <p>Evidence available for Physics lab report</p>
          <h3>Assignment instructions</h3>
          <p>Requires a graph, data table and evidence-based conclusion.</p>
          <al-divider></al-divider>
          <h3>Rubric and prior work</h3>
          <p>
            Rubric unavailable for this analysis. No prior completion times yet.
          </p>
          <al-badge>Limited evidence</al-badge>
          <p>
            <al-button
              variant="outline"
              @click=${() => this.action("Classroom")}
              >View source assignment</al-button
            >
          </p></al-card
        >
        <al-card
          ><h2>Planning constraints</h2>
          <p>Today · 4:00 PM–${clock(this.end)}</p>
          <p>4:45–5:00 PM　Break<br />5:45–6:00 PM　Unavailable</p>
          ${
            this.availability
              ? html`<al-select
                  label="Available until"
                  .value=${String(this.end)}
                  @change=${(e: Event) => {
                    this.end = Number((e.target as HTMLSelectElement).value);
                    this.dispatchEvent(
                      new CustomEvent("availability", { detail: this.end }),
                    );
                  }}
                  >${[1020, 1035, 1050, 1065, 1080, 1095, 1110, 1140].map((n) => html`<option value=${n}>${clock(n)}</option>`)}</al-select
                >`
              : ""
          }
          <al-button
            variant="outline"
            @click=${() => (this.availability = !this.availability)}
            >${this.availability ? "Done" : "Edit availability"}</al-button
          ></al-card
        >
        <al-card
          ><h2>Adjust your plan</h2>
          <p>Review changes before adding them to your planner.</p>
          <al-button variant="tonal" @click=${() => this.action("Plan")}
            >Preview changes</al-button
          ></al-card
        >
      </div>
    </div>`;
  }
}
customElements.define("talon-analysis", Analysis);
export const proposed: Block[] = [
  { day: 0, start: 1020, end: 1065, title: "Chapter 6 problem set" },
  { day: 1, start: 1005, end: 1045, title: "Primary source analysis" },
];
export function review(
  blocks: Block[],
  until: number,
  selected: boolean[],
  toggle: (i: number) => void,
  save: (add: Block[]) => void,
  back: () => void,
) {
  const reasons = proposed.map((b) =>
    blocks.some((other) => b.title === other.title)
      ? "Already scheduled"
      : conflict(b, blocks) ||
        (!b.day && b.end > until ? "Outside your availability" : ""),
  );
  const add = proposed.filter((_, i) => selected[i] && !reasons[i]);
  const submit = () =>
    html`<al-button ?disabled=${!add.length} @click=${() => save(add)}
      >Save selected blocks</al-button
    >`;
  return html`<div class="grid">
    <al-card
      ><h2>Proposed changes</h2>
      <p>${add.length} new blocks · Existing schedule retained</p>
      <al-divider></al-divider>
      <header>
        <div>
          <h3>Physics lab report</h3>
          Mon 4:00–4:45 PM · Existing block
        </div>
        <al-badge>Retained</al-badge>
      </header>
      ${proposed.map(
        (b, i) =>
          html`<al-divider></al-divider>
            <header>
              <div>
                <h3>${b.title}</h3>
                ${i ? "Tue" : "Mon"} ${clock(b.start)}–${clock(b.end)} ·
                ${b.end - b.start} min
              </div>
              ${reasons[i] ? html`<span>${reasons[i]}</span>` : html`<al-checkbox .checked=${selected[i]} label="Include" @change=${() => toggle(i)}></al-checkbox>`}
            </header>`,
      )}
      <al-divider></al-divider>
      <p>
        Saving adds selected blocks to Talon only. Your school records stay
        unchanged.
      </p>
      ${submit()}
      <al-button variant="outline" @click=${back}
        >Back to analysis</al-button
      ></al-card
    >
    <al-card
      ><h2>Scheduler checks</h2>
      <p>
        ${reasons.some(Boolean) ? "Unavailable proposals excluded." : "No overlap with existing blocks."}
      </p>
      <p>Breaks and unavailable time preserved.</p>
      <p>History due time unknown — verify in LMS.</p>
      <al-divider></al-divider
      ><al-button variant="outline" @click=${back}
        >Edit constraints</al-button
      ></al-card
    >
  </div>`;
}
