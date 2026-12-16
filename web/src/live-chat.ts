import { LitElement, html, type PropertyValues } from "lit";
import type { Records } from "../../mobile/lmspec/direct.mjs";
import { MAX_FILE_CHARS, type Pin } from "../../mobile/src/data/chat-context";
import { workspaceFor } from "../../mobile/src/data/chat-workspace";
import type { BlackbaudSignIn } from "./blackbaud-sign-in";

type Message = { role: "user" | "assistant"; content: string };
const deviceId = globalThis.crypto?.randomUUID?.() ?? String(Date.now());

class LiveChat extends LitElement {
  static properties = {
    records: { attribute: false },
    connection: { attribute: false },
    messages: { state: true },
    pending: { state: true },
    error: { state: true },
    addingNote: { state: true },
    note: { state: true },
  };

  records?: Records;
  connection?: BlackbaudSignIn;
  private messages: Message[] = [];
  private pending = false;
  private error = "";
  private addingNote = false;
  private note = "";
  private request?: AbortController;

  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    this.request?.abort();
    super.disconnectedCallback();
  }

  protected updated(changes: PropertyValues) {
    if (!changes.has("messages") && !changes.has("pending")) return;
    const transcript = this.querySelector(".study-transcript");
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }

  private async send(event: SubmitEvent) {
    event.preventDefault();
    if (this.pending || !this.connection) return;
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const question = String(data.get("question")).trim();
    if (!question) return;
    const selected = String(data.get("context") ?? "none");
    const { assignments = [], announcements = [] } = this.records ?? {};
    const courses = [...new Set([...assignments, ...announcements].map((item) => item.course))];
    const pins: Pin[] = this.note.trim()
      ? [{ id: "note", kind: "note", title: "Study note", course: "General", body: this.note.trim().slice(0, MAX_FILE_CHARS) }]
      : [];
    const context = { all: selected === "all", courses: selected.startsWith("course:") ? [selected.slice(7)] : [], pins };
    const { workspace } = workspaceFor(context, courses, assignments, announcements, new Intl.DateTimeFormat("sv-SE").format(new Date()));
    const messages: Message[] = [...this.messages.slice(-10), { role: "user", content: question }];
    this.request = new AbortController();
    this.pending = true;
    this.error = "";
    const field = form.querySelector<HTMLTextAreaElement>("al-textarea[name=question]");
    try {
      const result = await this.connection.ask(deviceId, messages, workspace, this.request.signal);
      this.messages = [...this.messages, { role: "user", content: question }, { role: "assistant", content: result.reply }];
      if (field) field.value = "";
    } catch (error) {
      if (!this.request.signal.aborted) this.error = error instanceof Error ? error.message : "Chat is unavailable.";
    } finally {
      this.pending = false;
    }
  }

  render() {
    const courses = [...new Set([
      ...(this.records?.assignments ?? []),
      ...(this.records?.announcements ?? []),
    ].map(({ course }) => course))].sort();
    return html`<al-card class="study-page">
      <div class="study-transcript" role="log" aria-label="Conversation">
        ${this.messages.length ? this.messages.map(({ role, content }) => html`
          <article class=${`study-turn ${role}`}>
            <strong>${role === "user" ? "You" : "Talon"}</strong><p>${content}</p>
          </article>`) : html`<p class="study-empty">Ask a question, work through a concept, or make a study plan.</p>`}
        ${this.pending ? html`<p role="status">Talon is working on your question…</p>` : ""}
      </div>
      ${this.error ? html`<al-alert tone="error" role="alert">${this.error}</al-alert>` : ""}
      <form class="study-composer" @submit=${this.send}>
        ${this.addingNote ? html`<al-textarea label="Study note" rows="2" .value=${this.note}
          @input=${(event: Event) => (this.note = (event.target as HTMLTextAreaElement).value.slice(0, MAX_FILE_CHARS))}></al-textarea>` : ""}
        <al-textarea name="question" label="Ask a study question" rows="2"
          placeholder="Ask a study question…" required ?disabled=${this.pending}></al-textarea>
        <div class="study-compose-actions">
          <al-select name="context" label="Class context" ?disabled=${this.pending}>
            <option value="none">No classes</option>
            <option value="all">All classes</option>
            ${courses.map((course) => html`<option value=${`course:${course}`}>${course}</option>`)}
          </al-select>
          <al-button variant="outline" ?disabled=${this.pending} @click=${() => {
            if (this.addingNote) this.note = "";
            this.addingNote = !this.addingNote;
          }}>${this.addingNote ? "Remove note" : "Add context"}</al-button>
          <al-button type="submit" ?disabled=${this.pending}>${this.pending ? "Sending…" : "Send"}</al-button>
        </div>
      </form>
    </al-card>`;
  }
}

customElements.define("talon-live-chat", LiveChat);
