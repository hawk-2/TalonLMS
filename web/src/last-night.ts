import { html, type TemplateResult } from "lit";
import { durationText, nightReport, summarizeNight } from "../../mobile/src/data/night.ts";
import { localTime } from "../../mobile/src/data/evening.ts";
import { timeLabel } from "../../mobile/src/data/logic.ts";
import { lastClosedRound } from "../../mobile/src/data/rounds.ts";
import type { FocusStore } from "./focus-store.ts";
import { courseDot, feathers } from "./course.ts";
import { feather } from "./feather.ts";

function key(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function unique(text: string | null, seen: Set<string>) {
  return (text ?? "")
    .replace(/\s*—\s*/g, ", ")
    .replace(/!+/g, ".")
    .split(/(?<=[.!?])\s+/u)
    .filter((s) => {
      const k = key(s);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .join(" ");
}

export function lastNight(store: FocusStore, top: TemplateResult, courses: string[]) {
  const night = summarizeNight(lastClosedRound(store.now), store.sessions, store.now);
  if (!night) {
    return html`<section class="hero" data-size="tall">
        ${top}
        <div class="now">
          <h2>No work last night</h2>
          <p>Finish a session tonight and the report will be here in the morning.</p>
        </div>
      </section>
      <section class="ground"></section>`;
  }
  const local = nightReport(night),
    report = store.report;
  const title = local.headline.includes(durationText(night.minutes)) ? "Last night's report" : local.headline;
  const bonus = "You tried it, so last night's score got 5% extra.";
  const earnedBonus =
    store.leaderboard?.round === night.round.id && !!store.leaderboard.rows.find((row) => row.isMe)?.bonus;
  const seen = new Set([key(title), key(bonus)]);
  const win = unique(report?.win ?? local.win, seen);
  const experiment = unique(
    earnedBonus && report?.experiment === "You tried the experiment." ? null : (report?.experiment ?? null),
    seen,
  );
  const tonight = unique(report ? report.tonight : local.tonight, seen);
  const changes = ["more-time", "split", "stop-earlier"].includes(report?.suggestion?.kind ?? "");
  return html`<section class="hero" data-size="tall">
      ${top}
      <div class="now">
        <h2 data-long=${title.length > 26}>${title}</h2>
        ${win ? html`<p>${win}</p>` : ""}${experiment ? html`<p>${experiment}</p>` : ""}${earnedBonus ? html`<p>${bonus}</p>` : ""}
      </div>
    </section>
    <section class="ground">
      <div class="grid">
        <div>
          ${feather(feathers(night.sessions, courses))}
          <dl class="numbers">
            <div>
              <dt>min worked</dt>
              <dd>${night.minutes}</dd>
            </div>
            <div>
              <dt>${night.unlocks === 1 ? "unlock" : "unlocks"}</dt>
              <dd>${night.unlocks}</dd>
            </div>
            <div>
              <dt>focus</dt>
              <dd>${night.focusPercent === null ? "–" : `${night.focusPercent}%`}</dd>
            </div>
            <div>
              <dt>night streak</dt>
              <dd>${night.streak}</dd>
            </div>
          </dl>
        </div>
        ${
          tonight
            ? html`<al-card>
                <h2>Tonight</h2>
                <p>${tonight}</p>
                ${changes ? (report?.accepted ? html`<p role="status">Added to tonight's plan</p>` : html`<al-button @click=${() => store.acceptSuggestion()}>Add it to tonight's plan</al-button>`) : ""}
              </al-card>`
            : ""
        }
      </div>
      <div class="table-wrap">
        <table>
          <caption>
            Last night's sessions
          </caption>
          <thead>
            <tr>
              <th scope="col" class="extra">Class</th>
              <th scope="col">Assignment</th>
              <th scope="col" class="extra">Time</th>
              <th scope="col">Minutes</th>
              <th scope="col" class="extra">Estimate</th>
              <th scope="col">Unlocks</th>
              <th scope="col">Score</th>
            </tr>
          </thead>
          <tbody>
            ${night.sessions.map(
              (s) =>
                html`<tr>
                  <td class="extra">${courseDot(s.course, courses)}${s.course}</td>
                  <th scope="row">${s.title}</th>
                  <td class="extra">${timeLabel(localTime(s.startedAt))}</td>
                  <td>${s.minutes}</td>
                  <td class="extra">${s.plannedMinutes ?? "–"}</td>
                  <td>${s.unlocks}</td>
                  <td>${s.score === null ? "–" : Math.round(s.score)}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
    </section>`;
}
