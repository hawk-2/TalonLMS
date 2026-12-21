import { html, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { nightBackdrop } from "../scene/backdrop.ts";
import { title } from "./shared.ts";

export function endView(app: TalonApp): TemplateResult {
  const open = app.draft.blocks.filter((b) => b.state !== "done" && b.state !== "moved");
  return html`<section class="night-scene end-scene tall">
    ${nightBackdrop(app.clock.now())}
    <div class="stage">
      <h3 class="block-title">Confirm open blocks</h3>
      <p class="time-label">Quiz is optional.</p>
      <div class="hawk-slot" aria-hidden="true" data-hawk></div>
    </div>
    <div class="after">
      ${open.map(
        (b) =>
          html`<div class="card">
            <h3>${title(b, app.state.assignments)}</h3>
            <div class="actions">
              <button @click=${() => app.resolveEnd(b, true)}>Mark done</button
              ><button @click=${() => app.resolveEnd(b, false)}>Leave unconfirmed</button>
            </div>
          </div>`,
      )}
    </div>
    <div class="action-bar">
      <button @click=${app.skip}>Skip quiz</button
      ><button class="primary" @click=${app.quiz}>Take quiz</button>
    </div>
  </section>`;
}
