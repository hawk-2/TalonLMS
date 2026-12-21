import { html, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";

export function goalView(app: TalonApp): TemplateResult {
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
