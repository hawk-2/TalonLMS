import { LitElement, html, svg, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { checkPlan, type Problem } from "../../core/flight/index.ts";
import type { CalendarOverlap, TalonCalendar } from "../calendar/index.ts";

const warnIcon = svg`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3.5 22 20H2z"></path><path d="M12 10v4.5M12 17.2v.1"></path></svg>`;

/** "Pre-calc" reads as "pre-calc" in the middle of a sentence; "Chem Lab" stays as written. */
const midSentence = (title: string) =>
  /[A-Z]/.test(title.slice(1)) ? title : title.charAt(0).toLowerCase() + title.slice(1);

/**
 * Warning cards for the shared time the calendar reports. It renders into the page (no shadow
 * root) so the app's styles apply, and re-reads the calendar's `overlaps` whenever the plan
 * it was given changes or the calendar emits `calendar-change`.
 */
export class PlanningOverlaps extends LitElement {
  static properties = {
    plan: { attribute: false },
    overlaps: { state: true },
  };
  declare plan: unknown;
  declare overlaps: CalendarOverlap[];
  private watched: TalonCalendar | null = null;
  private readonly onChange = () => void this.refresh();

  constructor() {
    super();
    this.overlaps = [];
  }
  createRenderRoot() {
    return this;
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.watched?.removeEventListener("calendar-change", this.onChange);
    this.watched = null;
  }
  updated() {
    void this.refresh();
  }
  private async refresh() {
    const cal = this.parentElement?.querySelector<TalonCalendar>("talon-calendar") ?? null;
    if (cal !== this.watched) {
      this.watched?.removeEventListener("calendar-change", this.onChange);
      cal?.addEventListener("calendar-change", this.onChange);
      this.watched = cal;
    }
    if (!cal) return;
    await cal.updateComplete;
    const next = cal.overlaps;
    if (JSON.stringify(next) !== JSON.stringify(this.overlaps)) this.overlaps = next;
  }
  render() {
    if (!this.overlaps.length) return nothing;
    return html`<section class="overlap-cards" aria-label="Overlap warnings">
      ${this.overlaps.map((o) => {
        const subject = o.first.fixed ? o.first : o.second.fixed ? o.second : o.first;
        return html`<article class="overlap-card">
          <span class="overlap-icon">${warnIcon}</span>
          <div class="overlap-body">
            <h3>${subject.title} overlap</h3>
            <p>${o.second.title} starts before ${midSentence(o.first.title)} ends.</p>
          </div>
          <p class="overlap-min"><span class="num">${o.minutes}</span> min overlap</p>
        </article>`;
      })}
    </section>`;
  }
}
if (!customElements.get("talon-planning-overlaps")) {
  customElements.define("talon-planning-overlaps", PlanningOverlaps);
}

function problemText(app: TalonApp, p: Problem): string {
  const title = (assignmentId: string) =>
    app.state.assignments.find((a) => a.id === assignmentId)?.title ?? "An assignment";
  const blockTitle = (blockId: string) => {
    const block = app.draft.blocks.find((b) => b.id === blockId);
    return block?.assignmentId ? title(block.assignmentId) : "A block";
  };
  switch (p.kind) {
    case "deadline":
      return `${blockTitle(p.blockId)} ends after it's due.`;
    case "stop-time":
      return `${blockTitle(p.blockId)} runs past the end of the Flight.`;
    case "underplanned":
      return `${title(p.assignmentId)} needs ${p.missingMinutes} more minutes.`;
    default:
      return "Two blocks overlap.";
  }
}

export function planningView(app: TalonApp): TemplateResult {
  const problems = checkPlan(
    app.draft,
    app.planned.assignments,
    app.planned.estimates,
    app.state.fixedEvents,
  );
  // Overlaps, including blocks over fixed events, already show as cards under the calendar.
  // Work that's still waiting to be placed shows in the "To place" list.
  const waiting = new Set(app.unplaced.map((u) => u.block.assignmentId));
  const others = problems.filter(
    (p) =>
      p.kind !== "overlap" &&
      p.kind !== "fixed-event" &&
      !(p.kind === "deadline" && app.lateAlready(p.assignmentId)) &&
      !(p.kind === "underplanned" && waiting.has(p.assignmentId)),
  );
  return html`<section class="planning">
    <p class="hint">
      Place each block. Select a block and use arrow keys, Enter to save, or drag it.
    </p>
    <talon-calendar
      .opening=${app.opening()}
      .stopTime=${app.draft.stopTime}
      .blocks=${app.draft.blocks}
      .unplaced=${app.unplaced}
      .assignments=${app.state.assignments}
      .fixedEvents=${app.state.fixedEvents}
      .now=${app.clock.now().toISOString()}
      @calendar-change=${app.calendarChange}
    ></talon-calendar>
    <talon-planning-overlaps
      .plan=${[app.draft.blocks, app.state.fixedEvents, app.unplaced]}
    ></talon-planning-overlaps>
    ${
      others.length
        ? html`<h3>Other problems</h3>
            <ul class="problems">
              ${others.map((p) => html`<li>${problemText(app, p)}</li>`)}
            </ul>`
        : ""
    }
    <div class="action-bar">
      ${
        app.live
          ? html`<button
              @click=${() => {
                app.screen = "homework";
                app.save();
              }}
            >
              Change homework
            </button>`
          : ""
      }
      <button class="primary" @click=${app.confirmFlight}>Confirm Flight</button>
    </div>
  </section>`;
}
