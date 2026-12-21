import { html, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";

export function goalView(app: TalonApp): TemplateResult {
  if (app.live && app.classes.length) return classChoice(app);
  return html`<section class="goal">
    <h2 class="lead">Which class do you want to get better at?</h2>
    <form id="goal-form" class="goal-form" @submit=${app.goal}>
      <label>Class <input name="course" required .value=${app.state.goal?.course ?? ""} /></label
      ><label
        >What is hard? <input name="difficulty" required .value=${app.state.goal?.difficulty ?? ""}
      /></label>
    </form>
    <div class="action-bar"><button class="primary" form="goal-form">Continue</button></div>
  </section>`;
}

/** Once homework is in, the student picks from their own classes, so the name always matches. */
function classChoice(app: TalonApp): TemplateResult {
  const goal = app.goalSettled ? app.state.goal : null;
  return html`<section class="goal">
    <form id="goal-form" class="goal-form" @submit=${app.goal}>
      <fieldset class="class-choice">
        <legend class="lead">Which class do you need the most help in?</legend>
        ${app.classes.map(
          (name) =>
            html`<label class="class-option"
              ><input
                type="radio"
                name="course"
                value=${name}
                required
                .checked=${goal?.course === name}
              /><span>${name}</span></label
            >`,
        )}
      </fieldset>
      <label
        >What's hard about it?
        <input
          name="difficulty"
          required
          maxlength="200"
          .value=${app.state.goal?.difficulty ?? ""}
      /></label>
    </form>
    <div class="action-bar"><button class="primary" form="goal-form">Continue</button></div>
  </section>`;
}
