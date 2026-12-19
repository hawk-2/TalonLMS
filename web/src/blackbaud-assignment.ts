import { LitElement, html, type PropertyValues } from "lit";
import type { Assignment } from "../../mobile/src/data/types";
import { dueLabel } from "../../mobile/src/data/logic";
import type { FocusStore } from "./focus-store.ts";
import type { BlackbaudSignIn } from "./blackbaud-sign-in";

export const progressLabels = {
  "not-started": "Not started",
  "in-progress": "In progress",
  completed: "Completed",
};

export type Progress = keyof typeof progressLabels;
export type BlackbaudAssignment = Assignment & { progress?: Progress; hasStudentAssignment?: boolean };
export type AssignmentCapabilities = { readAssignment?: boolean; readProgress?: boolean; updateProgress?: boolean };
export type AssignmentDetail = {
  instructions?: string;
  resources?: string[];
  progress?: Progress;
  hasStudentAssignment?: boolean;
};

class BlackbaudAssignmentCard extends LitElement {
  static properties = {
    assignment: { attribute: false },
    capabilities: { attribute: false },
    connection: { attribute: false },
    store: { attribute: false },
    onStart: { attribute: false },
    estimatePlausible: { attribute: false },
    info: { state: true },
    busy: { state: true },
    saving: { state: true },
    error: { state: true },
    choice: { state: true },
  };

  assignment!: BlackbaudAssignment;
  capabilities?: AssignmentCapabilities;
  connection?: BlackbaudSignIn;
  store: FocusStore | null = null;
  onStart: () => void = () => {};
  estimatePlausible = false;
  private info?: AssignmentDetail;
  private busy = false;
  private saving = false;
  private error = "";
  private choice?: Progress;
  private read?: AbortController;

  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    this.read?.abort();
    super.disconnectedCallback();
  }

  protected updated(changes: PropertyValues<this>) {
    const before = changes.get("assignment");
    if ((changes.has("assignment") && before?.id !== this.assignment.id) || changes.has("capabilities")) {
      void this.load();
    }
  }

  private async load() {
    this.read?.abort();
    this.info = undefined;
    this.choice = undefined;
    this.error = "";
    this.busy = false;
    if (!this.capabilities?.readAssignment || !this.connection) return;
    const request = new AbortController();
    this.read = request;
    this.busy = true;
    try {
      const info = await this.connection.assignment(this.assignment.id, undefined, request.signal);
      if (!request.signal.aborted) this.info = info;
    } catch (error) {
      if (!request.signal.aborted) this.error = error instanceof Error ? error.message : "Assignment details are unavailable.";
    } finally {
      if (!request.signal.aborted) this.busy = false;
    }
  }

  private async save(event: SubmitEvent) {
    event.preventDefault();
    if (!this.connection || !this.choice || this.saving) return;
    const id = this.assignment.id;
    this.saving = true;
    this.error = "";
    try {
      const result = await this.connection.assignment(id, this.choice);
      if (!result.progress) return;
      this.dispatchEvent(new CustomEvent("assignment-progress", {
        detail: { id, progress: result.progress }, bubbles: true,
      }));
      if (this.assignment.id === id) {
        this.info = { ...this.info, progress: result.progress };
        this.choice = undefined;
      }
    } catch (error) {
      if (this.assignment.id === id) {
        this.error = error instanceof Error ? error.message : "Could not save your progress.";
      }
    } finally {
      this.saving = false;
    }
  }

  render() {
    const assignment = this.assignment;
    const instructions = this.info?.instructions || assignment.instructions;
    const resources = this.info?.resources?.length ? this.info.resources : (assignment.resources ?? []);
    const progress = this.info?.progress ?? assignment.progress;
    const canWrite = this.capabilities?.updateProgress && (this.info?.hasStudentAssignment || assignment.hasStudentAssignment);
    const date = new Intl.DateTimeFormat("sv-SE").format(new Date());
    const url = assignment.url;
    return html`<al-card class="detail">
      <h2>${assignment.title}</h2>
      <p>${assignment.course} / ${assignment.source}</p>
      <p>${dueLabel(assignment.due, date)}</p>
      ${this.store && assignment.status === "open" ? html`
        ${this.store.estimate(assignment).rated ? html`<p>About ${this.store.estimate(assignment).minutes} min</p>${this.store.estimate(assignment).reason ? html`<small>${this.store.estimate(assignment).reason}</small>` : ""}` : this.estimatePlausible ? html`<p>Estimating…</p>` : ""}
        <al-button variant="outline" ?disabled=${!!this.store.current} @click=${this.onStart}>Start focus</al-button>
        ${this.store.current ? html`<p>Finish the session that's running first.</p>` : ""}` : ""}
      <al-divider></al-divider>
      <h3>Instructions</h3>
      ${instructions ? html`<p class="assignment-instructions">${instructions}</p>` : ""}
      ${resources.length ? html`<ul>${resources.map((resource) => html`<li>${resource}</li>`)}</ul>` : ""}
      ${this.busy ? html`<al-progress label="Loading full assignment details…"></al-progress>`
        : !instructions && !resources.length ? html`<p>${this.info
          ? "Blackbaud returned no instructions for this assignment."
          : this.capabilities
            ? "Instructions are unavailable in Talon. Open the assignment in Blackbaud."
            : "This gateway has not enabled assignment details yet. Open the assignment in Blackbaud."}</p>` : ""}
      ${this.error ? html`<al-alert tone="error" role="alert">${this.error}</al-alert>` : ""}
      ${canWrite ? html`<form class="assignment-progress" @submit=${this.save}>
        <al-select label="Assignment progress" .value=${this.choice ?? progress ?? ""} ?disabled=${this.saving || this.busy}
          @change=${(event: Event) => (this.choice = (event.target as HTMLSelectElement).value as Progress)}>
          <option disabled value="">Choose progress</option>
          ${Object.entries(progressLabels).map(([value, label]) => html`<option value=${value}>${label}</option>`)}
        </al-select>
        <al-button type="submit" ?disabled=${!this.choice || this.choice === progress || this.saving || this.busy}>
          ${this.saving ? "Saving…" : "Save progress"}
        </al-button>
      </form>` : progress ? html`<p>Assignment progress: ${progressLabels[progress]}</p>` : ""}
      ${assignment.status === "returned" ? html`<p>Submission returned.</p>` : ""}
      ${url && /^https:\/\//i.test(url) ? html`
        <al-button variant="outline" @click=${() => window.open(url, "_blank", "noopener,noreferrer")}>Open in Blackbaud</al-button>` : ""}
    </al-card>`;
  }
}

customElements.define("talon-blackbaud-assignment", BlackbaudAssignmentCard);
