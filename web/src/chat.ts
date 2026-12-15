import { LitElement, html } from "lit";
import { askTalon, type AdapterId } from "../../mobile/lmspec/assist";
import { SAMPLE_QUESTIONS, REPLIES } from "../../mobile/src/data/chat";

const samples = [
  "Energy transfer lab",
  "Quadratic functions",
  "History source analysis",
];
const examples = [
  [SAMPLE_QUESTIONS[0], REPLIES.study.map((b) => b.text).join("\n")],
  [
    "How do I find the vertex?",
    "Write the quadratic in vertex form a(x − h)² + k. The point (h, k) is the vertex.",
  ],
  [
    "How should I analyze a primary source?",
    "Identify the author, intended audience and historical context. Then quote one passage to support your interpretation.",
  ],
];
type Turn = { question: string; answer: string; source: string };
type Thread = { title: string; turns: Turn[] };

class SmartChat extends LitElement {
  static properties = {
    threads: { state: true },
    index: { state: true },
    pending: { state: true },
    context: { state: true },
    error: { state: true },
    live: { state: true },
    manage: { state: true },
  };
  threads: Thread[] = examples.map(([question, answer], i) => ({
    title: samples[i],
    turns: [{ question, answer, source: "Sample response" }],
  }));
  index = 0;
  pending = false;
  live = false;
  manage = false;
  context: AdapterId | "" = "";
  error = "";
  createRenderRoot() {
    return this;
  }
  field(name: string) {
    return this.querySelector<HTMLInputElement>("#" + name)!;
  }
  fresh() {
    this.threads = [
      { title: "New chat", turns: [] },
      ...this.threads.filter((t) => t.turns.length),
    ];
    this.index = 0;
    this.error = "";
    if (this.querySelector("#question")) this.field("question").value = "";
  }
  clear() {
    this.threads = [];
    this.fresh();
    this.context = "";
  }
  async send() {
    if (this.pending) return;
    const question = this.field("question").value.trim();
    if (!question) {
      this.error = "Enter a study question.";
      return;
    }
    this.pending = true;
    this.error = "";
    try {
      let turn: Turn;
      if (this.live) {
        const { authorization } =
          await import("../../mobile/lmspec/direct.mjs");
        const reply = await askTalon(
          import.meta.env.VITE_TALON_URL || "http://127.0.0.1:8790",
          this.field("talonToken").value,
          question,
          this.context
            ? {
                id: this.context,
                authorization: authorization(
                  this.context,
                  this.field("credential").value.trim(),
                  import.meta.env.VITE_CORVUS_INSTANCE,
                ),
              }
            : undefined,
        );
        turn = {
          question,
          answer: reply.answer,
          source: reply.provider + " · " + reply.count + " assignments",
        };
      } else {
        const kind = /answer key/i.test(question)
          ? "restricted"
          : /rubric/i.test(question)
            ? "unavailable"
            : /uncertainty/i.test(question)
              ? "study"
              : "unknown";
        turn = {
          question,
          answer: REPLIES[kind].map((b) => b.text).join("\n"),
          source: "Sample response",
        };
      }
      const current = this.threads[this.index];
      if (!current.turns.length) current.title = question.slice(0, 42);
      current.turns.push(turn);
      this.field("question").value = "";
    } catch (e) {
      this.error = e instanceof Error ? e.message : "Could not send question.";
    } finally {
      this.pending = false;
    }
  }
  render() {
    const thread = this.threads[this.index];
    return html`<div class="chat-layout">
      <al-card
        ><h2>Conversations</h2>
        <p>
          <al-button ?disabled=${this.pending} @click=${this.fresh}
            >New chat</al-button
          >
        </p>
        <al-divider></al-divider><small>Today</small>
        ${this.threads.map(
          (t, i) =>
            html`<button
              ?disabled=${this.pending}
              aria-pressed=${this.index === i}
              @click=${() => {
                this.index = i;
                this.error = "";
                this.field("question").value = "";
              }}
            >
              ${t.title}
            </button>`,
        )}
        <al-divider></al-divider
        ><al-button
          variant="outline"
          @click=${() => (this.manage = !this.manage)}
          >Manage history</al-button
        >
        ${
          this.manage
            ? html`<p>Chats clear when you leave this screen.</p>
                <button ?disabled=${this.pending} @click=${this.clear}>
                  Clear all chats
                </button>`
            : ""
        }
      </al-card>
      <al-card
        ><header>
          <h2>${thread.title}</h2>
          <al-badge>${this.live ? "Server" : "Study mode"}</al-badge>
        </header>
        <div aria-live="polite">
          ${thread.turns.map(
            (t) =>
              html`<al-divider></al-divider><small>You</small>
                <p class="bubble">${t.question}</p>
                <small>Smart Chat</small>
                <p class="reply">
                  ${t.answer.split("\n").map((line) => html`<span>${REPLIES.study.some((b) => b.strong && b.text === line) ? html`<strong>${line}</strong>` : line}</span>`)}
                </p>
                <small>${t.source}</small>`,
          )}
          ${this.error ? html`<p role="alert" class="urgent">${this.error}</p>` : ""}
        </div>
        <al-divider></al-divider
        ><al-textarea
          id="question"
          label="Study question"
          rows="2"
          placeholder="Ask a study question…"
          ?disabled=${this.pending}
        ></al-textarea>
        <header>
          <al-switch
            label="Use Talon server"
            ?disabled=${this.pending}
            .checked=${this.live}
            @change=${() => {
              this.live = !this.live;
              this.clear();
            }}
          ></al-switch
          ><al-button ?disabled=${this.pending} @click=${this.send}
            >${this.pending ? "Sending…" : "Send"}</al-button
          >
        </header>
        <small
          >AI can make mistakes. Verify course requirements against your
          original materials.</small
        ></al-card
      >
      <div>
        <al-card
          ><h2>Course context</h2>
          <al-badge>Read-only</al-badge>
          ${
            this.live
              ? html`<p>
                    Server:
                    ${import.meta.env.VITE_TALON_URL || "http://127.0.0.1:8790"}
                  </p>
                  <al-text-field
                    id="talonToken"
                    label="Talon token"
                    type="password"
                    ?disabled=${this.pending}
                    @input=${() => {
                      this.clear();
                      const field =
                        this.querySelector<HTMLInputElement>("#credential");
                      if (field) field.value = "";
                    }}
                  ></al-text-field>
                  <al-select
                    label="Include assignments"
                    .value=${this.context}
                    ?disabled=${this.pending}
                    @change=${(e: Event) => {
                      const field =
                        this.querySelector<HTMLInputElement>("#credential");
                      if (field) field.value = "";
                      this.context = (e.target as HTMLSelectElement)
                        .value as AdapterId;
                    }}
                  >
                    <option value="">None</option>
                    <option value="corvus">Blackbaud</option>
                    <option value="merlin">Google Classroom</option></al-select
                  >
                  ${
                    this.context
                      ? html`<p>
                            Talon reads your selected source for this request.
                            The model receives titles, courses, deadlines and
                            statuses.
                          </p>
                          <al-text-field
                            id="credential"
                            label=${this.context === "corvus" ? "Blackbaud session" : "Google access token"}
                            type="password"
                            ?disabled=${this.pending}
                          ></al-text-field>`
                      : ""
                  }
                  <p>
                    Only the current question and selected context are sent.
                  </p>`
              : html`<h3>
                    ${["Physics", "Algebra II", "World History"][samples.indexOf(thread.title)] ?? "Demo"}
                  </h3>
                  <p>
                    Sample responses only. Turn on the Talon server to ask a
                    model.
                  </p>
                  <al-divider></al-divider>
                  <h3>Sources in this chat</h3>
                  <p>
                    ${thread.title === samples[0] ? "[1] Lab report: energy transfer · Physics" : "No linked materials"}
                  </p>
                  <small>Rubric unavailable</small>`
          } </al-card
        ><al-card
          ><h2>Study boundaries</h2>
          <p>
            Use explanations, practice questions and feedback on your own work.
          </p>
          <p>Chat cannot submit work or modify grades.</p></al-card
        >
      </div>
    </div>`;
  }
}
customElements.define("talon-chat", SmartChat);
