import { readDraft } from "./submission";
import "./chat";
import { review } from "./intelligence";
import { connections } from "./connections";
import {
  calendar,
  clock,
  conflict,
  editor,
  loadBlocks,
  schedule,
  storeBlocks,
  suggestion,
  type Block,
} from "./planner";
import { LitElement, html, svg } from "lit";
import { invoke, isTauri } from "@tauri-apps/api/core";
import "./alula";
import "./style.css";
document.documentElement.dataset.alTheme =
  localStorage.getItem("talon.theme") ?? "light";
const today = "Today, 11:59 PM",
  google = "Google Classroom",
  bb = "Blackbaud";
const work = [
  ["Lab report: energy transfer", "Physics", "Talon native LMS", today],
  ["Chapter 6 problem set", "Algebra II", bb, today],
  ["Primary source analysis", "World History", google, "Tue, Dec 15"],
  ["Read and annotate Act II", "English", bb, "Wed, Dec 16"],
  ["Semester project outline", "World History", google, "Fri, Dec 18"],
  ["Vectors practice", "Physics", google, "No due date"],
];
const routes = ["Overview", "Classroom", "Planner", "Intelligence"];
class Talon extends LitElement {
  intelligence = "Analysis";
  include = [true, true];
  until = 1095;
  static properties = {
    intelligence: { state: true },
    include: { state: true },
    until: { state: true },
    extra: { state: true },
    draft: { state: true },
    list: { state: true },
    page: { state: true },
    course: { state: true },
    status: { state: true },
    selected: { state: true },
    courses: { state: true },
    planned: { state: true },
    query: { state: true },
    error: { state: true },
    busy: { state: true },
  };
  extra = loadBlocks();
  draft = { ...suggestion };
  list = false;
  get submitted() {
    return readDraft().state === "submitted";
  }
  get blocks() {
    return schedule(this.extra, this.planned);
  }
  editBlocks(next: Block[]) {
    try {
      storeBlocks(next);
      this.extra = next;
      this.error = "";
      this.page = "Planner";
    } catch {
      this.error = "Could not save study blocks.";
    }
  }
  page = "Overview";
  course = "All classes";
  status = "All";
  selected = work[0];
  courses = false;
  planned = false;
  query = "";
  error = "";
  busy = true;
  createRenderRoot() {
    return this;
  }
  async firstUpdated() {
    try {
      this.planned = isTauri()
        ? await invoke<boolean>("planned")
        : localStorage.getItem("plan") === "true";
    } catch {
      this.error = "Could not load your plan.";
    } finally {
      this.busy = false;
    }
  }
  async save() {
    if (this.busy) return;
    if (!this.planned && conflict(suggestion, this.blocks)) {
      this.error = conflict(suggestion, this.blocks);
      return;
    }
    this.busy = true;
    const planned = !this.planned;
    try {
      if (isTauri()) await invoke("save", { planned });
      else localStorage.setItem("plan", String(planned));
      this.planned = planned;
      this.error = "";
      this.page = "Planner";
    } catch {
      this.error = "Could not save this change. Try again.";
    } finally {
      this.busy = false;
    }
  }
  link(name: string, label = name) {
    return html`<button
      aria-current=${this.page === name || (name === "Classroom" && this.page === "Assignment") ? "page" : "false"}
      @click=${() => {
        this.page = name;
        this.query = "";
      }}
    >
      ${
        name === "Search" || name === "Settings"
          ? html`<svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              ${name === "Search" ? svg`<circle cx="10" cy="10" r="8"/><path d="M16 16l6 6"/>` : svg`<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.7 3 2 .95 3-.9 2 3.5-2.3 2.1v2.7l2.3 2.1-2 3.5-3-.9-2 .95-.7 3h-4l-.7-3-2-.95-3 .9-2-3.5 2.3-2.1v-2.7L2.3 8.55l2-3.5 3 .9 2-.95Z"/>`}
            </svg>`
          : ""
      }
      ${label}
    </button>`;
  }
  table(title: string, rows: string[][]) {
    return html`<al-card>
      <header>
        <h2>${title}</h2>
        ${this.page === "Overview" && rows.length > 1 ? this.link("Classroom", "All assignments") : ""}
      </header>
      ${this.page === "Classroom" ? this.choices(["Upcoming", "Submitted", "Returned", "All"], this.status, (s) => (this.status = s)) : ""}
      <div class="row labels">
        <span>Assignment</span><span>Course / source</span><span>Due</span>
      </div>
      ${rows.map(
        ([name, course, source, date]) =>
          html`<button
            class="row"
            aria-pressed=${this.page === "Classroom" && name === (rows.includes(this.selected) ? this.selected : rows[0])[0]}
            @click=${() => {
              this.selected = work.find((r) => r[0] === name)!;
              this.course =
                "All classes" === this.course || this.page !== "Classroom"
                  ? "All classes"
                  : course;
              if (this.page !== "Classroom") this.status = "All";
              this.page = "Classroom";
              this.courses = false;
            }}
          >
            <div>
              ${name}${date === "No due date" ? html`<small class="urgent">Revision needed</small>` : ""}
            </div>
            <div>${course}<small>${source}</small></div>
            <span class=${date === today ? "urgent" : ""}>${date}</span>
          </button>`,
      )}
      ${rows.length ? "" : html`<p>No matching assignments.</p>`}
    </al-card>`;
  }
  schedule() {
    return html`<al-card>
      <h2>Today’s schedule</h2>
      <al-divider></al-divider>
      ${this.blocks.filter((b) => b.day === 0).map((b) => html`<p><time>${clock(b.start)}</time>${b.title}<small>Study block, ${b.end - b.start} min</small></p>`)}
      <p>
        <time>11:59 PM</time
        >${this.submitted ? "Algebra II" : "Physics and Algebra II"}<small
          >Assignment deadlines</small
        >
      </p>
      <al-divider></al-divider>
      ${
        !this.planned && this.extra.some((b) => b.title === suggestion.title)
          ? html`<h2>Algebra II scheduled</h2>`
          : html`<h2>
                ${this.planned ? "Plan saved" : "One more block to schedule"}
              </h2>
              <p>
                ${this.planned ? "Both study blocks are scheduled." : "Algebra II is due tonight. A suggested 40-minute session fits after Physics."}
              </p>
              ${this.planned || this.page === "Review plan" ? html`<al-button ?disabled=${this.busy} @click=${this.save}>${this.planned ? "Remove Algebra II block" : "Save plan"}</al-button>` : html`<al-button @click=${() => (this.page = "Review plan")}>Review suggested plan</al-button>`} `
      }
    </al-card>`;
  }
  choices(options: string[], current: string, choose: (name: string) => void) {
    return html`<div class="choices">
      ${options.map((name) => html`<button aria-pressed=${current === name} @click=${() => choose(name)}>${name}</button>`)}
    </div>`;
  }
  classroom() {
    const classes = [...new Set(work.map((r) => r[1]))];
    if (this.courses)
      return html`<al-card>
        <h2>Courses</h2>
        ${classes.map(
          (c) =>
            html`<p>
              <button
                @click=${() => {
                  this.course = c;
                  this.courses = false;
                  this.status = "All";
                }}
              >
                ${c} · ${work.filter((r) => r[1] === c).length} assignments
              </button>
            </p>`,
        )}
      </al-card>`;
    const submitted = this.submitted;
    const rows = work.filter(
      (r) =>
        (this.course === "All classes" || this.course === r[1]) &&
        (this.status === "All" ||
          this.status ===
            (submitted && r === work[0]
              ? "Submitted"
              : r[3] === "No due date"
                ? "Returned"
                : "Upcoming")),
    );
    const row = rows.includes(this.selected) ? this.selected : rows[0];
    const instructions = [
      "Summarize your experiment, include a results table and graph, and explain how the data supports your conclusion.",
      "Complete the Chapter 6 exercises and show your work.",
      "Identify the author, context and purpose of the primary source.",
      "Annotate key passages and bring two questions to class.",
      "Outline your argument and supporting evidence.",
      "Revise your vector diagrams and label each axis.",
    ];
    return html`${this.choices(["All classes", ...classes], this.course, (c) => (this.course = c))}
      <div class="grid">
        <div>${this.table("Assignments", rows)}</div>
        <div>
          ${
            row
              ? html`<al-card class="detail">
                  <h2>${row[0]}</h2>
                  <p>${row[1]} / ${row[2]}</p>
                  <p class=${row[3] === today ? "urgent" : ""}>${row[3]}</p>
                  <al-divider></al-divider>
                  <h3>Instructions</h3>
                  <p>${instructions[work.indexOf(row)]}</p>
                  <p>
                    Submission:
                    ${row === work[0] ? readDraft().state : row[3] === "No due date" ? "revision needed" : "not submitted"}
                  </p>
                  ${row === work[0] ? html`<al-button @click=${() => (this.page = "Assignment")}>Open submission</al-button>` : ""}
                  ${this.link("Planner", "View planner")}
                </al-card>`
              : ""
          }
          <al-card>
            <h2>Announcements</h2>
            <p>
              Physics: remember to include units in your graph. Review the
              rubric before submitting.
            </p>
            <al-accordion>
              <span slot="summary">Energy transfer lab rubric</span>
              <p>
                Include a labeled graph, a table with units and a conclusion
                supported by data.
              </p>
            </al-accordion>
          </al-card>
        </div>
      </div>`;
  }
  content() {
    switch (this.page) {
      case "Assignment":
        return html`<talon-submission
          @planner=${() => (this.page = "Planner")}
        ></talon-submission>`;
      case "Intelligence":
        if (this.intelligence === "Smart Chat")
          return html`<talon-chat></talon-chat>`;
        if (this.intelligence === "Plan")
          return review(
            this.blocks,
            this.until,
            this.include,
            (i) =>
              (this.include = this.include.map((x, j) => (j === i ? !x : x))),
            (add) => this.editBlocks([...this.extra, ...add]),
            () => (this.intelligence = "Analysis"),
          );
        return html`<talon-analysis
          .submitted=${this.submitted}
          .end=${this.until}
          @availability=${(e: CustomEvent) => (this.until = e.detail)}
          @navigate=${(e: CustomEvent) => {
            if (e.detail === "Classroom") {
              this.selected = work[0];
              this.status = "All";
              this.course = "All classes";
              this.courses = false;
              this.page = "Classroom";
            } else this.intelligence = e.detail;
          }}
        ></talon-analysis>`;
      case "Overview":
        return html`<div class="grid">
          <div>
            ${this.table("Upcoming assignments", work.slice(this.submitted ? 1 : 0, 5))}${this.submitted ? this.table("Submitted assignments", [work[0]]) : ""}${this.table("Returned work", work.slice(5))}
          </div>
          <div>
            ${this.schedule()}
            <al-card>
              <h2>Work summary</h2>
              <div class="stats">
                <div>
                  <b>${this.submitted ? 4 : 5}</b><small>Due this week</small>
                </div>
                <div>
                  <b>${this.submitted ? 13 : 12}</b
                  ><small>Completed this month</small>
                </div>
              </div>
              Google Classroom and Blackbaud are synced in this demo.
            </al-card>
          </div>
        </div>`;
      case "Announcements":
        return html`<al-card
          >Physics: remember to include units in your graph. Review the rubric
          before submitting.</al-card
        >`;
      case "Settings":
        return html`${connections()}<al-card>
            <h2>Appearance</h2>
            <p>
              <al-switch
                label="Dark mode"
                .checked=${document.documentElement.dataset.alTheme === "dark"}
                @change=${(e: Event) => {
                  const theme = (e.target as HTMLInputElement).checked
                    ? "dark"
                    : "light";
                  document.documentElement.dataset.alTheme = theme;
                  localStorage.setItem("talon.theme", theme);
                }}
              ></al-switch>
            </p>
          </al-card>`;
      case "Classroom":
        return this.classroom();
      case "Search":
        return html`<al-text-field
            type="search"
            placeholder="Search assignments or courses"
            label="Search assignments or courses"
            .value=${this.query}
            @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)}
          ></al-text-field
          >${this.table(
            "All assignments",
            work.filter((r) =>
              r.join(" ").toLowerCase().includes(this.query.toLowerCase()),
            ),
          )}`;
      case "New study block": {
        const message = conflict(this.draft, this.blocks);
        return editor(
          work.slice(0, 5).map((r) => r[0]),
          this.draft,
          message,
          (b) => (this.draft = b),
          () => {
            if (!message) this.editBlocks([...this.extra, this.draft]);
          },
          () => (this.page = "Planner"),
        );
      }
      case "Planner":
        return html`${calendar(this.blocks, this.extra, this.list, (b) => this.editBlocks(this.extra.filter((x) => x !== b)))}${this.schedule()}`;
      case "Review plan":
        return html`<al-card>
            <h2>5:00 PM – 5:40 PM · Algebra II</h2>
            <p>Chapter 6 problem set</p>
          </al-card>
          ${this.schedule()}`;
      default:
        return this.schedule();
    }
  }
  render() {
    const ai = this.page === "Intelligence";
    const analysis = this.intelligence === "Analysis";
    const home = this.page === "Overview";
    return html`<nav>
        <strong>talon.</strong>${routes.map((n) => this.link(n))}
        <aside></aside>
        ${this.link("Search", "Search")}${this.link("Settings", "Settings")}<span
          >Demo workspace</span
        >
      </nav>
      ${home || this.page === "Announcements" ? html`<nav class="tabs">${this.link("Overview", "Today")}${this.link("Announcements")}</nav>` : ""}
      ${
        ["Classroom", "Assignment"].includes(this.page)
          ? html`<nav class="tabs">
              ${this.choices(
                ["Assignments", "Courses"],
                this.courses ? "Courses" : "Assignments",
                (v) => {
                  this.page = "Classroom";
                  this.courses = v === "Courses";
                },
              )}
            </nav>`
          : ""
      }
      ${this.page === "Planner" ? html`<nav class="tabs">${this.choices(["Week", "List"], this.list ? "List" : "Week", (mode) => (this.list = mode === "List"))}</nav>` : ""}
      ${ai ? html`<nav class="tabs">${this.choices(["Analysis", "Plan", "Smart Chat"], this.intelligence, (v) => (this.intelligence = v))}</nav>` : ""}
      <main>
        <header>
          <div>
            <h1>
              ${this.page === "Assignment" ? work[0][0] : home ? "Monday, December 14" : ai && !analysis ? (this.intelligence === "Plan" ? "Review proposed schedule" : "Smart Chat") : this.page}
            </h1>
            ${this.page === "Assignment" ? "Classroom　/　Physics　/　Talon native LMS" : home ? (this.submitted ? "One assignment due tonight" : "Two assignments due tonight") : ai ? (analysis ? "Understand your workload before committing to a plan." : this.intelligence === "Plan" ? "Review timing, constraints and changes before saving." : "Intelligence / Study assistance") : this.page === "Classroom" ? "Six assignments across four classes" : this.page === "Planner" ? "December 14–20, 2026" : ""}
          </div>
          ${
            this.page === "Planner"
              ? html`<al-button
                  @click=${() => {
                    this.draft = { ...suggestion };
                    this.page = "New study block";
                  }}
                  >New study block</al-button
                >`
              : ""
          }
          ${ai ? (analysis ? html`<div><al-button @click=${() => (this.intelligence = "Plan")}>Review suggested plan</al-button> <al-button variant="outline" @click=${() => (this.intelligence = "Smart Chat")}>Smart Chat</al-button></div>` : html`<al-button variant="outline" @click=${() => (this.intelligence = "Analysis")}>Back to Intelligence</al-button>`) : ""}
          ${this.page === "Classroom" ? this.link("Settings", "Manage sources") : ""}
          ${home ? html`<al-button variant="outline" @click=${() => (this.page = "Planner")}>Open planner</al-button>` : ""}
        </header>
        ${this.error ? html`<al-alert role="alert">${this.error}</al-alert>` : ""}${this.content()}
      </main>`;
  }
}
customElements.define("talon-app", Talon);
