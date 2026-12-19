import { LitElement, html, svg } from "lit";
import type { Records } from "../../mobile/lmspec/direct.mjs";
import type { Assignment, StudyBlock } from "../../mobile/src/data/types";
import { agendaFor, longDate, weekDays, weekLabel } from "../../mobile/src/data/planner";
import { dateHeading, dueLabel, filterAssignments, newAnnouncements, timeLabel, timeRange, type Filter } from "../../mobile/src/data/logic";
import { planItems } from "../../mobile/src/data/intelligence";
import { ratingsNeeded } from "../../mobile/src/data/evening.ts";
import { proposeBlocks } from "../../mobile/src/data/snapshot";
import { announcementList } from "./class-records";
import { connections } from "./connections";
import { hasSavedBlackbaudSignIn, type BlackbaudSignIn, type BlackbaudState } from "./blackbaud-sign-in";
import type { BlackbaudAssignment, Progress } from "./blackbaud-assignment";
import "./blackbaud-assignment";
import { FocusStore } from "./focus-store.ts";
import { StoreController } from "./store-controller.ts";
import { sessionClock } from "./focus-timer.ts";
import { lastNight } from "./last-night.ts";
import { leaderboard } from "./leaderboard.ts";
import "./tonight";
import "./focus-settings";
import "./alula";
import "./style.css";

const pages = ["Tonight", "Classroom", "Plan", "Leaderboard", "Search", "Settings"] as const;
type Page = (typeof pages)[number];
const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());

class TalonWeb extends LitElement {
  static properties = {
    page: { state: true },
    blackbaud: { state: true },
    course: { state: true },
    query: { state: true },
    classroomView: { state: true },
    filter: { state: true },
    planView: { state: true },
    tonightView: { state: true },
    tick: { state: true },
    selected: { state: true },
  };

  private blackbaud: BlackbaudState = { signedIn: hasSavedBlackbaudSignIn(), syncing: false, error: "" };
  private page: Page = this.blackbaud.signedIn ? "Tonight" : "Settings";
  private course = "";
  private query = "";
  private classroomView = "Assignments";
  private filter: Filter = "upcoming";
  private planView = "Week";
  private tonightView = "Tonight";
  private store: FocusStore | null = null;
  private storeKey = "";
  private controller = new StoreController(this);
  private refreshTimer?: ReturnType<typeof setInterval>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private lastRefresh = 0;
  private tick = Date.now();
  private readonly visibility = () => {
    if (document.visibilityState === "visible" && Date.now() - this.lastRefresh >= 60000) this.refreshClasses();
  };
  private refreshClasses() {
    if (!this.blackbaud.signedIn || document.visibilityState !== "visible") return;
    this.lastRefresh = Date.now();
    void this.connection?.refresh();
  }
  disconnectedCallback() {
    clearInterval(this.refreshTimer); clearInterval(this.clockTimer);
    document.removeEventListener("visibilitychange", this.visibility);
    this.store?.stop(); this.store = null; this.storeKey = ""; this.controller.setStore(null);
    document.title = "Talon";
    super.disconnectedCallback();
  }
  private selected = "";

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.blackbaud.syncing = this.blackbaud.signedIn;
    this.lastRefresh = Date.now();
    this.refreshTimer = setInterval(() => this.refreshClasses(), 300000);
    this.clockTimer = setInterval(() => { this.tick = Date.now(); }, 1000);
    document.addEventListener("visibilitychange", this.visibility);
    document.documentElement.dataset.alTheme = localStorage.getItem("talon.theme") ?? "light";
  }

  private updateConnection(event: CustomEvent<BlackbaudState>) {
    const wasSignedIn = this.blackbaud.signedIn;
    this.blackbaud = event.detail;
    const account = this.blackbaud.signedIn ? this.connection?.focusAccount() : undefined;
    if (!account || account.key !== this.storeKey) {
      this.store?.stop(); this.store = null; this.storeKey = ""; this.controller.setStore(null);
      if (account) { this.store = new FocusStore(account); this.storeKey = account.key; this.controller.setStore(this.store); this.store.start(); }
    }
    if (this.blackbaud.records) this.store?.setAssignments(this.blackbaud.records.assignments);
    if (wasSignedIn && !this.blackbaud.signedIn) {
      this.page = "Settings";
      this.query = "";
      this.course = "";
      this.selected = "";
      this.classroomView = "Assignments";
      this.filter = "upcoming";
      this.planView = "Week";
    } else if (!wasSignedIn && this.blackbaud.signedIn) {
      this.page = "Tonight";
    }
  }

  private get connection() {
    return this.querySelector<BlackbaudSignIn>("talon-blackbaud-sign-in");
  }

  private syncStatus() {
    if (this.blackbaud.syncing && !this.blackbaud.records) return html`<al-progress label="Refreshing Blackbaud classes…"></al-progress>`;
    if (!this.blackbaud.error) return "";
    return html`<al-alert tone="error" role="alert">
      ${this.blackbaud.error}
      <al-button variant="outline" @click=${() => this.connection?.refresh()}>Retry refresh</al-button>
    </al-alert>`;
  }

  private settings() {
    return html`
      ${connections(html`<talon-blackbaud-sign-in @blackbaud-state=${this.updateConnection}></talon-blackbaud-sign-in>`)}
      ${this.store ? html`<talon-focus-settings .store=${this.store}></talon-focus-settings>` : ""}
      <al-card>
        <h2>Appearance</h2>
        <al-switch
          label="Dark mode"
          .checked=${document.documentElement.dataset.alTheme === "dark"}
          @change=${(event: Event) => {
            const theme = (event.target as HTMLInputElement).checked ? "dark" : "light";
            document.documentElement.dataset.alTheme = theme;
            localStorage.setItem("talon.theme", theme);
          }}
        ></al-switch>
      </al-card>`;
  }

  private goToAssignment(assignment: Assignment) {
    this.selected = assignment.id;
    if (this.page !== "Classroom") {
      this.course = "";
      this.filter = "all";
    }
    this.classroomView = "Assignments";
    this.page = "Classroom";
  }

  private assignments(title: string, assignments: Assignment[]) {
    return html`<al-card>
      <header>
        <h2>${title}</h2>
      </header>
      <div class="row labels"><span>Assignment</span><span>Course / source</span><span>Due</span></div>
      ${assignments.length ? assignments.map((assignment) => html`
        <al-button class="assignment-action" variant="outline"
          data-selected=${this.page === "Classroom" && assignment.id === this.selected}
          @click=${() => this.goToAssignment(assignment)}>
          <span class="row">
            <span>${assignment.title}</span>
            <span>${assignment.course}<small>${assignment.source}</small></span>
            <span>${dueLabel(assignment.due, today())}</span>
          </span>
        </al-button>`) : html`<p>No matching assignments.</p>`}
    </al-card>`;
  }

  private updateProgress(event: CustomEvent<{ id: string; progress: Progress }>) {
    const records = this.blackbaud.records;
    if (!records) return;
    const { id, progress } = event.detail;
    this.blackbaud = {
      ...this.blackbaud,
      records: {
        ...records,
        assignments: records.assignments.map((assignment): BlackbaudAssignment => assignment.id !== id
          ? assignment
          : {
              ...assignment,
              progress,
              status: assignment.status === "returned" ? "returned" : progress === "completed" ? "submitted" : "open",
            }),
      },
    };
    this.store?.setAssignments(this.blackbaud.records?.assignments ?? []);
  }

  private tabs(options: string[], selected: string, choose: (value: string) => void) {
    return html`<nav class="tabs workspace-nav">
      ${options.map((option) => html`<al-button variant="outline" data-current=${option === selected}
        @click=${() => choose(option)}>${option}</al-button>`)}
    </nav>`;
  }

  private agenda(date: string, assignments: Assignment[]) {
    const { store } = this;
    const agenda = agendaFor(date, store?.blocks ?? [], assignments);
    const planned = date === today() ? (store?.plan?.blocks ?? []).filter((b) => b.date === date && b.kind === "work") : [];
    if (!agenda.length && !planned.length) return html`<p>Nothing scheduled.</p>`;
    return html`${agenda.map((entry) => html`
      <p><strong>${entry.title}</strong>
        <small>${entry.time ? (entry.end ? timeRange(entry.time, entry.end) : timeLabel(entry.time)) : "Due, time unknown"}</small>
        ${entry.kind === "block" ? html`<al-button variant="outline"
          @click=${() => store?.removeBlock(entry.key)}>Remove</al-button>` : ""}
      </p>`)}
      ${planned.map((b) => html`<p><strong>${b.title}</strong>
        <small>${timeRange(b.start, b.end)}, planned by Talon</small></p>`)}`;
  }

  private content({ assignments, announcements }: Records) {
    const date = today();
    const news = newAnnouncements(announcements, []);
    const days = weekDays(date);
    switch (this.page) {
      case "Tonight":
        return this.store ? this.tonightView === "Last night" ? lastNight(this.store) : html`<talon-tonight .store=${this.store} .assignments=${assignments} .announcements=${announcements}
          .openAssignment=${(a: Assignment) => this.goToAssignment(a)} .navigate=${(page: Page) => { this.page = page; }}></talon-tonight>` : "";
      case "Leaderboard":
        return this.store ? leaderboard(this.store) : "";
      case "Classroom": {
        if (this.classroomView === "Announcements") {
          return html`<al-card class="announcements-card">${announcementList(news)}</al-card>`;
        }
        const courses = [...new Set(assignments.map(({ course }) => course))].sort();
        const course = courses.includes(this.course) ? this.course : "";
        const filtered = filterAssignments(assignments, this.filter, date).filter((a) => !course || a.course === course);
        const selected = filtered.find((assignment) => assignment.id === this.selected) ?? filtered[0];
        return html`
          <al-select label="Course" .value=${course}
            @change=${(event: Event) => (this.course = (event.target as HTMLSelectElement).value)}>
            <option value="">All courses</option>
            ${courses.map((name) => html`<option value=${name}>${name}</option>`)}
          </al-select>
          <al-select label="Assignment status" .value=${this.filter}
            @change=${(event: Event) => (this.filter = (event.target as HTMLSelectElement).value as Filter)}>
            <option value="upcoming">Upcoming</option><option value="all">All</option><option value="returned">Returned</option>
          </al-select>
          <div class="grid">
            <div>${this.assignments("Assignments", filtered)}</div>
            <div>${selected ? html`<talon-blackbaud-assignment
              .assignment=${selected} .store=${this.store} .estimatePlausible=${!!this.store && !this.store.difficulty[selected.id]?.fallback && ratingsNeeded(assignments, this.store.difficulty, new Set()).some(a => a.id === selected.id)} .onStart=${() => { if (this.store?.startFocus(selected)) { this.tonightView = "Tonight"; this.page = "Tonight"; } }} .capabilities=${this.blackbaud.capabilities} .connection=${this.connection}
              @assignment-progress=${this.updateProgress}></talon-blackbaud-assignment>` : ""}</div>
          </div>`;
      }
      case "Plan": {
        if (this.planView === "Suggested") {
          const blocks = this.store?.blocks ?? [];
          const estimates = Object.fromEntries(assignments.map(a => [a.id, Math.ceil((this.store?.estimate(a).minutes ?? 0) / 5) * 5]));
          const proposals = proposeBlocks(assignments, blocks, date, estimates);
          const items = planItems(proposals, blocks, estimates, assignments).filter(({ status }) => status === "new");
          return html`<al-card>
            <h2>Suggested plan</h2>
            ${items.length ? items.map(({ title, assignmentId, date: day, start, end }) => html`
              <p><strong>${title}</strong><small>${longDate(day)}, ${timeRange(start, end)} (${estimates[assignmentId]} min)</small></p>
              <al-button variant="outline" @click=${() => {
                this.store?.addBlock({ id: assignmentId, assignmentId, date: day, start, end });
                this.planView = "Week";
              }}>Add study block</al-button>
            `) : html`<p>No upcoming assignments to schedule.</p>`}
          </al-card>`;
        }
        return html`<div class=${this.planView === "List" ? "agenda" : "calendar"}>
          ${days.map((day) => html`<article>
            <h2>${longDate(day.date)}</h2>${this.agenda(day.date, assignments)}
          </article>`)}
        </div>`;
      }
      case "Search": {
        const query = this.query.trim().toLowerCase();
        return html`
          <al-text-field type="search" label="Search assignments or courses" .value=${this.query}
            @input=${(event: Event) => (this.query = (event.target as HTMLInputElement).value)}></al-text-field>
          ${this.assignments("Assignments", assignments.filter(({ title, course }) =>
            [title, course].some((value) => value.toLowerCase().includes(query))))}`;
      }
      default:
        return "";
    }
  }

  private navAction(page: Page) {
    return html`<al-button variant="outline" data-current=${this.page === page}
      ?disabled=${!this.blackbaud.signedIn && page !== "Settings"}
      @click=${() => (this.page = page)}>
      ${page === "Search" || page === "Settings" ? html`<svg slot="leading"
        width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none"
        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        ${page === "Search" ? svg`<circle cx="10" cy="10" r="8"/><path d="M16 16l6 6"/>` :
          svg`<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.7 3 2 .95 3-.9 2 3.5-2.3 2.1v2.7l2.3 2.1-2 3.5-3-.9-2 .95L14 22h-4l-.7-3-2-.95-3 .9-2-3.5 2.3-2.1v-2.7L2.4 8.55l2-3.5 3 .9 2-.95Z"/>`}
      </svg>` : ""}
      ${page}</al-button>`;
  }

  render() {
    const { records, signedIn } = this.blackbaud;
    document.title = this.store?.current ? `${sessionClock(this.store.current, this.tick)} · ${this.store.current.course} · Talon` : "Talon";
    return html`
      <nav class="workspace-nav workspace-header" aria-label="Workspace">
        <strong>talon.</strong>
        <div class="workspace-routes">${pages.slice(0, 4).map((page) => this.navAction(page))}</div>
        <div class="workspace-actions">${this.navAction("Search")}${this.navAction("Settings")}</div>
      </nav>
      ${this.store?.current && (this.page !== "Tonight" || this.tonightView !== "Tonight") ? html`<div class="timer-bar"><span>${this.store.current.course} · ${sessionClock(this.store.current, this.tick)}</span><al-button class="text-action" variant="outline" @click=${() => { this.page = "Tonight"; this.tonightView = "Tonight"; }}>Back to timer</al-button></div>` : ""}
      ${this.page === "Tonight" ? this.tabs(["Tonight", "Last night"], this.tonightView, view => { this.tonightView = view; }) : ""}
      ${this.page === "Classroom" ? this.tabs(["Assignments", "Announcements"], this.classroomView, (view) => (this.classroomView = view)) : ""}
      ${this.page === "Plan" ? this.tabs(["Week", "List", "Suggested"], this.planView, (view) => (this.planView = view)) : ""}
      <main class="live-workspace">
        <header><div>
          <h1>${this.page === "Tonight" ? (this.tonightView === "Last night" ? "Last night" : dateHeading(today())) : this.page === "Classroom" && this.classroomView === "Announcements" ? "Announcements" : this.page}</h1>
          ${this.page === "Plan" ? weekLabel(today()) : ""}
          ${this.page === "Classroom" && this.classroomView === "Announcements" ? "Updates from your classes" : ""}
        </div>
        </header>
        <section ?hidden=${this.page !== "Settings"}>${this.settings()}</section>
        ${signedIn && this.page !== "Settings" ? html`
          ${this.syncStatus()}
          ${records ? this.content(records) : ""}
        ` : ""}
      </main>`;
  }
}

customElements.define("talon-app", TalonWeb);
