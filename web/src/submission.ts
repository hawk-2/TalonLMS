import { LitElement, html } from "lit";
import {
  initialSubmission,
  addAttachment,
  removeAttachment,
  submit,
  checkStatus,
  fileDetail,
  linkProblem,
  type Submission,
} from "../../mobile/src/data/submission";
const key = "talon.demo.energy.v1";
export function readDraft(): Submission {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      s &&
      ["draft", "unconfirmed", "submitted"].includes(s.state) &&
      Array.isArray(s.attachments) &&
      s.attachments.every(
        (a: any) =>
          typeof a?.name === "string" &&
          typeof a.detail === "string" &&
          Number.isInteger(a.id),
      ) &&
      typeof s.comment === "string"
    )
      return s;
  } catch {}
  return initialSubmission;
}
class SubmissionPanel extends LitElement {
  static properties = {
    work: { state: true },
    mode: { state: true },
    notice: { state: true },
  };
  work = readDraft();
  mode: "link" | "text" | "" = "";
  notice = "";
  createRenderRoot() {
    return this;
  }
  save(next: Submission) {
    this.work = next;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      this.notice = next.state === "draft" ? "Draft saved on this device." : "";
    } catch {
      this.notice = "Could not save on this device. Keep this page open.";
    }
  }
  add() {
    const input = this.querySelector<HTMLTextAreaElement>("#entry")!;
    const value = input.value.trim();
    if (!value || !this.mode) {
      this.notice = "Enter a link or text.";
      return;
    }
    if (this.mode === "link" && linkProblem(value)) {
      this.notice = linkProblem(value)!;
      return;
    }
    this.save(
      addAttachment(this.work, {
        kind: this.mode,
        name: value,
        detail: this.mode === "link" ? "Link" : "Text",
      }),
    );
    this.mode = "";
  }
  render() {
    const w = this.work,
      draft = w.state === "draft",
      done = w.state === "submitted";
    return html`<div class="grid">
      <div>
        <al-card>
          <div class="fileline">
            Due today, 11:59 PM　•　100 points
            <span
              >${done ? "Submitted" : draft ? "Not submitted" : "Confirmation pending"}</span
            >
          </div>
          <al-divider></al-divider>
          <h2>Instructions</h2>
          Summarize your experiment, include a results table and graph, and
          explain how the data supports your conclusion.
          <h3>Requirements</h3>
          <ul>
            <li>Results table with units</li>
            <li>Graph of energy transferred</li>
            <li>Analysis of trends and sources of error</li>
            <li>Conclusion supported by evidence</li>
          </ul>
          <al-divider></al-divider>
          <h2>Resources</h2>
          <p>
            Energy transfer lab rubric.pdf<small
              >PDF • Teacher attachment · Sample</small
            >
          </p>
          Lab data template.csv<small
            >CSV • Teacher attachment · Sample</small
          ></al-card
        >
        <al-card
          ><h2>Study block</h2>
          <p>Today, 4:00–4:45 PM • 45 min</p>
          <al-button
            variant="outline"
            @click=${() => this.dispatchEvent(new Event("planner"))}
            >View in planner</al-button
          ></al-card
        >
      </div>
      <al-card
        ><h2>Your submission</h2>
        <span class="badge"
          >${draft ? "Draft" : done ? "Submitted" : "Submission unconfirmed"}</span
        >
        ${
          done
            ? html`<p>Demo receipt ${w.receipt} · ${w.receivedAt}</p>`
            : draft
              ? html`<p>Accepted formats: PDF, DOCX, text or link.</p>`
              : html`<p>
                    Check status before trying again. Your draft is kept.
                  </p>
                  <al-button
                    @click=${() => this.save(checkStatus(w, { online: navigator.onLine }))}
                    >Check status</al-button
                  >`
        }
        <h4>Your work</h4>
        ${w.attachments.map(
          (a) =>
            html`<div class="fileline">
              <div>${a.name}<small>${a.detail}</small></div>
              ${draft ? html`<al-button variant="outline" @click=${() => this.save(removeAttachment(w, a.id))}>Remove</al-button>` : ""}
            </div>`,
        )}
        ${
          draft
            ? html` <input
                  hidden
                  type="file"
                  accept=".pdf,.docx"
                  @change=${(e: Event) => {
                    const input = e.target as HTMLInputElement,
                      file = input.files?.[0];
                    input.value = "";
                    if (!file) return;
                    if (!/\.(pdf|docx)$/i.test(file.name)) {
                      this.notice = "Choose a PDF or DOCX.";
                      return;
                    }
                    this.save(
                      addAttachment(w, {
                        kind: "file",
                        name: file.name,
                        detail: fileDetail(file.name, file.size),
                      }),
                    );
                  }}
                />
                <al-button
                  variant="outline"
                  @click=${() => this.querySelector("input")!.click()}
                  >Add file</al-button
                >
                <al-button
                  variant="outline"
                  @click=${() => (this.mode = "link")}
                  >Add link</al-button
                >
                <al-button
                  variant="outline"
                  @click=${() => (this.mode = "text")}
                  >Add text</al-button
                >
                ${this.mode ? html`<textarea id="entry" aria-label="Attachment" maxlength="10000"></textarea><al-button @click=${this.add}>Attach ${this.mode}</al-button> <al-button variant="outline" @click=${() => (this.mode = "")}>Cancel</al-button>` : ""}
                <h4>Comment to teacher (optional)</h4>
                <textarea
                  aria-label="Comment to teacher"
                  maxlength="2000"
                  placeholder="Add a note about your submission…"
                  .value=${w.comment}
                  @input=${(e: Event) => this.save({ ...this.work, comment: (e.target as HTMLTextAreaElement).value })}
                ></textarea>
                <al-button
                  ?disabled=${!w.attachments.length || !!this.mode}
                  @click=${() => this.save(submit(w, { online: navigator.onLine }))}
                  >Submit assignment</al-button
                >
                <al-button variant="outline" @click=${() => this.save(w)}
                  >Save draft</al-button
                >`
            : w.comment
        }
        <p role="status">${w.notice || this.notice}</p>
        <small
          >Demo only. No uploads or messages are sent. This device saves text,
          links and file metadata locally.</small
        >
      </al-card>
    </div>`;
  }
}
customElements.define("talon-submission", SubmissionPanel);
