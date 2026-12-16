import { LitElement, html, svg, type PropertyValues } from "lit";
import type { Records } from "../../mobile/lmspec/direct.mjs";
import {
  addPin, allClasses, announcementPin, assignmentPin, contextLabel, filePin, MAX_FILE_CHARS,
  notePin, removePin, selectedCourses, toggleCourse, type ChatContext, type Pin,
} from "../../mobile/src/data/chat-context";
import { chatFocus, citedFrom, workspaceFor } from "../../mobile/src/data/chat-workspace";
import { chatTitle, loadChatHistory, type Conversation, type Turn } from "./chat-history";
import { chatReply } from "./chat-widgets";
import { progressLabels, type Progress } from "./blackbaud-assignment";
import type { BlackbaudSignIn } from "./blackbaud-sign-in";

type Proposal = { id: string; title: string; course: string; next: Progress; current?: Progress };
type Panel = "" | "classes" | "add" | "assignment" | "announcement" | "note";
const deviceId = globalThis.crypto?.randomUUID?.() ?? String(Date.now());
const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());
const icon = (content: ReturnType<typeof svg>) => html`<svg width="20" height="20" viewBox="0 0 24 24"
  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
  aria-hidden="true">${content}</svg>`;

class LiveChat extends LitElement {
  static properties = {
    records: { attribute: false },
    connection: { attribute: false },
    canUpdateProgress: { attribute: false },
    proposal: { state: true },
    savingProgress: { state: true },
    historyKey: { attribute: false },
    history: { state: true },
    historyOpen: { state: true },
    storageNotice: { state: true },
    turns: { state: true },
    pending: { state: true },
    notice: { state: true },
    panel: { state: true },
    context: { state: true },
    draft: { state: true },
    note: { state: true },
  };

  records?: Records;
  connection?: BlackbaudSignIn;
  canUpdateProgress = false;
  private proposal?: Proposal;
  private savingProgress = false;
  private progressRequest?: AbortController;
  historyKey?: string;
  private history: Conversation[] = [];
  private activeChat?: string;
  private historyOpen = false;
  private storageNotice = "";
  private turns: Turn[] = [];
  private pending = false;
  private notice = "";
  private panel: Panel = "";
  private context: ChatContext = { all: false, courses: [], pins: [] };
  private draft = "";
  private note = "";
  private request?: AbortController;

  createRenderRoot() {
    return this;
  }

  disconnectedCallback() {
    this.request?.abort();
    this.progressRequest?.abort();
    super.disconnectedCallback();
  }

  protected willUpdate(changes: PropertyValues) {
    if (!changes.has("historyKey")) return;
    this.request?.abort();
    this.request = undefined;
    this.pending = false;
    this.readHistory();
    this.openChat(this.history[0]);
  }

  private readHistory() {
    if (!this.historyKey) {
      this.history = [];
      return;
    }
    try {
      this.history = loadChatHistory(this.historyKey);
      this.storageNotice = "";
    } catch {
      this.history = [];
      this.storageNotice = "Saved chats could not be loaded in this browser.";
    }
  }

  private openChat(chat?: Conversation) {
    this.progressRequest?.abort();
    this.progressRequest = undefined;
    this.savingProgress = false;
    this.proposal = undefined;
    this.activeChat = chat?.id;
    this.turns = chat?.turns ?? [];
    this.context = { all: false, courses: [], ...chat?.context, pins: [] };
    this.draft = "";
    this.note = "";
    this.panel = "";
    this.notice = "";
    this.historyOpen = false;
  }

  private saveChat() {
    if (!this.historyKey || !this.turns.length) return;
    const { all, courses } = this.context;
    const chat = { id: this.activeChat ??= crypto.randomUUID(), updatedAt: Date.now(), turns: this.turns, context: { all, courses } };
    try {
      let saved: Conversation[] = [];
      try {
        saved = loadChatHistory(this.historyKey);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      const previous = new Map([...saved, ...this.history].map((entry) => [entry.id, entry]));
      for (const entry of saved) {
        if (entry.updatedAt > (previous.get(entry.id)?.updatedAt ?? 0)) previous.set(entry.id, entry);
      }
      previous.set(chat.id, chat);
      this.history = [...previous.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      localStorage.setItem(this.historyKey, JSON.stringify(this.history));
      this.storageNotice = "";
    } catch {
      this.history = [chat, ...this.history.filter(({ id }) => id !== chat.id)];
      this.storageNotice = "This chat could not be saved to browser storage.";
    }
  }

  protected updated(changes: PropertyValues) {
    if (!changes.has("turns") && !changes.has("proposal")) return;
    const transcript = this.querySelector(".study-transcript");
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }

  private get courses() {
    return [...new Set([
      ...(this.records?.assignments ?? []),
      ...(this.records?.announcements ?? []),
    ].map(({ course }) => course))].sort();
  }

  private add(pin: Pin) {
    this.context = addPin(this.context, pin);
    this.panel = "";
  }

  private async attach(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      if (!/\.(?:txt|md|csv)$/i.test(file.name) && !file.type.startsWith("text/")) throw new Error();
      const text = await file.slice(0, MAX_FILE_CHARS * 4 + 1).text();
      const { pin, clipped } = filePin(file.name, text, crypto.randomUUID());
      this.add(pin);
      this.notice = clipped ? "Only the first 4,000 characters of that file are used." : "";
    } catch {
      this.notice = "Talon could not read that file. Choose a text file.";
    }
  }

  private submit(event: SubmitEvent) {
    event.preventDefault();
    const question = this.draft.trim();
    if (this.pending || this.savingProgress || !question || !this.connection) return;
    const turn = { question };
    this.draft = "";
    this.turns = [...this.turns, turn];
    void this.send(turn);
  }

  private async send(turn: Turn) {
    if (this.pending || this.savingProgress || !this.connection) return;
    this.proposal = undefined;
    const { assignments = [], announcements = [], materials = [] } = this.records ?? {};
    const focus = chatFocus(this.context, this.courses, assignments, turn.question);
    const { workspace, refs } = workspaceFor(this.context, this.courses, assignments, announcements, today(), focus, materials);
    const index = this.turns.indexOf(turn);
    const prior = this.turns.slice(0, index).filter((item) => item.answer).slice(-5);
    const messages = prior.flatMap(({ question, answer }) => [
      { role: "user" as const, content: question },
      { role: "assistant" as const, content: answer! },
    ]);
    messages.push({ role: "user", content: turn.question });
    const request = new AbortController();
    this.request = request;
    this.pending = true;
    this.notice = "";
    this.turns = this.turns.map((item) => item === turn ? { question: turn.question } : item);
    this.saveChat();
    // Keep the original turn position so retrying an earlier question updates only that reply.
    try {
      const result = await this.connection.ask(deviceId, messages, workspace, request.signal);
      if (request.signal.aborted) return;
      const actions = (result.blocks ?? []).filter((block): block is Record<string, unknown> =>
        block !== null && typeof block === "object" && "type" in block && block.type === "progress-change");
      if (actions.length === 1 && this.canUpdateProgress) {
        const { id, progress } = actions[0];
        const item = typeof id === "string" && workspace.items.some((item) => item.id === id && item.kind === "assignment")
          ? this.records?.assignments.find((assignment) => assignment.id === refs[id]?.ref && assignment.id.startsWith("corvus:"))
          : undefined;
        if (item && typeof progress === "string" && Object.hasOwn(progressLabels, progress)) {
          this.proposal = { id: item.id, title: item.title, course: item.course, next: progress as Progress };
        }
      }
      this.turns = this.turns.map((item, i) => i === index
        ? { question: turn.question, answer: actions.length && !this.proposal
            ? "No progress change is available for review. Choose a supported Blackbaud assignment in your chat context."
            : result.reply,
          blocks: result.blocks?.filter((block) => !actions.some((action) => action === block)), sources: citedFrom(result.sources, refs) } : item);
    } catch (error) {
      if (!request.signal.aborted) {
        this.turns = this.turns.map((item, i) => i === index
          ? { question: turn.question, error: error instanceof Error ? error.message : "Chat is unavailable." } : item);
      }
    } finally {
      if (this.request === request) {
        this.pending = false;
        if (!request.signal.aborted) this.saveChat();
      }
    }
  }

  private async reviewProgress() {
    const proposal = this.proposal;
    if (!proposal || !this.connection || !this.canUpdateProgress || this.savingProgress) return;
    const request = new AbortController();
    this.progressRequest = request;
    this.savingProgress = true;
    this.notice = "";
    try {
      const current = await this.connection.assignment(proposal.id, undefined, request.signal);
      if (request.signal.aborted) return;
      if (!current.hasStudentAssignment || !current.progress) throw new Error("Blackbaud did not report the current progress.");
      if (current.progress === proposal.next) {
        this.proposal = undefined;
        this.notice = "The assignment already has that progress.";
      } else {
        this.proposal = { ...proposal, current: current.progress };
      }
    } catch (error) {
      if (!request.signal.aborted) this.notice = error instanceof Error ? error.message : "Could not review assignment progress.";
    } finally {
      if (this.progressRequest === request) this.savingProgress = false;
    }
  }

  private async confirmProgress() {
    const proposal = this.proposal;
    if (!proposal?.current || !this.connection || !this.canUpdateProgress || this.savingProgress) return;
    const request = new AbortController();
    this.progressRequest = request;
    this.savingProgress = true;
    this.proposal = undefined;
    try {
      const result = await this.connection.assignment(proposal.id, proposal.next, request.signal, proposal.current);
      if (request.signal.aborted) return;
      if (result.progress !== proposal.next) throw new Error("Blackbaud did not confirm the requested status.");
      this.dispatchEvent(new CustomEvent("assignment-progress", { detail: { id: proposal.id, progress: result.progress } }));
      this.notice = `${proposal.title} updated to ${progressLabels[proposal.next]}.`;
    } catch (error) {
      if (!request.signal.aborted) this.notice = error instanceof Error ? error.message : "Could not confirm the update. Check Classroom.";
    } finally {
      if (this.progressRequest === request) this.savingProgress = false;
    }
  }

  private contextPanel() {
    const panel = this.panel;
    if (!panel || panel === "classes") return "";
    if (panel === "add") {
      return html`<al-card class="study-context-panel">
        <h2>Add to this chat</h2>
        <div class="study-pin-options">
          <al-button variant="outline" @click=${() => (this.panel = "assignment")}>An assignment</al-button>
          <al-button variant="outline" @click=${() => (this.panel = "announcement")}>An announcement</al-button>
          <al-button variant="outline" @click=${() => (this.panel = "note")}>A note of your own</al-button>
        </div>
      </al-card>`;
    }
    const pins = panel === "assignment"
      ? (this.records?.assignments ?? []).slice(0, 30).map((item) => assignmentPin(item, today()))
      : (this.records?.announcements ?? []).slice(0, 30).map(announcementPin);
    return html`<al-card class="study-context-panel">
      <al-button variant="outline" @click=${() => (this.panel = "add")}>Back</al-button>
      ${panel === "note" ? html`
        <al-textarea label="Your note" rows="3" .value=${this.note}
          @input=${(event: Event) => (this.note = (event.target as HTMLTextAreaElement).value.slice(0, MAX_FILE_CHARS))}></al-textarea>
        <al-button ?disabled=${!this.note.trim()} @click=${() => {
          this.add(notePin(this.note, crypto.randomUUID()));
          this.note = "";
        }}>Add note</al-button>
      ` : html`<div class="study-pin-list">
          ${pins.length ? pins.map((pin) => html`<al-button variant="outline"
            @click=${() => this.add(pin)}>${panel === "assignment" ? pin.title : pin.body.slice(0, 100)} · ${pin.course}</al-button>`) : html`<p>No ${panel}s available.</p>`}
        </div>`}
    </al-card>`;
  }

  private selectClasses(context: ChatContext) {
    this.context = context;
    this.saveChat();
  }

  private classContext() {
    const chosen = selectedCourses(this.context, this.courses);
    return html`<aside class="study-class-context" ?data-expanded=${this.panel === "classes"}>
      <al-card class="study-context-panel">
        <h2>Class context</h2>
        <div class="study-class-options">
          <al-checkbox label="All classes" .checked=${this.context.all}
            @change=${() => this.selectClasses(this.context.all ? { ...this.context, all: false, courses: [] } : allClasses(this.context))}></al-checkbox>
          ${this.courses.map((course) => html`
            <al-checkbox .label=${course} .checked=${chosen.includes(course)}
              @change=${() => this.selectClasses(toggleCourse(this.context, course, this.courses))}></al-checkbox>`)}
          ${this.courses.length ? "" : html`<p>No classes available.</p>`}
        </div>
        <al-button variant="outline" class="study-context-done" @click=${() => (this.panel = "")}>Done</al-button>
      </al-card>
    </aside>`;
  }

  render() {
    const context = this.courses.length ? contextLabel(this.context, this.courses) : "No classes";
    return html`<div class="study-page">
      <div class="study-scope">
        <span>${context === "No classes" ? "General study help" : `Context: ${context}`}</span>
        <div class="study-history-actions">
          <al-badge>Read-only</al-badge>
          <al-button density="compact" variant="outline" ?disabled=${this.pending || this.savingProgress}
            @click=${() => (this.historyOpen = true)}>Past chats</al-button>
          <al-button density="compact" variant="outline" ?disabled=${this.pending || this.savingProgress}
            @click=${() => this.openChat()}>New chat</al-button>
        </div>
      </div>
      <al-dialog .open=${this.historyOpen} @close=${() => (this.historyOpen = false)}>
        <span slot="title">Past chats</span>
        <div class="study-history-list">
          ${this.history.length ? this.history.map((chat) => html`<al-button variant="outline"
            @click=${() => this.openChat(chat)}>${chatTitle(chat)}
            <small>${new Date(chat.updatedAt).toLocaleDateString()}</small>
          </al-button>`) : html`<p>No saved chats yet.</p>`}
        </div>
      </al-dialog>
      <div class="study-transcript" role="log" aria-label="Conversation">
        ${this.turns.length ? this.turns.map((turn) => html`
          <article class="study-turn">
            <strong>You</strong><p class="study-question">${turn.question}</p>
            <strong>Smart Chat</strong>
            ${turn.answer ? html`<div class="study-answer">${chatReply(turn.answer, turn.blocks, turn.sources, (ref) =>
                this.dispatchEvent(new CustomEvent("study-source", { detail: ref })))}</div>
              ${turn.sources?.length ? html`<ul class="study-sources" aria-label="Sources">
                ${turn.sources.map((source) => html`<li>
                  ${source.ref ? html`<al-button density="compact" variant="outline" @click=${() =>
                    this.dispatchEvent(new CustomEvent("study-source", { detail: source.ref }))}>${source.title}</al-button>`
                    : html`<span>${source.title} · ${source.course}</span>`}
                </li>`)}
              </ul>` : ""}
              ` : turn.error ? html`<al-alert tone="error" role="alert">${turn.error}
                <al-button variant="outline" ?disabled=${this.pending} @click=${() => this.send(turn)}>Try again</al-button>
              </al-alert>` : html`<p role="status">Thinking…</p>`}
          </article>`) : html`<al-card><p>Ask about an assignment, or what to work on first. Choose which classes Smart Chat can read under the message box.</p></al-card>`}
        ${this.proposal && this.canUpdateProgress ? html`<al-card>
          <h3>Review progress change</h3>
          <p>${this.proposal.title} · ${this.proposal.course}</p>
          <p>${this.proposal.current ? `${progressLabels[this.proposal.current]} → ` : "Requested: "}${progressLabels[this.proposal.next]}</p>
          ${this.proposal.current ? html`<al-button ?disabled=${this.savingProgress}
            @click=${this.confirmProgress}>Confirm progress change</al-button>`
            : html`<al-button ?disabled=${this.savingProgress} @click=${this.reviewProgress}>Review current progress</al-button>`}
          <al-button variant="outline" ?disabled=${this.savingProgress} @click=${() => (this.proposal = undefined)}>Cancel</al-button>
        </al-card>` : ""}
      </div>
      ${this.classContext()}
      <form class="study-composer" @submit=${this.submit}>
        ${this.contextPanel()}
        ${this.context.pins.length ? html`<div class="study-pins">
          ${this.context.pins.map((pin) => html`<al-chip aria-label=${`Remove ${pin.title}`}
            @click=${() => (this.context = removePin(this.context, pin.id))}>${pin.title} ×</al-chip>`)}
        </div>` : ""}
        <div class="study-compose-row">
          <al-text-field name="question" label="Ask a study question" placeholder="Ask a study question…"
            .value=${this.draft} ?disabled=${this.pending}
            @input=${(event: Event) => (this.draft = (event.target as HTMLInputElement).value.slice(0, 500))}></al-text-field>
          <al-icon-button aria-label="Send" type="submit" ?disabled=${this.pending || this.savingProgress || !this.draft.trim()}>
            ${icon(svg`<path d="M12 19V5m-5 5 5-5 5 5"/>`)}
          </al-icon-button>
        </div>
        <div class="study-compose-row study-compose-tools">
          <al-button class="study-context-toggle" variant="outline" aria-expanded=${String(this.panel === "classes")}
            @click=${() => (this.panel = this.panel === "classes" ? "" : "classes")}>
            <span slot="leading">${icon(svg`<path d="m12 2 9 5-9 5-9-5 9-5zm9 10-9 5-9-5m18 5-9 5-9-5"/>`)}</span>
            <span>${context}</span>
            <span slot="trailing">${icon(svg`<path d="m6 14 6-6 6 6"/>`)}</span>
          </al-button>
          <div class="study-tool-buttons">
            <input type="file" accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" hidden @change=${this.attach} />
            <al-icon-button aria-label="Attach a text file" variant="outline"
              @click=${() => this.querySelector<HTMLInputElement>('input[type="file"]')?.click()}>
              ${icon(svg`<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5L11 17a2 2 0 0 1-3-3l8-8"/>`)}
            </al-icon-button>
            <al-icon-button aria-label="Add context" variant="outline" aria-expanded=${String(this.panel === "add")}
              @click=${() => (this.panel = this.panel === "add" ? "" : "add")}>
              ${icon(svg`<path d="M12 5v14M5 12h14"/>`)}
            </al-icon-button>
          </div>
        </div>
        ${this.storageNotice ? html`<small role="status">${this.storageNotice}</small>` : ""}
        ${this.notice ? html`<small role="status">${this.notice}</small>` : ""}
        <small>AI answers can be wrong. Check them against your class materials.</small>
      </form>
    </div>`;
  }
}

customElements.define("talon-live-chat", LiveChat);
