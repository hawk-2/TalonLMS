import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";

export function quizView(app: TalonApp): TemplateResult | typeof nothing {
  const q = app.attempt?.questions[app.quizIndex];
  if (!q) return nothing;
  return html`<section class="quiz">
    <h3
      class="progress num"
      aria-label="Question ${app.quizIndex + 1} of ${app.attempt?.questions.length ?? 0}"
    >
      ${app.quizIndex + 1} of ${app.attempt?.questions.length ?? 0}
    </h3>
    <h3 class="question">${q.question}</h3>
    <div class="choices">
      ${q.choices.map(
        (c, i) =>
          html`<button class="choice" @click=${() => app.answer(i)}>
            <span class="letter" aria-hidden="true">${"ABCD"[i]}</span><span>${c}</span>
          </button>`,
      )}
    </div>
  </section>`;
}
