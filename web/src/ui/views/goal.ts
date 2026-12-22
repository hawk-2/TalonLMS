import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";

/** Asked once the homework is in, so every class can be listed. */
export function goalView(app: TalonApp): TemplateResult {
  const goal = app.state.goal;
  return html`<section class="goal">
    <form id="goal-form" class="goal-form" @submit=${app.goal}>
      <fieldset class="class-choice">
        <legend class="lead">Tick any classes you've found difficult recently</legend>
        ${app.classes.map(
          (name) =>
            html`<label class="class-option"
              ><input
                type="checkbox"
                name="courses"
                value=${name}
                .checked=${goal?.courses.includes(name) ?? false}
              /><span>${name}</span></label
            >`,
        )}
      </fieldset>
      <label
        >What's hard about them? (optional)
        <input name="difficulty" maxlength="200" .value=${goal?.difficulty ?? ""}
      /></label>
    </form>
    <div class="action-bar">
      ${app.live ? html`<button class="back" @click=${app.back}>Back</button>` : nothing}
      <button class="primary" form="goal-form">Continue</button>
    </div>
  </section>`;
}
