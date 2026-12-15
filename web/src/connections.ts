/// <reference types="vite/client" />
import { LitElement, html } from "lit";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Records } from "../../mobile/lmspec/direct.mjs";

const adapters = [
  {
    id: "merlin",
    name: "Google Classroom",
    url: import.meta.env.VITE_MERLIN_WEB_URL,
  },
  { id: "corvus", name: "Blackbaud", url: import.meta.env.VITE_CORVUS_WEB_URL },
];

class AdapterPanel extends LitElement {
  static properties = {
    source: { attribute: false },
    pending: { state: true },
    error: { state: true },
    records: { state: true },
  };
  source!: (typeof adapters)[number];
  pending = false;
  error = "";
  records?: Records;
  createRenderRoot() {
    return this;
  }
  async refresh() {
    if (this.pending) return;
    this.pending = true;
    this.error = "";
    const { id, name, url } = this.source;
    try {
      const credential =
        this.querySelector<HTMLInputElement>("al-text-field")?.value.trim() ??
        "";
      const instance = import.meta.env.VITE_CORVUS_INSTANCE;
      if (isTauri()) {
        const { readAdapter, authorization } =
          await import("../../mobile/lmspec/direct.mjs");
        this.records = await readAdapter(
          async (path, bytes) => {
            try {
              return Uint8Array.from(
                await invoke<number[]>("read_lmspec", {
                  source: id,
                  authorization: authorization(id, credential, instance),
                  path,
                  bytes: Array.from(bytes),
                }),
              );
            } catch (code) {
              throw Object.assign(new Error(), { code });
            }
          },
          { id, name },
          Intl.DateTimeFormat().resolvedOptions().timeZone,
        );
      } else {
        const { readBrowser } = await import("../../mobile/lmspec/browser.mjs");
        this.records = await readBrowser(
          { id, name, instance },
          url,
          credential,
        );
      }
    } catch (e) {
      const code = (e as { code?: number })?.code;
      this.error =
        code === 7 || code === 16
          ? "Check the adapter credentials."
          : "Could not reach the adapter. Check its address and protocol.";
    } finally {
      this.pending = false;
    }
  }
  render() {
    const { name, url, id } = this.source;
    return html`<al-card
      ><h2>${name}</h2>
      <p>
        ${isTauri() ? (id === "merlin" ? "Merlin · localhost:50052" : "Corvus · localhost:50051") : url || "No gRPC-Web endpoint configured."}
      </p>
      ${
        isTauri() || url
          ? html`<al-text-field
              ?disabled=${this.pending}
              @input=${() => {
                this.records = undefined;
                this.error = "";
              }}
              label=${id === "merlin" ? "Google access token" : "Blackbaud session"}
              type="password"
            ></al-text-field>`
          : ""
      }
      ${isTauri() || url ? html`<al-button ?disabled=${this.pending} @click=${this.refresh}>${this.pending ? "Loading…" : this.records ? "Refresh" : "Connect"}</al-button>` : ""}
      ${this.error ? html`<p role="alert">${this.error} ${this.records ? "Showing the previous read." : ""}</p>` : ""}
      ${
        this.records
          ? html`<al-button
                variant="outline"
                ?disabled=${this.pending}
                @click=${() => {
                  this.records = undefined;
                  this.error = "";
                  const field =
                    this.querySelector<HTMLInputElement>("al-text-field");
                  if (field) field.value = "";
                }}
                >Disconnect</al-button
              >
              <h3>Assignments (${this.records.assignments.length})</h3>
              ${this.records.assignments.map(
                (a) =>
                  html`<al-accordion
                    ><span slot="summary">${a.title}</span>
                    <p>
                      ${a.course} · ${a.status} ·
                      ${a.due ? [a.due.date, a.due.time].join(" ") : "No due date"}
                    </p>
                    ${a.instructions}</al-accordion
                  >`,
              )}
              <h3>Announcements</h3>
              ${this.records.announcements.map((n) => html`<p><strong>${n.course}</strong> ${n.text}</p>`)} `
          : ""
      }
    </al-card>`;
  }
}
customElements.define("talon-source", AdapterPanel);
export const connections = () =>
  html`<h2>Connected classes</h2>
    <p>
      Read-only. These records stay separate from the demo planner and clear
      when you leave Settings.
    </p>
    <div class="pair">
      ${adapters.map((source) => html`<talon-source .source=${source}></talon-source>`)}
    </div>`;
