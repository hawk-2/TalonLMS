import { html } from "lit";
import { localTime } from "../../mobile/src/data/evening.ts";
import { ordinal, timeLabel } from "../../mobile/src/data/logic.ts";
import { nextRound, roundAt } from "../../mobile/src/data/rounds.ts";
import type { FocusStore } from "./focus-store.ts";

export function leaderboard(store: FocusStore) {
  const round = roundAt(store.now);
  const board = round && store.leaderboard?.round === round.id ? store.leaderboard : null;
  const rows = board?.rows ?? [];
  const ranked = rows.filter((r) => r.qualifies && r.rating !== null);
  const me = ranked.find((r) => r.isMe);
  const above = me && ranked.find((r) => r.rank === me.rank - 1);
  const opening = timeLabel(localTime(nextRound(store.now).opensAt)).replace(":00", "");
  return html`<al-card
    ><h2>Your place</h2>
    ${
      !round
        ? html`<p>Leaderboard closed</p>
            <p>Next round opens at ${opening}.</p>`
        : me
          ? html`<p class="focus-clock">${ordinal(me.rank)}</p>
              <p>of ${ranked.length} tonight. Ends at 8 am.</p>`
          : html`<p>Not ranked yet</p>
              <p>Work 30 minutes to join</p>`
    }
    ${store.leaderboardError ? html`<al-alert tone="error" role="alert">${store.leaderboardError}<al-button variant="outline" @click=${() => void store.refreshLeaderboard()}>Try again</al-button></al-alert>` : ""}
    ${store.leaderboardLoading && !board ? html`<p role="status">Loading the board</p>` : ""}
    ${board && !rows.length ? html`<p>No one is ranked yet.</p>` : ""}
    ${me && above && me.rating !== null && above.rating !== null ? html`<p>${Math.max(0, Math.round(above.rating - me.rating))} to catch ${above.name}</p>` : ""}
    ${
      rows.length
        ? html`<div class="table-wrap">
            <table>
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
                      <td class="extra">
                        ${row.focusPercent === null ? "–" : `${Math.round(row.focusPercent)}%`}
                      </td>
                      <td>${row.rating === null ? "–" : Math.round(row.rating)}</td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>`
        : ""
    }</al-card
  >`;
}
