import { html, svg, nothing, type TemplateResult } from "lit";
import type { TalonApp } from "../main.ts";
import { weakTopics, reviewFor } from "../../core/learning/index.ts";
import { SAMPLE_GROUP } from "../../sample/group.ts";

/** Each digit sits in its own equal-width cell so a changing number does not jitter. */
const digits = (n: number | string) =>
  [...String(n)].map((c) => html`<span class="digit">${c}</span>`);

const ordinal = (n: number) => {
  const r = n % 100;
  if (r >= 11 && r <= 13) return "th";
  return ["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]!;
};

/** Where the student stands among the sample group tonight. */
function standing(rating: number, members: readonly { name: string; rating: number }[]) {
  const mine = Math.round(rating);
  const above = members
    .filter((m) => Math.round(m.rating) > mine)
    .sort((a, b) => a.rating - b.rating)[0];
  const rank = members.filter((m) => Math.round(m.rating) > mine).length + 1;
  return {
    rank,
    total: members.length + 1,
    above,
    behind: above ? Math.round(above.rating) - mine : 0,
  };
}

const skyline = svg`<svg class="skyline" viewBox="0 0 1280 90" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 90V40h130v8h70V28h90V22h150V34h20v-8h110V10h95V30h70V22h90v26h130V14h130v34h70V24h110V8h40v82z"></path></svg>`;

export function nextDayView(app: TalonApp): TemplateResult {
  const review = app.reviewTopic;
  const report = app.report;
  const rating = report?.rating ? report.rating.value : null;
  // The other names are made up, so they stay out of a real report.
  const group = app.live
    ? []
    : [
        ...SAMPLE_GROUP.members.map((m) => ({ ...m, you: false })),
        ...(rating !== null ? [{ name: "Sample student (You)", rating, you: true }] : []),
      ]
        .sort((a, b) => b.rating - a.rating)
        .map((m) => ({ ...m, label: `${m.name}: ${Math.round(m.rating)}` }));
  const place = rating !== null && !app.live ? standing(rating, SAMPLE_GROUP.members) : null;
  const planned = report?.assignments.reduce((sum, a) => sum + a.plannedMinutes.value, 0) ?? 0;
  const actual = report?.assignments.reduce((sum, a) => sum + a.actualMinutes.value, 0) ?? 0;
  const topicList = (topics: { course: string; name: string }[]) =>
    topics.length
      ? html`<ul class="stat-topics">
          ${topics.map((t) => html`<li>${t.course}: ${t.name}</li>`)}
        </ul>`
      : html`<p class="stat-topics">No topics yet.</p>`;
  return html`<section class="next-day">
    <div class="dawn">
      <div class="dawn-sun" aria-hidden="true"></div>
      <div class="rating-card">
        <p class="rating">
          <span class="rating-label">Combined rating<span class="sr-only">:</span></span>
          <span class="num rating-digits"
            >${rating !== null ? digits(Math.round(rating)) : "Unavailable"}</span
          >
        </p>
      </div>
      ${
        group.length
          ? html`<ol class="flock" aria-label="Sample group tonight">
              ${group.map((m) => html`<li class=${m.you ? "you" : ""}>${m.label}</li>`)}
            </ol>`
          : nothing
      }
      ${skyline}
    </div>
    ${
      place
        ? html`<p class="standing">
            <span class="num">${place.rank}</span>${ordinal(place.rank)} of
            <span class="num">${place.total}</span> tonight,
            ${
              place.above
                ? html`<span class="num">${place.behind}</span> behind ${place.above.name}`
                : "leading the group"
            }
          </p>`
        : nothing
    }
    ${
      report
        ? html`<div class="stats">
              <div class="stat">
                <p class="num stat-num">${Math.round(planned)}</p>
                <h3>Planned min</h3>
              </div>
              <div class="stat">
                <p class="num stat-num">${Math.round(actual)}</p>
                <h3>Actual min</h3>
              </div>
              <div class="stat">
                <p class="num stat-num">${report.holding.length}</p>
                <h3>Topics known</h3>
                ${topicList(report.holding)}
              </div>
              <div class="stat">
                <p class="num stat-num">${report.needsWork.length}</p>
                <h3>To review</h3>
                ${topicList(report.needsWork)}
              </div>
            </div>
            <p class="summary">${report.worked} ${report.tryTonight}</p>
            <div class="card">
              <h3>Planned and actual time</h3>
              <ul class="plain">
                ${report.assignments.map((item) => html`<li>${item.title}: planned ${Math.round(item.plannedMinutes.value)} minutes; actual ${app.completedRunner?.intervals.some((i) => app.completedRunner?.flight.blocks.some((b) => b.id === i.blockId && b.assignmentId === item.assignmentId)) ? `${Math.round(item.actualMinutes.value)} minutes` : "not recorded"}</li>`)}
              </ul>
            </div>`
        : html`<p class="card">Report unavailable: no confirmed Flight is recorded.</p>`
    }
    <div class="card">
      <h3>Weak topics</h3>
      <ul class="plain">
        ${weakTopics(app.state.topics, app.state.goal?.courses).map((t) => html`<li>${t.course}: ${t.name}</li>`)}
      </ul>
    </div>
    <div class="card">
      <h3>${app.live ? "Next review" : "Tomorrow’s plan"}</h3>
      ${
        review
          ? html`<p class="review-line">
              <span
                >${review.name.charAt(0).toUpperCase() + review.name.slice(1)}
                ${app.live ? "review comes up when you next plan" : "review added to tomorrow"}</span
              >
              <span><span class="num">${reviewFor(review)?.minutes ?? 10}</span> min</span>
            </p>`
          : html`<p>No review is due.</p>`
      }
    </div>
    <h3 class="section-title">Test dates</h3>
    ${app.dates.map(
      (d, i) =>
        html`<div class="card date-item">
          <p class="date-line">
            ${d.course}: ${d.date} ${d.confirmed ? "· confirmed" : "· please confirm"}
          </p>
          <p class="date-detail">${d.sentence} — ${d.where}</p>
          <div class="date-actions">
            <button @click=${() => app.updateDate(i)}>Confirm</button>
            <form
              @submit=${(e: SubmitEvent) => {
                e.preventDefault();
                app.updateDate(i, String(new FormData(e.target as HTMLFormElement).get("date")));
              }}
            >
              <label>Fix date <input type="date" name="date" required .value=${d.date} /></label
              ><button>Save date</button>
            </form>
          </div>
        </div>`,
    )}
    ${
      review || app.live
        ? html`<div class="action-bar">
            ${
              review
                ? html`<button
                    class=${app.live ? "" : "primary"}
                    @click=${() => {
                      app.screen = "review";
                      app.reviewQuestion = false;
                    }}
                  >
                    Open ${review.name} review · ${reviewFor(review)?.minutes ?? 10} minutes
                  </button>`
                : nothing
            }${
              app.live
                ? html`<button class="primary" @click=${app.newEvening}>Plan more homework</button>`
                : nothing
            }
          </div>`
        : nothing
    }
  </section>`;
}
