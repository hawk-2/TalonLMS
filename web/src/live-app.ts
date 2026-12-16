import { LitElement, html, svg } from "lit";
import type { Records } from "../../mobile/lmspec/direct.mjs";
import type { Assignment, StudyBlock } from "../../mobile/src/data/types";
import { agendaFor, longDate, weekDays, weekLabel } from "../../mobile/src/data/planner";
import { dateHeading, dueLabel, filterAssignments, todaySummary, newAnnouncements, type Filter } from "../../mobile/src/data/logic";
import { planItems } from "../../mobile/src/data/intelligence";
import { proposeBlocks } from "../../mobile/src/data/snapshot";
import { announcementList } from "./class-records";
import { connections } from "./connections";
import { hasSavedBlackbaudSignIn, type BlackbaudSignIn, type BlackbaudState } from "./blackbaud-sign-in";
import type { BlackbaudAssignment, Progress } from "./blackbaud-assignment";
import "./blackbaud-assignment";
import "./live-chat";
import "./alula";
import "./style.css";

const pages = ["Home", "Classroom", "Plan", "Chat", "Search", "Settings"] as const;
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
    blocks: { state: true },
    selected: { state: true },
  };

  private blackbaud: BlackbaudState = { signedIn: hasSavedBlackbaudSignIn(), syncing: false, error: "" };
  private page: Page = this.blackbaud.signedIn ? "Home" : "Settings";
  private course = "";
  private query = "";
  private classroomView = "Assignments";
  private filter: Filter = "upcoming";
  private planView = "Week";
  private blocks: StudyBlock[] = [];
  private selected = "";

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.blackbaud.syncing = this.blackbaud.signedIn;
    document.documentElement.dataset.alTheme = localStorage.getItem("talon.theme") ?? "light";
  }

  private updateConnection(event: CustomEvent<BlackbaudState>) {
    const wasSignedIn = this.blackbaud.signedIn;
    this.blackbaud = event.detail;
    if (wasSignedIn && !this.blackbaud.signedIn) {
      this.page = "Settings";
      this.query = "";
      this.course = "";
      this.blocks = [];
      this.selected = "";
      this.classroomView = "Assignments";
      this.filter = "upcoming";
      this.planView = "Week";
    } else if (!wasSignedIn && this.blackbaud.signedIn) {
      this.page = "Home";
    }
  }

  private get connection() {
    return this.querySelector<BlackbaudSignIn>("talon-blackbaud-sign-in");
  }

  private syncStatus() {
    if (this.blackbaud.syncing) return html`<al-progress label="Refreshing Blackbaud classes…"></al-progress>`;
    if (!this.blackbaud.error) return "";
    return html`<al-alert tone="error" role="alert">
      ${this.blackbaud.error}
      <al-button variant="outline" @click=${() => this.connection?.refresh()}>Retry refresh</al-button>
    </al-alert>`;
  }

  private settings() {
    return html`
      ${connections(html`<talon-blackbaud-sign-in @blackbaud-state=${this.updateConnection}></talon-blackbaud-sign-in>`)}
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
        ${this.page === "Home" && title === "Upcoming assignments"
          ? html`<al-button class="text-action" variant="outline" @click=${() => {
              this.classroomView = "Assignments";
              this.filter = "upcoming";
              this.page = "Classroom";
            }}>All assignments</al-button>` : ""}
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
  }

  private tabs(options: string[], selected: string, choose: (value: string) => void) {
    return html`<nav class="tabs workspace-nav">
      ${options.map((option) => html`<al-button variant="outline" data-current=${option === selected}
        @click=${() => choose(option)}>${option}</al-button>`)}
    </nav>`;
  }

  private agenda(date: string, assignments: Assignment[], blocks: StudyBlock[]) {
    const agenda = agendaFor(date, blocks, assignments);
    return agenda.length ? agenda.map((entry) => html`
      <p><strong>${entry.title}</strong>
        <small>${entry.time ?? "Due time unknown"}${entry.end ? ` – ${entry.end}` : ""}</small>
        ${entry.kind === "block" ? html`<al-button variant="outline"
          @click=${() => (this.blocks = this.blocks.filter((block) => block.id !== entry.key))}>Remove</al-button>` : ""}
      </p>`) : html`<p>Nothing scheduled.</p>`;
  }

  private content({ assignments, announcements }: Records) {
    const date = today();
    const news = newAnnouncements(announcements, []);
    const days = weekDays(date);
    switch (this.page) {
      case "Home":
        return html`<div class="grid">
          <div>
            ${this.assignments("Upcoming assignments", filterAssignments(assignments, "upcoming", date).slice(0, 3))}
            ${this.assignments("Returned work", filterAssignments(assignments, "returned", date))}
            <al-card>
              <h2>New announcements</h2>${announcementList(news.slice(0, 3))}
              <al-button variant="outline" @click=${() => {
                this.classroomView = "Announcements";
                this.page = "Classroom";
              }}>All announcements</al-button>
            </al-card>
          </div>
          <div><al-card>
            <h2>Today’s schedule</h2>${this.agenda(date, assignments, this.blocks)}
            <al-button variant="outline" @click=${() => {
              this.planView = "Suggested";
              this.page = "Plan";
            }}>Review suggested plan</al-button>
          </al-card>
          <al-card>
            <h2>Work summary</h2>
            <div class="stats">
              <div><b>${assignments.filter((a) => a.status === "open" && a.due && days.some((day) => day.date === a.due?.date)).length}</b><small>Due this week</small></div>
              <div><b>${assignments.filter((a) => a.status !== "open").length}</b><small>Submitted or returned</small></div>
            </div>
          </al-card></div>
        </div>`;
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
              .assignment=${selected} .capabilities=${this.blackbaud.capabilities} .connection=${this.connection}
              @assignment-progress=${this.updateProgress}></talon-blackbaud-assignment>` : ""}</div>
          </div>`;
      }
      case "Plan": {
        if (this.planView === "Suggested") {
          const proposals = proposeBlocks(assignments, this.blocks, date);
          const items = planItems(proposals, this.blocks, {}, assignments).filter(({ status }) => status === "new");
          return html`<al-card>
            <h2>Suggested plan</h2>
            ${items.length ? items.map(({ title, assignmentId, date: day, start, end }) => html`
              <p><strong>${title}</strong><small>${longDate(day)} · ${start} – ${end}</small></p>
              <al-button variant="outline" @click=${() => {
                this.blocks = [...this.blocks, { id: assignmentId, assignmentId, date: day, start, end }];
                this.planView = "Week";
              }}>Add study block</al-button>
            `) : html`<p>No upcoming assignments to schedule.</p>`}
          </al-card>`;
        }
        return html`<div class=${this.planView === "List" ? "agenda" : "calendar"}>
          ${days.map((day) => html`<article>
            <h2>${longDate(day.date)}</h2>${this.agenda(day.date, assignments, this.blocks)}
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
    return html`
      <nav class="workspace-nav workspace-header" aria-label="Workspace">
        <strong>talon.</strong>
        <div class="workspace-routes">${pages.slice(0, 4).map((page) => this.navAction(page))}</div>
        <div class="workspace-actions">${this.navAction("Search")}${this.navAction("Settings")}</div>
      </nav>
      ${this.page === "Classroom" ? this.tabs(["Assignments", "Announcements"], this.classroomView, (view) => (this.classroomView = view)) : ""}
      ${this.page === "Plan" ? this.tabs(["Week", "List", "Suggested"], this.planView, (view) => (this.planView = view)) : ""}
      <main class=${this.page === "Chat" ? "live-workspace study-workspace" : "live-workspace"}>
        <header><div>
          <h1>${this.page === "Home" ? dateHeading(today()) : this.page === "Classroom" && this.classroomView === "Announcements" ? "Announcements" : this.page === "Chat" ? "Smart Chat" : this.page}</h1>
          ${this.page === "Home" && records ? todaySummary(records.assignments, today()) : ""}
          ${this.page === "Plan" ? weekLabel(today()) : ""}
          ${this.page === "Classroom" && this.classroomView === "Announcements" ? "Updates from your classes" : ""}
        </div>
        ${this.page === "Home" ? html`<al-button variant="outline" @click=${() => {
          this.planView = "Week";
          this.page = "Plan";
        }}>Open planner</al-button>` : ""}
        </header>
        <section ?hidden=${this.page !== "Settings"}>${this.settings()}</section>
        ${signedIn ? html`<section ?hidden=${this.page !== "Chat"}>
          <talon-live-chat .records=${records} .connection=${this.connection} .historyKey=${this.blackbaud.historyKey}
            .canUpdateProgress=${this.blackbaud.capabilities?.updateProgress === true} @assignment-progress=${this.updateProgress}
            @study-source=${(event: CustomEvent<string>) => {
              const assignment = records?.assignments.find(({ id }) => id === event.detail);
              if (assignment) this.goToAssignment(assignment);
            }}></talon-live-chat>
        </section>` : ""}
        ${signedIn && this.page !== "Settings" && this.page !== "Chat" ? html`
          ${this.syncStatus()}
          ${records ? this.content(records) : ""}
        ` : ""}
      </main>`;
  }
}

customElements.define("talon-app", TalonWeb);
