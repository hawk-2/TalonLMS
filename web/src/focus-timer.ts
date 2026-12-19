import { html } from "lit";
import { sessionTimes } from "../../mobile/src/data/focus-formulas.ts";
import { isPaused, pauseEndsAt, pausesLeft } from "../../mobile/src/data/focus-session.ts";
import type { Assignment } from "../../mobile/src/data/types.ts";
import type { FocusSession } from "../../mobile/src/data/focus-types.ts";
import type { FocusStore } from "./focus-store.ts";
import { courseDot } from "./course.ts";

export function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export function sessionClock(session: FocusSession, now: number) {
  return clock(sessionTimes(session, now).taskMinutes * 60000);
}
/** The clock in cells of one width, so it doesn't shift as it counts. */
const digits = (text: string) =>
  html`${[...text].map((c) => html`<span class=${c === ":" ? "colon" : "digit"}>${c}</span>`)}`;

/** What the session looks like in the sky: how the hawk flies, and how high, 0 to 1. */
export function flight(session: FocusSession, now: number) {
  const unlock = session.unlocks
    .filter((u) => u.startedAt <= now && u.startedAt + u.minutes * 60000 > now)
    .at(-1);
  const latest = Math.max(session.startedAt, ...session.unlocks.map((u) => u.startedAt));
  const active = sessionTimes(session, now).activeMinutes;
  const since = Math.floor(Math.max(0, active - sessionTimes(session, latest).activeMinutes));
  const mode = isPaused(session, now) ? "paused" : unlock ? "unlocked" : "focus";
  // Quick at first, so the first few minutes already show.
  return {
    mode,
    unlock,
    since,
    height: mode === "focus" ? 1 - (1 - Math.min(1, since / 45)) ** 2 : 0,
  } as const;
}
export function timer(
  store: FocusStore,
  now: number,
  dialog: (name: "unlock" | "finish") => void,
  courses: string[],
  assignment?: Assignment,
) {
  const session = store.current;
  if (!session) return "";
  const times = sessionTimes(session, now);
  const estimated = assignment ? store.estimate(assignment).minutes : undefined;
  const expected =
    estimated === undefined ? session.plannedMinutes : Math.ceil(estimated / (session.part?.count ?? 1));
  const { mode, unlock, since } = flight(session, now);
  const paused = mode === "paused";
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
  return html`<p class="course">${courseDot(session.course, courses)}${session.course}</p>
    <h2 class="task" tabindex="-1" id="focus-heading">${session.title}</h2>
    <p class="focus-clock" role="timer" aria-label="Focus timer">${digits(sessionClock(session, now))}</p>
    <p class="status">${status}</p>
    ${
      expected
        ? html`<al-progress
            label="Time worked, of about ${expected} min"
            .value=${Math.min(100, (times.activeMinutes / expected) * 100)}
          ></al-progress>`
        : ""
    }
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
