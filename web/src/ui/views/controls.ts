import { html, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { SCENES, type Scene } from "../../sample/index.ts";
import { localInstant } from "../time.ts";

export function controlsView(app: TalonApp): TemplateResult {
  return html`<aside aria-label="Sample controls" class="sample-controls">
    <details>
      <summary>Sample controls</summary>
      <label
        >Set sample clock
        <input
          type="datetime-local"
          .value=${app.clockText}
          @change=${(e: Event) => {
            try {
              const value = localInstant((e.target as HTMLInputElement).value);
              if (app.runner && Date.parse(value) < Date.parse(app.runner.accountedAt))
                throw new RangeError(
                  "The clock cannot move backwards during a Flight. Reset the sample first.",
                );
              app.clock.set(value);
              app.tick();
            } catch (err) {
              app.error = String(err);
            }
          }} /></label
      ><label
        >Clock speed
        <select
          @change=${(e: Event) => app.clock.setSpeed(Number((e.target as HTMLSelectElement).value))}
        >
          <option value="0">Paused</option>
          <option value="1">1×</option>
          <option value="60">60×</option>
          <option value="600">600×</option>
        </select></label
      >
      <div class="actions">
        <button @click=${() => app.setScene("planning")}>Reset sample</button
        >${(Object.keys(SCENES) as Scene[]).map((s) => html`<button @click=${() => app.setScene(s)}>Jump to ${s}</button>`)}
      </div>
    </details>
  </aside>`;
}
