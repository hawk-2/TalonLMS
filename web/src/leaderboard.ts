import { html, type TemplateResult } from "lit";
import { localTime } from "../../mobile/src/data/evening.ts";
import type { LeaderboardRow } from "../../mobile/src/data/focus-types.ts";
import { ordinal, timeLabel } from "../../mobile/src/data/logic.ts";
import { nextRound, roundAt } from "../../mobile/src/data/rounds.ts";
import type { FocusStore } from "./focus-store.ts";

export function leaderboard(store: FocusStore, top: TemplateResult) {
  const round = roundAt(store.now);
  const board = round && store.leaderboard?.round === round.id ? store.leaderboard : null;
  const rows = board?.rows ?? [];
  const ranked = rows.filter((r) => r.qualifies && r.rating !== null);
  const me = ranked.find((r) => r.isMe);
  const above = me && ranked.find((r) => r.rank === me.rank - 1);
  return html`<section class="hero" data-size="flock">
      ${top}
      <div class="now">
        <h2>Your place</h2>
        ${place(store, !!round, !!board, me, ranked.length)}
        ${me && above && me.rating !== null && above.rating !== null ? html`<p class="catch">${Math.max(0, Math.round(above.rating - me.rating))} to catch ${above.name}</p>` : ""}
      </div>
    </section>
    <section class="ground">
      ${store.leaderboardError ? html`<al-alert tone="error" role="alert">${store.leaderboardError}<al-button variant="outline" @click=${() => void store.refreshLeaderboard()}>Try again</al-button></al-alert>` : ""}
      ${board && !rows.length ? html`<p>The sky is empty. Finish a session to take off.</p>` : ""}
      ${rows.length ? standings(rows) : ""}
    </section>`;
}

function place(
  store: FocusStore,
  open: boolean,
  loaded: boolean,
  me: LeaderboardRow | undefined,
  count: number,
) {
  if (!open) {
    const opening = timeLabel(localTime(nextRound(store.now).opensAt)).replace(":00", "");
    return html`<p class="rank" data-long>Leaderboard closed</p>
      <p>Next round opens at ${opening}.</p>`;
  }
  if (!loaded) {
    return html`<p class="rank" data-long role="status">
      ${store.leaderboardError ? "No board right now" : "Loading the board"}
    </p>`;
  }
  if (!me) {
    return html`<p class="rank" data-long>Not ranked yet</p>
      <p>Work 30 minutes to join</p>`;
  }
  return html`<p class="rank">${ordinal(me.rank)}</p>
    <p>of ${count} tonight. Ends at 8 am.</p>`;
}

const standings = (rows: LeaderboardRow[]) =>
  html`<div class="table-wrap">
    <table class="standings">
      <caption>
        Tonight's leaderboard
      </caption>
      <thead>
        <tr>
          <th scope="col">Rank</th>
          <th scope="col">Name</th>
          <th scope="col">Minutes</th>
          <th scope="col" class="extra">Focus</th>
          <th scope="col">Rating</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(
          (row) =>
            html`<tr ?data-me=${row.isMe}>
              <td>${row.rating === null ? "–" : row.rank}</td>
              <th scope="row">
                ${row.name}${row.isMe ? " (you)" : ""}${row.bonus ? html`<small>+5% for trying last night's tip</small>` : ""}
              </th>
              <td>${row.minutesWorked}</td>
              <td class="extra">${row.focusPercent === null ? "–" : `${Math.round(row.focusPercent)}%`}</td>
              <td class="rating">${row.rating === null ? "–" : Math.round(row.rating)}</td>
            </tr>`,
        )}
      </tbody>
    </table>
  </div>`;
