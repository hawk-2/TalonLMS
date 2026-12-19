import { LitElement, html, type PropertyValues } from "lit";
import { timeLabel } from "../../mobile/src/data/logic.ts";
import type { FocusStore } from "./focus-store.ts";
import { StoreController } from "./store-controller.ts";

class FocusSettings extends LitElement {
  static properties = { store: { attribute: false }, note: { state: true } };
  store!: FocusStore;
  private note = "";
  private controller = new StoreController(this);
  createRenderRoot() {
    return this;
  }
  protected willUpdate(changes: PropertyValues<this>) {
    if (changes.has("store")) this.controller.setStore(this.store);
  }
  private value(id: string) {
    return (this.querySelector(`#${id}`) as HTMLElement & { value: string }).value;
  }
  render() {
    const times = Array.from({ length: 23 }, (_, i) => {
      const minutes = (21 * 60 + i * 30) % 1440;
      return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    });
    return html`<al-card
      ><h2>Focus and leaderboard</h2>
      <al-text-field
        id="display-name"
        label="Display name"
        maxlength="24"
        .value=${this.store.displayName}
      ></al-text-field
      ><al-button
        variant="outline"
        @click=${() => {
          const name = this.value("display-name").trim();
          if (!name) {
            this.note = "Enter a name first.";
            return;
          }
          this.store.setDisplayName(name);
          this.note = "Name saved.";
        }}
        >Save name</al-button
      >
      <al-select
        label="Bedtime"
        .value=${this.store.bedtime}
        @change=${(e: Event) => {
          this.store.setBedtime((e.target as HTMLSelectElement).value);
          this.note = "Bedtime saved.";
        }}
        >${times.map((time) => html`<option value=${time}>${timeLabel(time)}</option>`)}</al-select
      >
      <h3>Install ID</h3>
      <p>${this.store.studentId}</p>
      <al-button
        variant="outline"
        @click=${async () => {
          try {
            await navigator.clipboard.writeText(this.store.studentId);
            this.note = "Copied the install ID.";
          } catch {
            this.note = "Couldn't copy it. Select the ID to copy it.";
          }
        }}
        >Copy ID</al-button
      >
      <p>
        Use Talon on your phone too? Copy the Install ID from the phone's Settings and paste it here, so both
        count as one student.
      </p>
      <al-text-field id="student-id" label="Install ID from phone"></al-text-field
      ><al-button
        variant="outline"
        @click=${() => {
          this.note = this.store.setStudentId(this.value("student-id").trim())
            ? "Install ID saved."
            : "That ID isn't valid, or a session is running.";
        }}
        >Save ID</al-button
      >${this.note ? html`<p role="status">${this.note}</p>` : ""}</al-card
    >`;
  }
}
customElements.define("talon-focus-settings", FocusSettings);
