import { LitElement, html, type PropertyValues } from "lit";
import { eveningItems, titleOf, type Item } from "../../mobile/src/components/tonight/items.ts";
import {
  dueLabel,
  filterAssignments,
  minutesBetween,
  newAnnouncements,
  ordinal,
  timeLabel,
} from "../../mobile/src/data/logic.ts";
import { localDate, localTime } from "../../mobile/src/data/evening.ts";
import { sessionTimes } from "../../mobile/src/data/focus-formulas.ts";
import { currentNight } from "../../mobile/src/data/night.ts";
import { nextRound, roundAt } from "../../mobile/src/data/rounds.ts";
import type { Announcement, Assignment } from "../../mobile/src/data/types.ts";
import type { FocusSession } from "../../mobile/src/data/focus-types.ts";
import type { FocusStore } from "./focus-store.ts";
import { timer } from "./focus-timer.ts";
import { StoreController } from "./store-controller.ts";
import { announcementList } from "./class-records";

type Page = "Classroom" | "Plan" | "Leaderboard";

const unlocks = (count: number) => `${count} ${count === 1 ? "unlock" : "unlocks"}`;
/** 3 pm, or 8:30 am. */
const shortTime = (ms: number) => timeLabel(localTime(ms)).replace(":00", "");

class TonightView extends LitElement {
  static properties = {
    store: { attribute: false },
    assignments: { attribute: false },
    announcements: { attribute: false },
    dialog: { state: true },
    reply: { state: true },
    busy: { state: true },
    tick: { state: true },
    ended: { state: true },
  };
  store!: FocusStore;
  assignments: Assignment[] = [];
  announcements: Announcement[] = [];
  openAssignment: (assignment: Assignment) => void = () => {};
  navigate: (page: Page) => void = () => {};
  private controller = new StoreController(this);
  private dialog: "" | "unlock" | "finish" | "split" = "";
  private splitting = "";
  private reply = "";
  private busy = false;
  private tick = Date.now();
  private ended: FocusSession | null = null;
  private lastCurrent: FocusSession | null = null;
  private interval?: ReturnType<typeof setInterval>;
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.interval = setInterval(() => {
      this.tick = Date.now();
    }, 1000);
  }
  disconnectedCallback() {
    clearInterval(this.interval);
    super.disconnectedCallback();
  }
  protected firstUpdated() {
    if (this.store.current) this.focusHeading("focus");
  }
  private focusHeading(name: "focus" | "result" | "tonight") {
    void this.updateComplete.then(() => this.querySelector<HTMLElement>(`#${name}-heading`)?.focus());
  }
  protected willUpdate(changes: PropertyValues<this>) {
    const { current, sessions } = this.store;
    if (changes.has("store")) {
      this.controller.setStore(this.store);
      this.lastCurrent = current;
    }
    const last = this.lastCurrent;
    if (last && !current) {
      this.dialog = "";
      this.ended = sessions.find((s) => s.id === last.id && s.endedAt !== undefined) ?? null;
      if (this.ended) this.focusHeading("result");
    } else if (!last && current) {
      this.dialog = "";
      this.ended = null;
      this.focusHeading("focus");
    }
    this.lastCurrent = current;
  }
  private async changePlan(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const field = form.querySelector("al-text-field") as HTMLElement & { value: string };
    const text = field.value.trim();
    if (!text || this.busy) return;
    this.busy = true;
    this.reply = "";
    try {
      this.reply = await this.store.applyChange(text);
      field.value = "";
    } catch (error) {
      this.reply = error instanceof Error ? error.message : "That change failed.";
    } finally {
      this.busy = false;
    }
  }

  /** The session that ended most recently, until the student taps Done. */
  private result(session: FocusSession) {
    const score = this.store.resultFor(session)?.score;
    const minutes = Math.round(sessionTimes(session, session.endedAt ?? this.tick).taskMinutes);
    return html`<h2 id="result-heading" tabindex="-1">Session finished</h2>
      <p>${minutes} min worked</p>
      <p>${unlocks(session.unlocks.length)}${score === undefined ? "" : `, ${Math.round(score)} points`}</p>
      ${session.endReason === "submitted" ? html`<p>Blackbaud shows you turned it in.</p>` : ""}
      <al-button
        @click=${() => {
          this.ended = null;
          this.focusHeading("tonight");
        }}
        >Done</al-button
      >`;
  }

  private heading(text: string) {
    return html`<h2 id="tonight-heading" tabindex="-1">${text}</h2>`;
  }

  /** What to do now, or what comes next. */
  private now(current: Item | undefined, upcoming: Item | undefined, worked: number) {
    const { store } = this;
    const featured = current ?? upcoming;
    if (store.planError) return html`<al-alert tone="error" role="alert">${store.planError}</al-alert>`;
    if (!featured) {
      if (!this.assignments.some((a) => a.status === "open")) return this.heading("No open assignments");
      return html`${this.heading("You're done for tonight")}
      ${worked ? html`<p>${worked} min worked</p>` : ""}`;
    }
    const assignment = this.assignments.find((a) => a.id === featured.assignmentId && a.status === "open");
    const split =
      assignment && featured.kind === "work" && !featured.pinned ? this.splitAction(assignment) : "";
    if (!roundAt(store.now)) {
      return html`${this.heading(`Starts at ${shortTime(nextRound(store.now).opensAt)}`)}
        <p>First up: ${titleOf(featured)}</p>
        <div class="actions">${split}</div>`;
    }
    if (!current) {
      return html`${this.heading(`Next at ${timeLabel(featured.start)}`)}
        <p>${titleOf(featured)}</p>
        <div class="actions">${split}</div>`;
    }
    if (!assignment || current.kind !== "work") {
      return html`${this.heading(titleOf(current))}
        <p>Until ${timeLabel(current.end)}${upcoming ? `. Next: ${titleOf(upcoming)}` : ""}</p>`;
    }
    const { reason } = store.estimate(assignment);
    const due = assignment.due ? `. Due ${this.dueText(assignment)}` : "";
    return html`<p>${assignment.course}</p>
      ${this.heading(titleOf(current))}
      <p>${minutesBetween(current.start, current.end)} min, until ${timeLabel(current.end)}${due}</p>
      ${reason ? html`<p><small>${reason}</small></p>` : ""}
      <div class="actions">
        <al-button @click=${() => store.startFocus(assignment, current.part)}>Start</al-button>${split}
      </div>`;
  }

  private splitAction({ id }: Assignment) {
    const { store } = this;
    if (store.canUnsplit(id)) {
      return html`<al-button class="text-action" variant="outline" @click=${() => store.unsplitAssignment(id)}
        >Undo split</al-button
      >`;
    }
    if (!store.canSplit(id)) return "";
    return html`<al-button
      class="text-action"
      variant="outline"
      @click=${() => {
        this.splitting = id;
        this.dialog = "split";
      }}
      >Split into parts</al-button
    >`;
  }

  private dueText({ due }: Assignment) {
    const now = new Date(this.store.now);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    return due?.date === localDate(tomorrow)
      ? "tomorrow"
      : dueLabel(due, localDate(this.store.now)).replace(/^Today/, "today");
  }

  private dueSoon() {
    const today = localDate(this.store.now);
    const risk = new Set(this.store.plan?.atRisk ?? []);
    const open = this.assignments.filter((a) => a.status === "open");
    const due = [
      ...open.filter((a) => risk.has(a.id)),
      ...filterAssignments(this.assignments, "upcoming", today).filter((a) => !risk.has(a.id)),
    ].slice(0, 4);
    return html`<al-card>
      <h2>Due soon</h2>
      ${
        due.length
          ? due.map(
              (a) =>
                html`<al-button
                  class="assignment-action"
                  variant="outline"
                  @click=${() => this.openAssignment(a)}
                  ><span
                    ><strong>${a.title}</strong
                    ><small
                      >${a.course} · ${this.store.estimate(a).minutes} min · ${dueLabel(a.due, today)}</small
                    >${risk.has(a.id) ? html`<small>Might not fit before it's due</small>` : ""}</span
                  ></al-button
                >`,
            )
          : html`<p>Nothing is coming up.</p>`
      }
      ${this.link("All classes", "Classroom")}
    </al-card>`;
  }

  private link(text: string, page: Page) {
    return html`<al-button class="text-action" variant="outline" @click=${() => this.navigate(page)}
      >${text}</al-button
    >`;
  }

  private standing() {
    const { store } = this;
    if (!roundAt(store.now)) return "";
    const ranked = (store.leaderboard?.rows ?? [])
      .filter((row) => row.rating !== null && row.qualifies)
      .sort((a, b) => a.rank - b.rank);
    const index = ranked.findIndex((row) => row.isMe);
    if (index < 0) return "";
    const me = ranked[index];
    const other = index ? ranked[index - 1] : ranked[1];
    const gap = other ? Math.abs(Math.round((me.rating ?? 0) - (other.rating ?? 0))) : 0;
    const text = `${ordinal(me.rank)} of ${ranked.length} tonight`;
    return html`<al-card>
      <h2>Standing</h2>
      ${this.link(other ? `${text}, ${gap} ${index ? "behind" : "ahead of"} ${other.name}` : text, "Leaderboard")}
    </al-card>`;
  }

  private dialogs() {
    const { store } = this;
    const close = () => {
      this.dialog = "";
    };
    const titles = { "": "", unlock: "How long?", finish: "Finish this session?", split: "Split into parts" };
    return html`<al-dialog .open=${!!this.dialog} @close=${close}>
      <span slot="title">${titles[this.dialog]}</span>
      ${
        this.dialog === "unlock"
          ? html`<p>
                Talon works on the honor system and blocks nothing. Take an unlock before you open a
                distracting app or site.
              </p>
              <div class="actions">
                ${[5, 10, 15].map(
                  (minutes) =>
                    html`<al-button
                      variant="outline"
                      ?disabled=${minutes > store.allowanceLeft}
                      @click=${() => {
                        if (store.takeUnlock(minutes)) close();
                      }}
                      >${minutes} min</al-button
                    >`,
                )}
              </div>`
          : this.dialog === "finish"
            ? html`<al-button slot="footer" variant="outline" @click=${close}>Keep going</al-button
                ><al-button
                  slot="footer"
                  @click=${() => {
                    close();
                    void store.finishFocus("done");
                  }}
                  >Finish</al-button
                >`
            : this.dialog === "split"
              ? html`<div class="actions">
                  ${[2, 3, 4].map(
                    (count) =>
                      html`<al-button
                        variant="outline"
                        @click=${() => {
                          store.splitAssignment(this.splitting, count);
                          close();
                        }}
                        >${count} parts</al-button
                      >`,
                  )}
                </div>`
              : ""
      }
    </al-dialog>`;
  }

  render() {
    const { store } = this;
    const next = nextRound(store.now);
    const items = eveningItems(store.plan, store.blocks, this.assignments, store.now, next.closesAt);
    const current = items.find((i) => i.startsAt <= store.now);
    const upcoming = items.find((i) => i.startsAt > store.now && i.kind !== "break");
    const later = items
      .filter((i) => i.startsAt > store.now && i.kind !== "break" && (current || i !== upcoming))
      .slice(0, 4);
    const news = newAnnouncements(this.announcements, []).slice(0, 2);
    const night = currentNight(next, store.sessions, this.tick);
    const unsent = store.unsentCount;
    const running = store.current;
    return html`
      ${
        store.error
          ? html`<al-alert tone="error" role="alert"
              >${store.error}
              <al-button variant="outline" @click=${() => store.clearError()}>Dismiss</al-button></al-alert
            >`
          : ""
      }
      ${unsent ? html`<p role="status">${unsent} ${unsent === 1 ? "session hasn't" : "sessions haven't"} been sent yet. Talon will keep trying.</p>` : ""}
      <div class="grid">
        <div>
          <al-card class="now">
            ${
              running
                ? timer(
                    store,
                    this.tick,
                    (name) => {
                      this.dialog = name;
                    },
                    this.assignments.find((a) => a.id === running.assignmentId),
                  )
                : this.ended
                  ? this.result(this.ended)
                  : this.now(current, upcoming, night.minutes)
            }
          </al-card>
          ${this.dueSoon()}
          ${
            news.length
              ? html`<al-card>
                  <h2>New announcements</h2>
                  ${announcementList(news)}
                </al-card>`
              : ""
          }
        </div>
        <div>
          ${this.standing()}
          ${
            night.sessions.length
              ? html`<al-card>
                  <h2>So far tonight</h2>
                  <p>${night.minutes} min worked, ${unlocks(night.unlocks)}</p>
                </al-card>`
              : ""
          }
          <al-card>
            <h2>Later</h2>
            ${
              later.length
                ? later.map((i) => html`<p>${timeLabel(i.start)} · ${titleOf(i)}</p>`)
                : html`<p>Nothing else is planned.</p>`
            }
            ${this.link("Open plan", "Plan")}
          </al-card>
          <al-card>
            <h2>Something changed?</h2>
            <form @submit=${this.changePlan}>
              <al-text-field
                label="Tell Talon what's different tonight"
                placeholder="Practice ran late"
              ></al-text-field>
              <al-button type="submit" variant="outline" ?disabled=${this.busy}
                >${this.busy ? "Updating plan…" : "Update plan"}</al-button
              >
            </form>
            ${this.reply ? html`<p role="status">${this.reply}</p>` : ""}
          </al-card>
        </div>
      </div>
      ${this.dialogs()}
    `;
  }
}
customElements.define("talon-tonight", TonightView);
