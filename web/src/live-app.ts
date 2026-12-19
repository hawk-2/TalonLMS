import { LitElement, html, type TemplateResult } from "lit";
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
import { flight, sessionClock } from "./focus-timer.ts";
import { currentNight } from "../../mobile/src/data/night.ts";
import { nextRound, roundAt } from "../../mobile/src/data/rounds.ts";
import { courseDot, courseNames } from "./course.ts";
import { icon } from "./icons.ts";
import { lastNight } from "./last-night.ts";
import { leaderboard } from "./leaderboard.ts";
import "./tonight";
import "./focus-settings";
import "./alula";
import "./scene.ts";
import "./theme.ts";
import "./style.css";
import "./night.css";

// In the order of the phone's tab bar. Search has no tab there.
const pages = ["Tonight", "Plan", "Flock", "Classes", "Settings", "Search"] as const;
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
    this.heroSize.disconnect(); this.measured = undefined;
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
    // One look at every hour, as on the phone.
    document.documentElement.dataset.alTheme = "dark";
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
      Couldn't refresh your classes. ${this.blackbaud.error.replace(/ Try again\.$/, "")}
      <al-button variant="outline" @click=${() => this.connection?.refresh()}>Try again</al-button>
    </al-alert>`;
  }

  private settings() {
    return html`
      ${connections(html`<talon-blackbaud-sign-in @blackbaud-state=${this.updateConnection}></talon-blackbaud-sign-in>`)}
      ${this.store ? html`<talon-focus-settings .store=${this.store}></talon-focus-settings>` : ""}
    `;
  }

  private goToAssignment(assignment: Assignment) {
    this.selected = assignment.id;
    if (this.page !== "Classes") {
      this.course = "";
      this.filter = "all";
    }
    this.classroomView = "Assignments";
    this.page = "Classes";
  }

  private assignments(title: string, assignments: Assignment[]) {
    const courses = courseNames(this.blackbaud.records?.assignments ?? []);
    const date = today();
    return html`<section class="list">
      <h2>${title}</h2>
      ${assignments.length ? assignments.map((assignment) => html`
        <al-button class="assignment-action" variant="outline"
          data-selected=${this.page === "Classes" && assignment.id === this.selected}
          @click=${() => this.goToAssignment(assignment)}>
          <span class="entry">
            ${courseDot(assignment.course, courses)}
            <span><strong>${assignment.title}</strong><small>${assignment.course}, ${assignment.source}</small></span>
            <span class="when" ?data-late=${!!assignment.due && assignment.status === "open" && assignment.due.date <= date}>${dueLabel(assignment.due, date)}</span>
          </span>
        </al-button>`) : html`<p class="muted">No matching assignments.</p>`}
    </section>`;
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
    return html`<nav class="tabs" aria-label="View">
      ${options.map((option) => html`<al-button variant="outline" data-current=${option === selected}
        @click=${() => choose(option)}>${option}</al-button>`)}
    </nav>`;
  }

  private agenda(date: string, assignments: Assignment[]) {
    const { store } = this;
    const agenda = agendaFor(date, store?.blocks ?? [], assignments);
    const planned = date === today() ? (store?.plan?.blocks ?? []).filter((b) => b.date === date && b.kind === "work") : [];
    if (!agenda.length && !planned.length) return html`<p class="muted">Nothing scheduled.</p>`;
    return html`${agenda.map((entry) => html`
      <p><strong>${entry.title}</strong>
        <small>${entry.time ? (entry.end ? timeRange(entry.time, entry.end) : timeLabel(entry.time)) : "Due, time unknown"}</small>
        ${entry.kind === "block" ? html`<al-button variant="outline"
          @click=${() => store?.removeBlock(entry.key)}>Remove</al-button>` : ""}
      </p>`)}
      ${planned.map((b) => html`<p><strong>${b.title}</strong>
        <small>${timeRange(b.start, b.end)}, planned by Talon</small></p>`)}`;
  }

  private content({ assignments, announcements }: Records, top: TemplateResult) {
    const date = today();
    const news = newAnnouncements(announcements, []);
    const days = weekDays(date);
    switch (this.page) {
      case "Tonight":
        return this.store ? this.tonightView === "Last night" ? lastNight(this.store, top, courseNames(assignments)) : html`<talon-tonight .top=${top} .store=${this.store} .assignments=${assignments} .announcements=${announcements}
          .openAssignment=${(a: Assignment) => this.goToAssignment(a)} .navigate=${(page: Page) => { this.page = page; }}></talon-tonight>` : "";
      case "Flock":
        return this.store ? leaderboard(this.store, top) : "";
      case "Classes": {
        if (this.classroomView === "Announcements") {
          return html`<al-card class="announcements-card">${announcementList(news)}</al-card>`;
        }
        const courses = [...new Set(assignments.map(({ course }) => course))].sort();
        const course = courses.includes(this.course) ? this.course : "";
        const filtered = filterAssignments(assignments, this.filter, date).filter((a) => !course || a.course === course);
        const selected = filtered.find((assignment) => assignment.id === this.selected) ?? filtered[0];
        return html`
          <div class="filters"><al-select label="Course" .value=${course}
            @change=${(event: Event) => (this.course = (event.target as HTMLSelectElement).value)}>
            <option value="">All courses</option>
            ${courses.map((name) => html`<option value=${name}>${name}</option>`)}
          </al-select>
          <al-select label="Assignment status" .value=${this.filter}
            @change=${(event: Event) => (this.filter = (event.target as HTMLSelectElement).value as Filter)}>
            <option value="upcoming">Upcoming</option><option value="all">All</option><option value="returned">Returned</option>
          </al-select></div>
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
          ${days.map((day) => html`<article ?data-today=${day.date === date}>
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
      @click=${() => (this.page = page)}>${icon(page)}${page}</al-button>`;
  }

  /** The heading over the sky, with the page's views next to it. */
  private top() {
    const { page } = this;
    const welcome = !this.blackbaud.signedIn;
    const title = welcome ? "Sign in" : page === "Tonight" ? (this.tonightView === "Last night" ? "Last night" : dateHeading(today()))
      : page === "Classes" && this.classroomView === "Announcements" ? "Announcements" : page;
    return html`<header class="top">
      <div>
        <h1>${title}</h1>
        ${welcome ? html`<p>Connect Blackbaud and Talon plans tonight's homework.</p>` : ""}
        ${page === "Plan" ? html`<p>${weekLabel(today())}</p>` : ""}
      </div>
      ${page === "Tonight" ? this.tabs(["Tonight", "Last night"], this.tonightView, view => { this.tonightView = view; }) : ""}
      ${page === "Classes" ? this.tabs(["Assignments", "Announcements"], this.classroomView, (view) => (this.classroomView = view)) : ""}
      ${page === "Plan" ? this.tabs(["Week", "List", "Suggested"], this.planView, (view) => (this.planView = view)) : ""}
    </header>`;
  }

  /** One sky behind every page, so it can slide and the hawk can climb as the page changes. */
  private scene() {
    const { store, page } = this;
    const { records, signedIn } = this.blackbaud;
    const onTonight = page === "Tonight" && this.tonightView === "Tonight";
    const session = onTonight ? store?.current : undefined;
    const round = store && roundAt(store.now);
    const board = round && store.leaderboard?.round === round.id ? store.leaderboard : null;
    const onFlock = page === "Flock" && !!store;
    const worked = onTonight && store ? currentNight(nextRound(store.now), store.sessions, this.tick).minutes : 0;
    const flying = session ? flight(session, this.tick) : { mode: "still" as const, height: 0.2 + 0.8 * Math.min(1, worked / 180) };
    // Signing in and last night's report both happen at dawn, as on the phone.
    const dawn = !signedIn || (page === "Tonight" && this.tonightView === "Last night");
    return html`<talon-scene .mode=${flying.mode} .climb=${flying.height} .minute=${dawn ? 392 : undefined}
      .shift=${pages.indexOf(page) * 18} .hawk=${(page === "Tonight" && !!records) || !signedIn}
      .birds=${onFlock ? (board?.rows ?? []) : null}
      .loading=${onFlock && !!round && store.leaderboardLoading && !board}></talon-scene>`;
  }

  private measured?: Element;
  private readonly heroSize = new ResizeObserver(() => {
    const main = this.querySelector("main");
    if (!this.measured || !main) return;
    const hero = this.measured.getBoundingClientRect();
    this.style.setProperty("--scene-height", `${Math.ceil(hero.bottom - this.getBoundingClientRect().top)}px`);
    // A refresh error above the hero moves the birds and the moon down with it.
    this.style.setProperty("--scene-drop", `${Math.max(0, Math.round(hero.top - main.getBoundingClientRect().top))}px`);
  });
  /** The sky ends where the page's first section does. */
  protected updated() {
    const drawn = this.querySelector<LitElement>("talon-tonight")?.updateComplete ?? Promise.resolve();
    void drawn.then(() => {
      const hero = [...this.querySelectorAll(".hero")].find((el) => !el.closest("[hidden]"));
      if (!hero || hero === this.measured) return;
      this.heroSize.disconnect();
      this.measured = hero;
      this.heroSize.observe(hero);
      this.heroSize.observe(this.querySelector("main")!);
    });
  }

  render() {
    const { records, signedIn } = this.blackbaud;
    const current = this.store?.current;
    const { page } = this;
    const away = page !== "Tonight" || this.tonightView !== "Tonight";
    // These pages draw their own first section.
    const ownHero = signedIn && !!records && !!this.store && (page === "Tonight" || page === "Flock");
    document.title = current ? `${sessionClock(current, this.tick)} · ${current.course} · Talon` : "Talon";
    return html`
      <div class="scene-box">${this.scene()}</div>
      <nav class="dock" aria-label="Workspace">
        <strong>talon.</strong>
        <div class="routes">${pages.slice(0, 5).map((name) => this.navAction(name))}</div>
        ${this.navAction("Search")}
      </nav>
      ${current && away ? html`<div class="timer-bar"><span>${current.course}, ${sessionClock(current, this.tick)}</span><al-button @click=${() => { this.page = "Tonight"; this.tonightView = "Tonight"; }}>Back to timer</al-button></div>` : ""}
      <main class="live-workspace">
        ${ownHero ? "" : html`<section class="hero" data-size=${signedIn ? "short" : "welcome"}>${this.top()}</section>`}
        <section class="ground" ?hidden=${page !== "Settings"}>${this.settings()}</section>
        ${signedIn && page !== "Settings" ? html`
          ${this.blackbaud.error || (this.blackbaud.syncing && !records) ? html`<section class="ground notice" ?data-over-sky=${ownHero}>${this.syncStatus()}</section>` : ""}
          ${records ? (ownHero ? this.content(records, this.top()) : html`<section class="ground">${this.content(records, this.top())}</section>`) : ""}
        ` : ""}
      </main>`;
  }
}

customElements.define("talon-app", TalonWeb);
