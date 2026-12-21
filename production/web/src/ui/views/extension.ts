import { html, nothing } from "lit";
import type { TalonApp } from "../main.ts";

export function extensionView(app: TalonApp) {
  const visit = app.extensionVisit;
  return html`
    ${
      app.extensionUndo
        ? html`<aside class="banner">
            <p role="status">Calendar readjusted.</p>
            <button @click=${app.undoExtensionVisit}>Undo</button>
          </aside>`
        : nothing
    }
    ${
      visit
        ? html`<aside class="banner">
            <p role="status">You were on a break for ${visit.minutes} minutes.</p>
            <div class="actions">
              <button class="primary" @click=${app.readjustExtensionVisit}>
                Readjust my calendar
              </button>
              <button @click=${app.dismissExtensionVisit}>Dismiss</button>
            </div>
          </aside>`
        : nothing
    }
  `;
}
