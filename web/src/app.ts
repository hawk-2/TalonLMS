import { LitElement, html } from "lit";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { AlButton } from "./vendor/alula/actions.js";
import "./style.css";
customElements.define("al-button", AlButton);
const today = "Today, 11:59 PM",
  google = "Google Classroom",
  bb = "Blackbaud";
const work = [
  ["Lab report: energy transfer", "Physics", google, today],
  ["Chapter 6 problem set", "Algebra II", bb, today],
  ["Primary source analysis", "World History", google, "Tue, Dec 15"],
  ["Read and annotate Act II", "English", bb, "Wed, Dec 16"],
  ["Semester project outline", "World History", google, "Fri, Dec 18"],
  ["Vectors practice", "Physics", google, "No due date"],
];
const routes = ["Overview", "Classroom", "Planner", "Intelligence"];
class Talon extends LitElement {
  static properties = {
    page: { state: true },
    planned: { state: true },
    query: { state: true },
    error: { state: true },
    busy: { state: true },
  };
  page = "Overview";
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
      aria-current=${this.page === name ? "page" : "false"}
      @click=${() => {
        this.page = name;
        this.query = "";
      }}
    >
      ${label}
    </button>`;
  }
  table(title: string, rows: string[][]) {
    return html`<section>
      <header>
        <h2>${title}</h2>
        ${this.page === "Overview" && rows.length > 1 ? this.link("Classroom", "All assignments") : ""}
      </header>
      <div class="row labels">
        <span>Assignment</span><span>Course / source</span><span>Due</span>
      </div>
      ${rows.map(
        ([name, course, source, date]) =>
          html`<div class="row">
            <div>
              ${name}${date === "No due date" ? html`<small class="urgent">Revision needed</small>` : ""}
            </div>
            <div>${course}<small>${source}</small></div>
            <span class=${date === today ? "urgent" : ""}>${date}</span>
          </div>`,
      )}
      ${rows.length ? "" : html`<p>No matching assignments.</p>`}
    </section>`;
  }
  schedule() {
    return html`<section>
      <h2>Today’s schedule</h2>
      <hr />
      <p>
        <time>4:00 PM</time>Physics lab report<small>Study block, 45 min</small>
      </p>
      ${this.planned ? html`<p><time>4:45 PM</time>Algebra II<small>Study block, 40 min</small></p>` : ""}
      <p>
        <time>11:59 PM</time>Physics and Algebra II<small
          >Assignment deadlines</small
        >
      </p>
      <hr />
      <h2>${this.planned ? "Plan saved" : "One more block to schedule"}</h2>
      <p>
        ${this.planned ? "Both study blocks are scheduled." : "Algebra II is due tonight. A suggested 40-minute session fits after Physics."}
      </p>
      ${this.planned || this.page === "Review plan" ? html`<al-button ?disabled=${this.busy} @click=${this.save}>${this.planned ? "Remove Algebra II block" : "Save plan"}</al-button>` : html`<al-button @click=${() => (this.page = "Review plan")}>Review suggested plan</al-button>`}
    </section>`;
  }
  content() {
    switch (this.page) {
      case "Overview":
        return html`<div class="grid">
          <div>
            ${this.table("Upcoming assignments", work.slice(0, 5))}${this.table("Returned work", work.slice(5))}
          </div>
          <div>
            ${this.schedule()}
            <section>
              <h2>Work summary</h2>
              <div class="stats">
                <div><b>5</b><small>Due this week</small></div>
                <div><b>12</b><small>Completed this month</small></div>
              </div>
              Google Classroom and Blackbaud are synced in this demo.
            </section>
          </div>
        </div>`;
      case "Announcements":
        return html`<section>No announcements today.</section>`;
      case "Settings":
        return html`<section>
          <h2>Appearance</h2>
          <p>
            <label
              ><input
                type="checkbox"
                .checked=${document.body.classList.contains("dark")}
                @change=${() => document.body.classList.toggle("dark")}
              />
              Dark mode</label
            >
          </p>
        </section>`;
      case "Search":
      case "Classroom":
        return html`<input
            type="search"
            placeholder="Search assignments or courses"
            aria-label="Search assignments or courses"
            .value=${this.query}
            @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)}
          />${this.table(
            "All assignments",
            work.filter((r) =>
              r.join(" ").toLowerCase().includes(this.query.toLowerCase()),
            ),
          )}`;
      case "Review plan":
        return html`<section>
            <h2>4:45 PM – 5:25 PM · Algebra II</h2>
            <p>Chapter 6 problem set</p>
          </section>
          ${this.schedule()}`;
      default:
        return this.schedule();
    }
  }
  render() {
    const home = this.page === "Overview";
    return html`<nav>
        <strong>talon.</strong>${routes.map((n) => this.link(n))}
        <aside></aside>
        ${this.link("Search", "Search")}${this.link("Settings", "⚙ Settings")}<span
          >Demo workspace</span
        >
      </nav>
      ${home || this.page === "Announcements" ? html`<nav class="tabs">${this.link("Overview", "Today")}${this.link("Announcements")}</nav>` : ""}
      <main>
        <header>
          <div>
            <h1>${home ? "Monday, December 14" : this.page}</h1>
            ${home ? "Two assignments due tonight" : ""}
          </div>
          ${home ? html`<al-button variant="outline" @click=${() => (this.page = "Planner")}>Open planner</al-button>` : ""}
        </header>
        ${this.error ? html`<p role="alert">${this.error}</p>` : ""}${this.content()}
      </main>`;
  }
}
customElements.define("talon-app", Talon);
