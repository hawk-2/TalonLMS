import { html } from "lit";
import { sessionTimes } from "../../mobile/src/data/focus-formulas.ts";
import { isPaused, pauseEndsAt, pausesLeft } from "../../mobile/src/data/focus-session.ts";
import type { Assignment } from "../../mobile/src/data/types.ts";
import type { FocusSession } from "../../mobile/src/data/focus-types.ts";
import type { FocusStore } from "./focus-store.ts";

export function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export function sessionClock(session: FocusSession, now: number) {
  return clock(sessionTimes(session, now).taskMinutes * 60000);
}
export function timer(
  store: FocusStore,
  now: number,
  dialog: (name: "unlock" | "finish") => void,
  assignment?: Assignment,
) {
  const session = store.current;
  if (!session) return "";
  const times = sessionTimes(session, now);
  const estimated = assignment ? store.estimate(assignment).minutes : undefined;
  const expected =
    estimated === undefined ? session.plannedMinutes : Math.ceil(estimated / (session.part?.count ?? 1));
  const paused = isPaused(session, now);
  const unlock = session.unlocks
    .filter((u) => u.startedAt <= now && u.startedAt + u.minutes * 60000 > now)
    .at(-1);
  const latest = Math.max(session.startedAt, ...session.unlocks.map((u) => u.startedAt));
  const since = Math.floor(Math.max(0, times.activeMinutes - sessionTimes(session, latest).activeMinutes));
  const status = paused
    ? `Paused, resumes in ${clock((pauseEndsAt(session) ?? now) - now)}`
    : unlock
      ? `Unlocked, ${clock(unlock.startedAt + unlock.minutes * 60000 - now)} left`
      : since === 0
        ? "Just took off"
        : `${since} ${since === 1 ? "minute" : "minutes"} ${session.unlocks.length ? "since your last unlock" : "without an unlock"}`;
  const remaining = pausesLeft(session);
  const reason = paused
    ? "Resume before unlocking."
    : unlock
      ? "Wait for this unlock to end."
      : store.allowanceLeft < 5
        ? "Not enough unlock time is left today."
        : !remaining
          ? "Both pauses are used."
          : "";
  return html`<p>${session.course}</p>
    <h2 tabindex="-1" id="focus-heading">${session.title}</h2>
    <p class="focus-clock" aria-label="Focus timer">${sessionClock(session, now)}</p>
    ${
      expected
        ? html`<p>of about ${expected} min</p>
            <al-progress
              label="Time worked"
              .value=${Math.min(100, (times.activeMinutes / expected) * 100)}
            ></al-progress>`
        : ""
    }
    <p>${status}</p>
    ${reason ? html`<p>${reason}</p>` : ""}
    <div class="actions">
      <al-button @click=${() => dialog("finish")}>Finish</al-button>
      <al-button
        variant="outline"
        ?disabled=${paused || !!unlock || store.allowanceLeft < 5}
        @click=${() => dialog("unlock")}
        >Unlock (${store.allowanceLeft} min left)</al-button
      >
      <al-button
        variant="outline"
        ?disabled=${!paused && !remaining}
        @click=${() => (paused ? store.resumeFocus() : store.pauseFocus())}
        >${paused ? "Resume" : `Pause (${remaining} left)`}</al-button
      >
    </div>`;
}
