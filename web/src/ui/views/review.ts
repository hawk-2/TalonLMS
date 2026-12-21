import { html, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { answerQuiz, recordResults, reviewFor, startQuiz } from "../../core/learning/index.ts";
import { parts, zone } from "../time.ts";

const dayKey = (d: Date) => {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}`;
};
const weekday = (d: Date) =>
  new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "long" }).format(d);

/** "Today", "Tomorrow", or the weekday, judged on the sample clock in the app's time zone. */
function dueLabel(app: TalonApp, dueAt: string): string {
  const now = app.clock.now();
  const due = new Date(dueAt);
  const key = dayKey(due);
  if (key <= dayKey(now)) return "Today";
  if (key === dayKey(new Date(now.getTime() + 86_400_000))) return "Tomorrow";
  return weekday(due);
}

export function reviewView(app: TalonApp): TemplateResult | typeof nothing {
  const review = app.state.topics.find((t) => t.name === "titration") ?? app.state.topics[0];
  if (!review) return nothing;
  const rq = app.state.questions.find((q) => q.topic === review.name);
  const courseTopics = app.state.topics.filter((t) => t.course === review.course);
  const testDate = app.dates.find((d) => d.course === review.course);
  return html`<section class="review">
    <h3 class="course-name">${review.course}</h3>
    <ul class="topic-rows" aria-label="${review.course} topics">
      ${courseTopics.map((t) => {
        const next = reviewFor(t);
        return html`<li class="topic-row">
          <span class="topic-name">${t.name}</span>
          <span class="topic-status ${next ? "review" : "known"}"
            >${next ? "To review" : "Known"}</span
          >
          <span class="topic-due">${next ? dueLabel(app, next.dueAt) : ""}</span>
        </li>`;
      })}
    </ul>
    <div class="review-card">
      <p class="review-instruction">${reviewFor(review)?.instruction}</p>
      ${
        rq
          ? html`<h3 class="question">${rq.question}</h3>
              ${
                !app.reviewQuestion
                  ? html`<div class="choices">
                      ${rq.choices.map(
                        (c, i) =>
                          html`<button
                            class="choice"
                            @click=${() => {
                              app.reviewQuestion = true;
                              const attempt = answerQuiz(
                                startQuiz(`practice-${app.clock.now().getTime()}`, [rq]),
                                0,
                                i,
                                app.clock,
                              );
                              app.state = {
                                ...app.state,
                                topics: recordResults(
                                  app.state.topics,
                                  attempt,
                                  app.state.sources,
                                  app.state.assignments,
                                ),
                              };
                              app.save();
                              app.message =
                                i === rq.rightChoice
                                  ? "Correct."
                                  : "Try this again after reviewing the source.";
                            }}
                          >
                            <span class="letter" aria-hidden="true">${"ABCD"[i]}</span
                            ><span>${c}</span>
                          </button>`,
                      )}
                    </div>`
                  : html`<p class="explain">${rq.explanation}</p>
                      <p class="source">${rq.sourceSentence}</p>`
              }`
          : nothing
      }
    </div>
    ${
      testDate
        ? html`<div class="date-card">
            <h3>${testDate.course} test ${weekday(new Date(`${testDate.date}T12:00:00Z`))}?</h3>
            <p class="date-where">
              ${testDate.confirmed ? "Confirmed" : "Found in an announcement"}
            </p>
            <p class="date-quote">“${testDate.sentence}”</p>
          </div>`
        : nothing
    }
    <div class="action-bar">
      <button class="primary" @click=${() => (app.screen = "next-day")}>Back to report</button>
    </div>
  </section>`;
}
