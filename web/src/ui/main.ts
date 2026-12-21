import { LitElement, html, nothing } from "lit";
import { styles } from "./styles.ts";
import { screenStyles } from "./views/screens.styles.ts";
import { nightStyles } from "./views/night.styles.ts";
import { dayStyles } from "./views/day.styles.ts";
import "./calendar/index.ts";
import type { CalendarChange, UnplacedBlock } from "./calendar/calendar.ts";
import { openScene, sceneFromLink, type Scene } from "../sample/index.ts";
import { sampleAnnouncements } from "../sample/announcements.ts";
import { sampleEvening } from "../sample/evening.ts";
import { makeReport, type Report } from "../core/report/index.ts";
import { recordGuess, recordTalon, recordFinal, validMinutes } from "../core/estimates/index.ts";
import {
  act,
  confirm,
  createFlightState,
  type Action,
  type FlightState,
} from "../core/flight/index.ts";
import {
  answerQuiz,
  makeQuiz,
  recordResults,
  reviewFor,
  skipQuiz,
  startQuiz,
  weakTopics,
  reportWrongEverywhere,
  reviewBlock,
} from "../core/learning/index.ts";
import { findTestDates, fixDate, type ZonedTestDate } from "../core/test-dates/index.ts";
import {
  readState,
  type Block,
  type Flight,
  type QuizAttempt,
  type State,
} from "../core/records/index.ts";
import type { SettableClock } from "../core/clock/index.ts";
import { zone, iso, parts, localInstant, localValue } from "./time.ts";
import { title } from "./views/shared.ts";
import { controlsView } from "./views/controls.ts";
import { band, bottomNav, isNight, topBar } from "./views/shell.ts";
import { goalView } from "./views/goal.ts";
import { estimateView } from "./views/estimate.ts";
import { planningView } from "./views/planning.ts";
import { flightView } from "./views/flight.ts";
import { endView } from "./views/end.ts";
import { quizView } from "./views/quiz.ts";
import { resultsView } from "./views/results.ts";
import { nextDayView } from "./views/next-day.ts";
import { reviewView } from "./views/review.ts";

export type Screen =
  "goal" | "estimate" | "planning" | "flight" | "end" | "quiz" | "results" | "next-day" | "review";

export class TalonApp extends LitElement {
  static styles = [styles, screenStyles, nightStyles, dayStyles];
  static properties = {
    state: { state: true },
    screen: { state: true },
    index: { state: true },
    draft: { state: true },
    unplaced: { state: true },
    runner: { state: true },
    attempt: { state: true },
    dates: { state: true },
    message: { state: true },
    error: { state: true },
    clockText: { state: true },
    reviewQuestion: { state: true },
    notificationAllowed: { state: true },
    report: { state: true },
    requestedAction: { state: true },
  };
  declare state: State;
  declare screen: Screen;
  declare index: number;
  declare draft: Flight;
  declare unplaced: UnplacedBlock[];
  declare runner: FlightState | null;
  declare attempt: QuizAttempt | null;
  declare dates: ZonedTestDate[];
  declare message: string;
  declare error: string;
  declare clockText: string;
  declare reviewQuestion: boolean;
  declare notificationAllowed: boolean;
  declare report: Report | null;
  declare requestedAction: { type: "more" | "go-back" | "break" | "move"; blockId: string } | null;
  clock: SettableClock;
  timer?: ReturnType<typeof setInterval>;
  quizIndex = 0;
  completedRunner: FlightState | null = null;
  breakAssignments: Record<string, string> = {};
  sceneVersion = 0;
  constructor() {
    super();
    const scene = sceneFromLink(location.href) ?? "planning";
    const sample = openScene(scene);
    this.clock = sample.clock;
    this.state = sample.state;
    this.report = null;
    this.requestedAction = null;
    this.index = 0;
    this.unplaced = [];
    this.runner = null;
    this.attempt = null;
    this.dates = [];
    this.message = "";
    this.error = "";
    this.reviewQuestion = false;
    this.notificationAllowed = false;
    this.clockText = localValue(this.clock.now());
    this.draft = this.newFlight();
    this.screen =
      scene === "planning"
        ? "goal"
        : scene === "block-ending"
          ? "flight"
          : scene === "quiz"
            ? "end"
            : "next-day";
    if (scene === "block-ending")
      this.runner = createFlightState(
        this.state.flights[0]!,
        this.state.fixedEvents,
        this.state.assignments,
        this.state.estimates,
        this.clock,
      );
    if (scene === "quiz") this.draft = structuredClone(this.state.flights[0]!);
    if (scene === "next-day") void this.loadSampleEvening();
    if (!sceneFromLink(location.href)) {
      try {
        const raw = localStorage.getItem("talon-sample-ui");
        if (raw) {
          const saved = JSON.parse(raw);
          if (
            saved.version === 1 &&
            saved.state &&
            saved.draft &&
            typeof saved.clock === "string"
          ) {
            this.state = readState(saved.state);
            this.screen = saved.screen;
            this.index = saved.index;
            this.draft = saved.draft;
            this.unplaced = saved.unplaced;
            this.runner = saved.runner;
            this.completedRunner = saved.completedRunner;
            this.breakAssignments = saved.breakAssignments ?? {};
            this.attempt = saved.attempt;
            this.quizIndex = saved.quizIndex;
            this.clock.set(saved.clock);
            this.clockText = localValue(this.clock.now());
            if (this.screen === "next-day") void this.loadReport();
          }
        }
      } catch {
        this.message = "Saved sample could not be opened; a fresh sample is ready.";
      }
    }
    void this.loadDates();
  }
  connectedCallback() {
    super.connectedCallback();
    this.timer = setInterval(() => this.tick(), 1000);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.timer) clearInterval(this.timer);
  }
  newFlight(): Flight {
    const p = parts(this.clock.now());
    const offset = Number(p.hour) < 8 ? -1 : 0;
    const day = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + offset))
      .toISOString()
      .slice(0, 10);
    const next = new Date(
      Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + offset + 1),
    );
    const nextDay = next.toISOString().slice(0, 10);
    const end = localInstant(`${nextDay}T08:00`);
    return { roundId: `sample-${day}`, stopTime: end, blocks: [], breaks: [] };
  }
  opening(): string {
    const end = Date.parse(this.draft.stopTime);
    const p = parts(new Date(end - 12 * 60 * 60_000));
    return localInstant(`${p.year}-${p.month}-${p.day}T14:00`);
  }
  async loadDates() {
    const existing = this.state.testDates.filter(
      (date): date is ZonedTestDate => typeof date.timeZone === "string",
    );
    this.dates = await findTestDates(sampleAnnouncements, this.clock, zone, undefined, existing);
  }
  save() {
    try {
      localStorage.setItem(
        "talon-sample-ui",
        JSON.stringify({
          version: 1,
          state: this.state,
          screen: this.screen,
          index: this.index,
          draft: this.draft,
          unplaced: this.unplaced,
          runner: this.runner,
          completedRunner: this.completedRunner,
          breakAssignments: this.breakAssignments,
          attempt: this.attempt,
          quizIndex: this.quizIndex,
          clock: this.clock.now().toISOString(),
        }),
      );
    } catch {
      this.message = "Changes are available in this tab, but could not be saved.";
    }
  }
  setScene(scene: Scene) {
    this.sceneVersion++;
    const s = openScene(scene);
    this.clock = s.clock;
    this.state = s.state;
    this.completedRunner = null;
    this.breakAssignments = {};
    this.report = null;
    this.requestedAction = null;
    this.index = 0;
    this.unplaced = [];
    this.runner = null;
    this.attempt = null;
    this.error = "";
    this.message = "";
    this.clockText = localValue(this.clock.now());
    this.draft = this.newFlight();
    this.screen =
      scene === "planning"
        ? "goal"
        : scene === "block-ending"
          ? "flight"
          : scene === "quiz"
            ? "end"
            : "next-day";
    this.reviewQuestion = false;
    if (scene === "block-ending")
      this.runner = createFlightState(
        this.state.flights[0]!,
        this.state.fixedEvents,
        this.state.assignments,
        this.state.estimates,
        this.clock,
      );
    if (scene === "quiz") this.draft = structuredClone(this.state.flights[0]!);
    if (scene === "next-day") void this.loadSampleEvening();
    void this.loadDates();
    this.save();
  }
  tick() {
    this.clockText = localValue(this.clock.now());
    if (!this.runner) return;
    try {
      const r = act(this.runner, { type: "tick" }, this.clock);
      this.runner = r.state;
      this.state = {
        ...this.state,
        flights: this.state.flights.map((f) =>
          f.roundId === r.state.flight.roundId ? r.state.flight : f,
        ),
      };
      for (const c of r.changes)
        if (c.kind === "started" || c.kind === "unconfirmed") {
          const b = r.state.flight.blocks.find((x) => x.id === c.blockId);
          if (b)
            this.notify(
              `${title(b, this.state.assignments)} ${c.kind === "started" ? `started for ${Math.round((Date.parse(b.end) - Date.parse(b.start)) / 60000)} minutes` : "ended. Choose what to do next."}`,
            );
        }
      if (r.changes.length) this.save();
    } catch {
      /* A manually reset clock needs a fresh scene. */
    }
  }
  notify(text: string) {
    this.message = text;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        const n = new Notification("Talon", { body: text });
        n.onclick = () => window.focus();
      } catch {
        /* The in-page banner remains available. */
      }
    }
  }
  async allowNotifications() {
    if (typeof Notification !== "undefined") {
      try {
        this.notificationAllowed = (await Notification.requestPermission()) === "granted";
      } catch {
        this.notificationAllowed = false;
      }
    }
    this.message = this.notificationAllowed
      ? "Browser notifications enabled."
      : "Notifications will appear on this page.";
  }
  goal(e: SubmitEvent) {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    this.state = {
      ...this.state,
      goal: {
        course: String(f.get("course")).trim(),
        difficulty: String(f.get("difficulty")).trim(),
      },
    };
    this.screen = "estimate";
    this.save();
  }
  guess(minutes: number) {
    const a = this.state.assignments[this.index]!;
    if (!validMinutes(minutes)) {
      this.error = "Enter a whole number from 5 to 600.";
      return;
    }
    this.error = "";
    this.state = recordGuess(this.state, a.id, minutes, this.clock.now());
    this.save();
    this.state = recordTalon(this.state, a, null, this.clock.now());
    this.save();
  }
  final(minutes: number) {
    const a = this.state.assignments[this.index]!;
    if (!validMinutes(minutes)) {
      this.error = "Enter a whole number from 5 to 600.";
      return;
    }
    this.error = "";
    this.state = recordFinal(this.state, a.id, minutes, this.clock.now());
    if (this.index < this.state.assignments.length - 1) this.index++;
    else {
      this.preparePlan();
      this.screen = "planning";
    }
    this.save();
  }
  preparePlan() {
    const start = this.opening();
    this.unplaced = this.state.assignments.map((a) => ({
      block: {
        id: `block-${a.id}`,
        kind: "homework",
        assignmentId: a.id,
        start,
        end: iso(Date.parse(start) + 5 * 60000),
        locked: false,
        state: "planned",
      },
      minutes: this.state.estimates.find((e) => e.assignmentId === a.id)?.finalMinutes ?? 40,
    }));
  }
  calendarChange(e: CustomEvent<CalendarChange>) {
    this.draft = { ...this.draft, blocks: e.detail.blocks };
    this.unplaced = e.detail.unplaced;
    this.save();
  }
  confirmFlight() {
    if (
      this.clock.now().getTime() < Date.parse(this.opening()) ||
      this.clock.now().getTime() >= Date.parse(this.draft.stopTime)
    ) {
      this.error = "A Flight can be confirmed from 2 pm to 8 am in the student's time zone.";
      return;
    }
    if (this.unplaced.length) {
      this.error = "Place every block before confirming.";
      return;
    }
    const initial = createFlightState(
      this.draft,
      this.state.fixedEvents,
      this.state.assignments,
      this.state.estimates,
      this.clock,
    );
    const result = confirm(initial, this.clock);
    if (
      !result.confirmed ||
      result.problems.some(
        (p) =>
          p.kind === "fixed-event" ||
          p.kind === "deadline" ||
          p.kind === "stop-time" ||
          p.kind === "underplanned",
      )
    ) {
      this.error = "Resolve the plan problems before confirming.";
      return;
    }
    this.error = "";
    this.runner = result.state;
    this.state = { ...this.state, flights: [...this.state.flights, result.state.flight] };
    this.screen = "flight";
    this.tick();
    this.save();
  }
  doAction(action: Action) {
    if (!this.runner) return;
    try {
      const interrupted =
        action.type === "break"
          ? this.runner.flight.blocks.find((b) => b.state === "running")?.assignmentId
          : undefined;
      const r = act(this.runner, action, this.clock);
      if (action.type === "break" && interrupted)
        this.breakAssignments = { ...this.breakAssignments, [action.id]: interrupted };
      this.runner = r.state;
      this.state = {
        ...this.state,
        flights: this.state.flights.map((f) =>
          f.roundId === r.state.flight.roundId ? r.state.flight : f,
        ),
      };
      if (action.type === "done") {
        const b = r.state.flight.blocks.find((x) => x.id === action.blockId);
        if (
          b?.assignmentId &&
          !this.state.finishedWork.some((w) => w.assignmentId === b.assignmentId)
        )
          this.state = {
            ...this.state,
            finishedWork: [
              ...this.state.finishedWork,
              { assignmentId: b.assignmentId, doneAt: this.clock.now().toISOString() },
            ],
          };
      }
      this.message = r.state.deferred.length
        ? "Some work no longer fits. Choose what to defer."
        : "Plan updated.";
      this.error = "";
      this.save();
    } catch (e) {
      this.error = e instanceof Error ? e.message : "Could not update the plan.";
    }
  }
  submitMinutes(e: SubmitEvent) {
    e.preventDefault();
    const request = this.requestedAction;
    if (!request) return;
    if (request.type === "move") {
      try {
        const value = String(new FormData(e.target as HTMLFormElement).get("start"));
        this.doAction({ type: "move", blockId: request.blockId, start: localInstant(value) });
        this.requestedAction = null;
      } catch (error) {
        this.error = error instanceof Error ? error.message : "Enter a valid time.";
      }
      return;
    }
    const minutes = Number(new FormData(e.target as HTMLFormElement).get("minutes"));
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
      this.error = "Enter a whole number from 1 to 600.";
      return;
    }
    if (request.type === "break")
      this.doAction({
        type: "break",
        id: `break-${this.clock.now().getTime()}`,
        start: this.clock.now().toISOString(),
        minutes,
        kind: "unplanned",
      });
    else this.doAction({ type: request.type, blockId: request.blockId, minutes });
    this.requestedAction = null;
  }
  endFlight() {
    if (this.runner) {
      this.completedRunner = structuredClone(this.runner);
      this.draft = this.runner.flight;
      this.runner = null;
    }
    this.screen = "end";
    this.save();
  }
  resolveEnd(b: Block, done: boolean) {
    const flight = this.draft;
    const updated = {
      ...flight,
      blocks: flight.blocks.map((x) =>
        x.id === b.id ? { ...x, state: done ? ("done" as const) : ("unconfirmed" as const) } : x,
      ),
    };
    this.draft = updated;
    if (
      done &&
      b.assignmentId &&
      !this.state.finishedWork.some((w) => w.assignmentId === b.assignmentId)
    )
      this.state = {
        ...this.state,
        finishedWork: [
          ...this.state.finishedWork,
          { assignmentId: b.assignmentId, doneAt: this.clock.now().toISOString() },
        ],
      };
    this.state = {
      ...this.state,
      flights: this.state.flights.map((f) => (f.roundId === updated.roundId ? updated : f)),
    };
    if (this.completedRunner) this.completedRunner.flight = structuredClone(updated);
    this.save();
  }
  async loadReport() {
    const flight =
      this.completedRunner ??
      (this.state.flights[0]
        ? createFlightState(
            this.state.flights[0],
            this.state.fixedEvents,
            this.state.assignments,
            this.state.estimates,
            this.clock,
          )
        : null);
    if (!flight?.flight.confirmedAt) {
      this.report = null;
      return;
    }
    try {
      const breakAssignments: Record<string, string> = { ...this.breakAssignments };
      for (const pause of flight.breaks) {
        const block = flight.flight.blocks.find(
          (b) =>
            b.assignmentId &&
            Date.parse(b.start) <= Date.parse(pause.start) &&
            Date.parse(b.end) > Date.parse(pause.start),
        );
        if (block?.assignmentId) breakAssignments[pause.id] = block.assignmentId;
      }
      this.report = await makeReport({ state: this.state, flight, breakAssignments });
    } catch {
      this.report = null;
    }
  }
  async loadSampleEvening() {
    const version = this.sceneVersion;
    try {
      const sample = await sampleEvening();
      if (version !== this.sceneVersion) return;
      this.state = sample.state;
      this.completedRunner = sample.flight;
      this.breakAssignments = sample.breakAssignments;
      await this.loadReport();
      this.save();
    } catch {
      if (version === this.sceneVersion) this.error = "The sample evening could not be opened.";
    }
  }
  nextDay() {
    const p = parts(this.clock.now());
    const next = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + 1))
      .toISOString()
      .slice(0, 10);
    this.clock.set(localInstant(`${next}T15:00`));
    const plan = this.newFlight();
    for (const topic of weakTopics(this.state.topics, this.state.goal?.course)) {
      const review = reviewFor(topic);
      if (review && !plan.blocks.some((b) => b.topic === topic.name)) {
        const start = localInstant(`${next}T15:30`);
        plan.blocks.push(
          reviewBlock(
            review,
            `review-${plan.blocks.length + 1}`,
            iso(
              Date.parse(start) +
                plan.blocks.reduce((n, b) => n + Date.parse(b.end) - Date.parse(b.start), 0),
            ),
          ),
        );
      }
    }
    this.state = { ...this.state, flights: [...this.state.flights, plan] };
    this.screen = "next-day";
    this.clockText = localValue(this.clock.now());
    void this.loadReport();
    void this.loadDates();
    this.save();
  }
  async quiz() {
    const f = { ...this.draft, stopTime: this.clock.now().toISOString() };
    const done = f.blocks
      .filter((b) => b.state === "done" && b.assignmentId)
      .map((b) => b.assignmentId!);
    const offer = await makeQuiz(
      {
        flight: f,
        assignments: this.state.assignments,
        sources: this.state.sources,
        sampleQuestions: this.state.questions,
        finishedAssignmentIds: done,
      },
      async () => [],
      this.clock,
    );
    if (!offer.questions.length) {
      this.message =
        "There is not enough finished work with source text for a quiz. Add notes and try again.";
      return;
    }
    this.attempt = startQuiz(f.roundId, offer.questions);
    this.quizIndex = 0;
    this.screen = "quiz";
    this.save();
  }
  answer(n: number) {
    if (!this.attempt) return;
    this.attempt = answerQuiz(this.attempt, this.quizIndex, n, this.clock);
    if (this.attempt.takenAt) {
      this.state = {
        ...this.state,
        quizAttempts: [...this.state.quizAttempts, this.attempt],
        topics: recordResults(
          this.state.topics,
          this.attempt,
          this.state.sources,
          this.state.assignments,
        ),
      };
      this.screen = "results";
      this.save();
    } else {
      this.quizIndex++;
      this.save();
    }
  }
  skip() {
    this.state = {
      ...this.state,
      quizAttempts: [...this.state.quizAttempts, skipQuiz(this.draft.roundId, this.clock)],
    };
    this.nextDay();
    this.save();
  }
  dispute(id: string) {
    if (!this.attempt) return;
    try {
      const r = reportWrongEverywhere({
        attempt: this.attempt,
        questionId: id,
        topics: this.state.topics,
        flights: this.state.flights,
        sources: this.state.sources,
        assignments: this.state.assignments,
      });
      this.attempt = r.attempt;
      this.state = {
        ...this.state,
        topics: r.topics,
        flights: r.flights,
        quizAttempts: this.state.quizAttempts.map((a) =>
          a.flightId === r.attempt.flightId ? r.attempt : a,
        ),
      };
      this.message = "Question removed from this attempt.";
      this.save();
    } catch {
      this.error = "This question could not be removed safely.";
    }
  }
  updateDate(i: number, date?: string) {
    try {
      this.dates = this.dates.map((x, n) =>
        n === i ? (date ? fixDate(x, date, this.clock) : { ...x, confirmed: true }) : x,
      );
      this.state = { ...this.state, testDates: this.dates };
      this.error = "";
      this.save();
    } catch (e) {
      this.error = e instanceof Error ? e.message : "Enter a valid date.";
    }
  }
  render() {
    return html`<div class="app" data-theme=${isNight(this.screen) ? "night" : "day"}>
      ${topBar(this)}${band(this)}
      <main>
        ${this.message ? html`<aside class="banner" role="status">${this.message}</aside>` : nothing}${this.error ? html`<p role="alert" class="warning">${this.error}</p>` : nothing}
        ${this.screen === "goal" ? goalView(this) : nothing}
        ${this.screen === "estimate" ? estimateView(this) : nothing}
        ${this.screen === "planning" ? planningView(this) : nothing}
        ${this.screen === "flight" ? flightView(this) : nothing}
        ${this.screen === "end" ? endView(this) : nothing}
        ${this.screen === "quiz" ? quizView(this) : nothing}
        ${this.screen === "results" ? resultsView(this) : nothing}
        ${this.screen === "next-day" ? nextDayView(this) : nothing}
        ${this.screen === "review" ? reviewView(this) : nothing} ${controlsView(this)}
      </main>
      ${bottomNav(this)}
    </div>`;
  }
}
customElements.define("talon-app", TalonApp);
