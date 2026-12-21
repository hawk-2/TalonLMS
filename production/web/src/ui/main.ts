import { LitElement, html, nothing } from "lit";
import { styles } from "./styles.ts";
import { screenStyles } from "./views/screens.styles.ts";
import { nightStyles } from "./views/night.styles.ts";
import { dayStyles } from "./views/day.styles.ts";
import { homeworkStyles } from "./views/homework.styles.ts";
import { connectStyles } from "./views/connect.styles.ts";
import "./calendar/index.ts";
import type { CalendarChange, UnplacedBlock } from "./calendar/calendar.ts";
import { openScene, sceneFromLink, type Scene } from "../sample/index.ts";
import { sampleAnnouncements } from "../sample/announcements.ts";
import { sampleEvening } from "../sample/evening.ts";
import { makeReport, type Report } from "../core/report/index.ts";
import { httpRater, prepareTalon, estimateView, recordFinal } from "../core/estimates/index.ts";
import {
  EXTERNAL,
  announcementSources,
  finishWork,
  importHomework,
  openWork,
  planTonight,
  reopenWork,
  schoolClasses,
  startedAlready,
  tonightOnly,
} from "../core/live/index.ts";
import {
  act,
  confirm,
  createFlightState,
  minutesWorked,
  type Action,
  type FlightState,
} from "../core/flight/index.ts";
import {
  answerQuiz,
  dueReviews,
  makeQuiz,
  recordResults,
  reviewFor,
  skipQuiz,
  startQuiz,
  weakTopics,
  reportWrongEverywhere,
  reviewBlock,
} from "../core/learning/index.ts";
import {
  findTestDates,
  fixDate,
  type DateSource,
  type ZonedTestDate,
} from "../core/test-dates/index.ts";
import {
  emptyState,
  readState,
  type Assignment,
  type Block,
  type Flight,
  type QuizAttempt,
  type State,
  type Topic,
} from "../core/records/index.ts";
import { SettableClock, realClock } from "../core/clock/index.ts";
import { zone, iso, parts, localInstant, localValue } from "./time.ts";
import { title } from "./views/shared.ts";
import { controlsView } from "./views/controls.ts";
import { band, bottomNav, isNight, topBar } from "./views/shell.ts";
import {
  askDates,
  askQuestions,
  helperStatus,
  openMode,
  readHomework,
  rememberLinked,
  rememberMode,
  signIn,
  pasteCallback,
  signOut,
  type AccountId,
  type AccountStatus,
  type HelperStatus,
  type Mode,
} from "./live.ts";
import { homeworkView } from "./views/homework.ts";
import { connectView } from "./views/connect.ts";
import { settingsView } from "./views/settings.ts";
import { goalView } from "./views/goal.ts";
import { estimatesView } from "./views/estimate.ts";
import { planningView } from "./views/planning.ts";
import { flightView } from "./views/flight.ts";
import { extensionView } from "./views/extension.ts";
import {
  extensionMessage,
  postToExtension,
  visitStatus,
  type ExtensionVisit,
} from "./extension.ts";
import { endView } from "./views/end.ts";
import { quizView } from "./views/quiz.ts";
import { resultsView } from "./views/results.ts";
import { nextDayView } from "./views/next-day.ts";
import { reviewView } from "./views/review.ts";

export type Screen =
  | "homework"
  | "goal"
  | "estimate"
  | "planning"
  | "flight"
  | "end"
  | "quiz"
  | "results"
  | "next-day"
  | "review";

const LIVE_KEY = "talon-live-ui";
/** Reading the property itself throws when a browser blocks storage. */
const storage = (kind: "localStorage" | "sessionStorage" = "localStorage") => {
  try {
    return globalThis[kind];
  } catch {
    return undefined;
  }
};

export class TalonApp extends LitElement {
  static styles = [styles, screenStyles, nightStyles, dayStyles, homeworkStyles, connectStyles];
  static properties = {
    state: { state: true },
    screen: { state: true },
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
    helper: { state: true },
    helperChecked: { state: true },
    panel: { state: true },
    linking: { state: true },
    syncing: { state: true },
    tonight: { state: true },
    busy: { state: true },
    adjusting: { state: true },
    newClass: { state: true },
    extensionVisit: { state: true },
    extensionUndo: { state: true },
  };
  declare helper: HelperStatus | null;
  declare helperChecked: boolean;
  /** Shown over the current screen, which is kept as it was. */
  declare panel: "" | "connect" | "settings";
  /** A sign-in or sign-out request is on its way to the helper. */
  declare linking: boolean;
  declare syncing: boolean;
  /** Live only: the assignments picked for tonight, in the order they were picked. */
  declare tonight: string[];
  /** What Talon is waiting for, shown in place of the buttons that would start it twice. */
  declare busy: string;
  /** The assignment whose slider is open on the time screen. */
  declare adjusting: string;
  /** Adding work for a class that isn't in the list yet. */
  declare newClass: boolean;
  /** Homework already ticked or unticked tonight, so Talon doesn't tick it again. */
  decided: string[] = [];
  private rating = new Set<string>();
  mode: Mode = "live";
  syncedAt = "";
  undated = 0;
  announcements: DateSource[] = [];
  /** Live only: the classes the school listed at the last read. */
  schoolClasses: string[] = [];
  /** Set when the class question interrupted planning, which then carries on. */
  planNext = false;
  watching?: ReturnType<typeof setTimeout>;
  declare state: State;
  declare screen: Screen;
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
  declare extensionVisit: ExtensionVisit | null;
  declare extensionUndo: {
    runner: FlightState;
    flights: Flight[];
    breakAssignments: Record<string, string>;
  } | null;
  private lastBlock = "";
  private seenVisits = new Set<string>();
  constructor() {
    super();
    this.helper = null;
    this.helperChecked = false;
    this.syncing = false;
    this.tonight = [];
    this.busy = "";
    this.adjusting = "";
    this.newClass = false;
    this.extensionVisit = null;
    this.extensionUndo = null;
    this.panel = "";
    this.linking = false;
    const { mode, begun } = openMode(location.href, storage(), storage("sessionStorage"));
    this.mode = mode;
    const scene = sceneFromLink(location.href) ?? "planning";
    const sample = openScene(scene);
    this.clock = sample.clock;
    this.state = sample.state;
    this.report = null;
    this.requestedAction = null;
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
    if (this.live) {
      this.openLive(begun);
      return;
    }
    if (scene === "next-day") void this.loadSampleEvening();
    if (!sceneFromLink(location.href)) {
      void this.leaveMockData();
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
  get live() {
    return this.mode === "live";
  }
  /** The work this plan covers: all of it in the demo, tonight's picks in live mode. */
  get work(): Assignment[] {
    return this.live ? tonightOnly(this.state, this.tonight).assignments : this.state.assignments;
  }
  /** The school's classes, and any the student typed with their own work. */
  get classes(): string[] {
    const own = this.state.assignments
      .filter((a) => a.source !== "school" && a.course !== EXTERNAL)
      .map((a) => a.course);
    return [...new Set([...this.schoolClasses, ...own])];
  }
  get goalSettled() {
    const goal = this.state.goal;
    // Ticking none is an answer too.
    return !!goal && (!goal.courses.length || goal.courses.some((c) => this.classes.includes(c)));
  }
  get planned() {
    return this.live ? tonightOnly(this.state, this.tonight) : this.state;
  }
  get reviewTopic(): Topic | undefined {
    if (this.live) return weakTopics(this.state.topics, this.state.goal?.courses)[0];
    return this.state.topics.find((t) => t.name === "titration") ?? this.state.topics[0];
  }
  get linkedAccounts(): AccountStatus[] {
    return this.helper?.accounts.filter((a) => a.linked) ?? [];
  }
  openLive(begun: boolean) {
    this.clock = new SettableClock(realClock.now(), realClock, 1);
    this.state = emptyState();
    this.runner = null;
    this.draft = this.newFlight();
    this.screen = "homework";
    const saved = this.restoreLive();
    if (!begun || !saved) this.panel = "connect";
    void this.connect();
    void this.loadDates();
  }
  /** False when this browser has no plans yet. */
  restoreLive(): boolean {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(LIVE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || !saved.state || !saved.draft) throw new Error("unreadable");
      this.state = readState(saved.state);
      this.screen = saved.screen;
      this.draft = saved.draft;
      this.unplaced = saved.unplaced;
      this.runner = saved.runner;
      this.completedRunner = saved.completedRunner;
      this.breakAssignments = saved.breakAssignments ?? {};
      this.attempt = saved.attempt;
      this.quizIndex = saved.quizIndex;
      this.tonight = saved.tonight ?? [];
      this.decided = saved.decided ?? [];
      this.announcements = saved.announcements ?? [];
      this.schoolClasses = saved.schoolClasses ?? [];
      if (this.screen === "goal" && !this.classes.length) this.screen = "homework";
      this.syncedAt = saved.syncedAt ?? "";
      this.undated = saved.undated ?? 0;
      this.clockText = localValue(this.clock.now());
      if (this.screen === "next-day") void this.loadReport();
      this.dropOldPlan();
      this.pickToday();
    } catch {
      this.message = "Your saved plans couldn't be opened, so Talon started fresh and kept a copy.";
      try {
        if (raw) localStorage.setItem(`${LIVE_KEY}-unreadable`, raw);
      } catch {
        /* The message still says what happened. */
      }
    }
    return true;
  }
  /** A plan that was never confirmed ends with its night. */
  dropOldPlan() {
    if (this.runner || !["homework", "estimate", "planning"].includes(this.screen)) return;
    if (this.clock.now().getTime() < Date.parse(this.draft.stopTime)) return;
    this.draft = this.newFlight();
    this.unplaced = [];
    this.tonight = [];
    this.decided = [];
    this.screen = "homework";
    this.pickToday();
    this.save();
  }
  async connect() {
    await this.checkHelper();
    void this.rateWork();
    this.helperChecked = true;
    if (this.signingIn) this.watchSignIn();
    if (!this.linkedAccounts.length) return;
    // Linked in another browser or on an earlier day: there's nothing left to ask.
    if (this.panel === "connect" && !this.signingIn) this.panel = "";
    rememberMode("live");
    await this.sync();
  }
  async checkHelper() {
    const next = await helperStatus();
    if (next) {
      this.helper = next;
      rememberLinked(this.linkedAccounts.length > 0);
    } else if (this.helper) this.helperStopped();
  }
  /** Keeps what was linked, so a helper that's away for a moment doesn't open up mock data. */
  helperStopped() {
    this.error = "Talon's helper stopped. Start it again on this computer.";
    if (this.helper)
      this.helper = {
        ...this.helper,
        accounts: this.helper.accounts.map((a) => ({ ...a, signIn: { state: "idle" as const } })),
      };
  }
  /** Mock data never stays open over a linked school. */
  async leaveMockData() {
    const helper = await helperStatus();
    if (helper?.accounts.some((a) => a.linked)) this.switchTo("live");
  }
  get signingIn() {
    return !!this.helper?.accounts.some((a) => ["waiting", "finishing"].includes(a.signIn.state));
  }
  openSettings() {
    this.panel = "settings";
    if (this.live) void this.checkHelper().then(() => (this.helperChecked = true));
    scrollTo(0, 0);
  }
  openConnect() {
    this.error = "";
    this.panel = "connect";
    scrollTo(0, 0);
  }
  closePanel() {
    this.panel = "";
    this.error = "";
    // Turned mock data off or signed out, then pressed Done: the student's own homework is next.
    if (this.live) rememberMode("live");
    this.save();
    scrollTo(0, 0);
  }
  /** Leaves the linking screen for the student's own homework. */
  enter() {
    this.closePanel();
    if (this.linkedAccounts.length) void this.sync();
  }
  /** Opens the other set of data from a clean start. Each keeps its own saved plans. */
  switchTo(mode: Mode | "connect") {
    const kept = rememberMode(mode);
    location.assign(location.pathname + (!kept && mode === "demo" ? "?mode=demo" : ""));
  }
  async paste(e: SubmitEvent) {
    e.preventDefault();
    const callback = String(new FormData(e.target as HTMLFormElement).get("callback") ?? "").trim();
    await this.change(() => pasteCallback(callback));
  }
  async link(e: SubmitEvent, account: AccountId) {
    e.preventDefault();
    const username = String(new FormData(e.target as HTMLFormElement).get("username") ?? "").trim();
    await this.change(() =>
      signIn(account, username, e.submitter?.getAttribute("value") === "manual"),
    );
    if (this.signingIn) this.watchSignIn();
  }
  async unlink(account: AccountId) {
    await this.change(() => signOut(account));
    // Signed out everywhere, so the next visit starts at the linking screen.
    if (this.helper && !this.linkedAccounts.length && !this.signingIn) rememberMode("connect");
  }
  async change(request: () => Promise<HelperStatus>) {
    if (this.linking) return;
    this.linking = true;
    this.error = "";
    try {
      this.helper = await request();
      rememberLinked(this.linkedAccounts.length > 0);
    } catch (error) {
      this.error = error instanceof Error ? error.message : "That didn't go through. Try again.";
    } finally {
      this.linking = false;
    }
  }
  watchSignIn() {
    clearTimeout(this.watching);
    this.watching = setTimeout(async () => {
      const next = await helperStatus();
      if (!next) return this.helperStopped();
      this.helper = next;
      rememberLinked(this.linkedAccounts.length > 0);
      if (this.signingIn) this.watchSignIn();
    }, 1000);
  }
  async sync() {
    if (this.syncing) return;
    this.syncing = true;
    this.error = "";
    try {
      const school = await readHomework();
      const now = this.clock.now();
      const result = importHomework(this.state, school, now, localInstant);
      this.state = result.state;
      this.undated = result.undated;
      this.announcements = announcementSources(school, now);
      this.syncedAt = now.toISOString();
      const classes = schoolClasses(school);
      const complete = school.sources.every((s) => s.ok);
      this.pickToday();
      // A read that missed a source can add classes. Only a complete one can take any away.
      this.schoolClasses = complete ? classes : [...new Set([...this.schoolClasses, ...classes])];
      if (complete && this.screen === "homework" && this.classes.length && !this.goalSettled)
        this.screen = "goal";
      const failed = school.sources.filter((s) => !s.ok);
      if (failed.length) {
        this.error = failed
          .map((s) => s.message ?? `${s.name} couldn't be read. Try Refresh.`)
          .join(" ");
        await this.checkHelper();
      }
      this.save();
      void this.loadDates();
    } catch (error) {
      this.error = error instanceof Error ? error.message : "Your homework didn't load.";
      await this.checkHelper();
    } finally {
      this.syncing = false;
    }
  }
  /** Ticks homework due today. Each is ticked once, so unticking it sticks. */
  pickToday() {
    if (!this.live || (this.screen !== "homework" && (this.screen !== "goal" || this.planNext)))
      return;
    const now = this.clock.now();
    const day = (d: Date) => localValue(d).slice(0, 10);
    const due = openWork(this.state, now)
      .filter((a) => day(new Date(a.dueAt)) === day(now) && !this.decided.includes(a.id))
      .map((a) => a.id);
    this.tonight = [...new Set([...this.tonight, ...due])];
    this.decided = [...this.decided, ...due];
  }
  choose(id: string, on: boolean) {
    this.tonight = this.tonight.filter((x) => x !== id);
    if (on) this.tonight = [...this.tonight, id];
    this.decided = [...new Set([...this.decided, id])];
    this.save();
  }
  chooseAll(on: boolean) {
    const open = openWork(this.state, this.clock.now()).map((a) => a.id);
    this.tonight = on ? [...new Set([...this.tonight, ...open])] : [];
    this.decided = [...new Set([...this.decided, ...open])];
    this.save();
  }
  addWork(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const field = (name: string) => String(new FormData(form).get(name) ?? "").trim();
    try {
      const dueAt = localInstant(field("due"));
      const course = this.newClass ? field("new-class") : field("course");
      if (!field("title") || !course) throw new RangeError("Enter a title and a class.");
      if (Date.parse(dueAt) <= this.clock.now().getTime())
        throw new RangeError("That due time has passed. Pick a later one.");
      const id = `own-${crypto.randomUUID()}`;
      this.state = {
        ...this.state,
        assignments: [
          ...this.state.assignments,
          {
            id,
            title: field("title"),
            course,
            type: "Homework",
            dueAt,
            instructions: field("instructions") || "No instructions added.",
            schoolStatus: "open",
            source: "own",
          },
        ],
      };
      this.tonight = [...this.tonight, id];
      this.decided = [...this.decided, id];
      this.newClass = false;
      this.error = "";
      form.reset();
      this.save();
    } catch (error) {
      this.error = error instanceof Error ? error.message : "That work wasn't added.";
    }
  }
  addEvent(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const data = new FormData(form);
    try {
      const start = localInstant(String(data.get("start")));
      const minutes = Number(data.get("minutes"));
      const name = String(data.get("title")).trim();
      if (!name || !Number.isInteger(minutes) || minutes < 5 || minutes > 600)
        throw new RangeError("Enter a name and a whole number of minutes from 5 to 600.");
      this.state = {
        ...this.state,
        fixedEvents: [
          ...this.state.fixedEvents,
          {
            id: `busy-${crypto.randomUUID()}`,
            title: name,
            start,
            end: iso(Date.parse(start) + minutes * 60_000),
          },
        ],
      };
      this.error = "";
      form.reset();
      this.save();
    } catch (error) {
      this.error = error instanceof Error ? error.message : "That busy time wasn't added.";
    }
  }
  removeEvent(id: string) {
    this.state = {
      ...this.state,
      fixedEvents: this.state.fixedEvents.filter((x) => x.id !== id),
    };
    this.save();
  }
  finishElsewhere(id: string) {
    this.state = finishWork(this.state, id, this.clock.now());
    this.tonight = this.tonight.filter((x) => x !== id);
    this.save();
  }
  putBack(id: string) {
    this.state = reopenWork(this.state, id);
    this.save();
  }
  startPlanning() {
    const open = new Set(openWork(this.state, this.clock.now()).map((a) => a.id));
    this.tonight = this.tonight.filter((id) => open.has(id));
    if (!this.tonight.length) return;
    this.planNext = !!this.classes.length && !this.goalSettled;
    this.error = "";
    this.message = "";
    this.screen = this.planNext ? "goal" : "estimate";
    this.save();
    scrollTo(0, 0);
    void this.rateWork();
  }
  /** Back to the homework list for another Flight, once a report has been read. */
  newEvening() {
    this.completedRunner = null;
    this.breakAssignments = {};
    this.attempt = null;
    this.report = null;
    this.tonight = [];
    this.decided = [];
    this.unplaced = [];
    this.draft = this.newFlight();
    this.message = "";
    this.error = "";
    this.screen = "homework";
    this.pickToday();
    this.save();
    if (this.linkedAccounts.length) void this.sync();
  }
  addNotes(e: SubmitEvent, assignmentId: string) {
    e.preventDefault();
    const text = String(new FormData(e.target as HTMLFormElement).get("notes")).trim();
    if (!text) return;
    const id = `notes:${assignmentId}`;
    this.state = {
      ...this.state,
      sources: [
        ...this.state.sources.filter((s) => s.id !== id),
        { id, assignmentId, kind: "pasted", text },
      ],
    };
    this.message = "Notes saved.";
    this.save();
  }
  /** Tonight's minutes on one assignment, across every block it had. */
  workedOn(runner: FlightState | null, assignmentId: string): number {
    return (runner?.flight.blocks ?? [])
      .filter((b) => b.assignmentId === assignmentId)
      .reduce((n, b) => n + minutesWorked(runner!, b.id), 0);
  }
  /** Another tab saved newer plans: take them, so the two don't overwrite each other. */
  onStorage = (e: StorageEvent) => {
    if (this.live && e.key === LIVE_KEY && e.newValue) {
      this.extensionUndo = null;
      this.restoreLive();
    }
    if (this.extensionVisit && e.key === this.visitKey(this.extensionVisit.id) && e.newValue)
      this.extensionVisit = null;
  };
  connectedCallback() {
    super.connectedCallback();
    this.timer = setInterval(() => this.tick(), 1000);
    window.addEventListener("storage", this.onStorage);
    window.addEventListener("message", this.onExtensionMessage);
    this.publishExtensionBlock(true);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("storage", this.onStorage);
    window.removeEventListener("message", this.onExtensionMessage);
    clearTimeout(this.watching);
    if (this.timer) clearInterval(this.timer);
  }
  protected updated() {
    this.publishExtensionBlock();
    const visit = this.extensionVisit;
    if (!visit) return;
    const status = visitStatus(visit, this.runner, this.clock.now().getTime());
    if (status === "overlap") this.markVisitSeen(visit.id);
    else if (status === "ignore") this.extensionVisit = null;
  }
  /** The extension works in real time. Mock data has its own clock. */
  private clockOffset() {
    return this.clock.now().getTime() - realClock.now().getTime();
  }
  private publishExtensionBlock(force = false) {
    const now = this.clock.now().getTime();
    const runner = this.screen === "flight" ? this.runner : null;
    const pause = runner?.breaks.some((b) => Date.parse(b.start) <= now && now < Date.parse(b.end));
    const running = !pause
      ? runner?.flight.blocks.find(
          (b) => b.state === "running" && Date.parse(b.start) <= now && now < Date.parse(b.end),
        )
      : undefined;
    const block = running
      ? {
          id: running.id,
          title: title(running, this.state.assignments),
          end: Date.parse(running.end) - this.clockOffset(),
        }
      : null;
    // A paused mock clock drifts from real time, so this repeats once a minute at most.
    const signature = running
      ? `${running.id} ${running.end} ${block?.title} ${Math.round(this.clockOffset() / 60_000)}`
      : "none";
    if (force || signature !== this.lastBlock) {
      this.lastBlock = signature;
      postToExtension({ type: "block", block });
    }
  }
  private visitKey(id: string) {
    return `talon-extension-seen:${id}`;
  }
  private hasSeenVisit(id: string) {
    if (this.seenVisits.has(id)) return true;
    try {
      return storage()?.getItem(this.visitKey(id)) === "1";
    } catch {
      return false;
    }
  }
  private markVisitSeen(id: string) {
    this.seenVisits.add(id);
    try {
      storage()?.setItem(this.visitKey(id), "1");
    } catch {
      // The current tab still remembers the visit.
    }
    if (this.extensionVisit?.id === id) this.extensionVisit = null;
    postToExtension({ type: "visit-seen", id });
  }
  private onExtensionMessage = (event: MessageEvent<unknown>) => {
    const message = extensionMessage(event, window, location.origin);
    if (!message) return;
    if (message.type === "hello") return this.publishExtensionBlock(true);
    const visit = { ...message.visit, start: message.visit.start + this.clockOffset() };
    if (this.hasSeenVisit(visit.id)) return this.markVisitSeen(visit.id);
    if (this.screen !== "flight") return;
    const status = visitStatus(visit, this.runner, this.clock.now().getTime());
    if (status === "overlap") this.markVisitSeen(visit.id);
    if (status === "offer" && !this.extensionVisit) this.extensionVisit = visit;
  };
  dismissExtensionVisit() {
    if (this.extensionVisit) this.markVisitSeen(this.extensionVisit.id);
  }
  readjustExtensionVisit() {
    const visit = this.extensionVisit;
    const runner = this.runner;
    if (!visit || !runner || this.screen !== "flight") return;
    if (this.hasSeenVisit(visit.id)) return this.dismissExtensionVisit();
    const status = visitStatus(visit, runner, this.clock.now().getTime());
    if (status === "overlap") return this.dismissExtensionVisit();
    if (status !== "offer") return;
    const previous = {
      runner,
      flights: this.state.flights,
      breakAssignments: this.breakAssignments,
    };
    const assignment = runner.flight.blocks.find((b) => b.id === visit.blockId)?.assignmentId;
    this.doAction(
      {
        type: "break",
        id: `extension-${visit.id}`,
        start: iso(visit.start),
        minutes: visit.minutes,
        kind: "unplanned",
      },
      assignment,
    );
    if (this.runner === runner) return;
    this.extensionUndo = previous;
    this.markVisitSeen(visit.id);
    if (this.message === "Plan updated.") this.message = "";
  }
  undoExtensionVisit() {
    const previous = this.extensionUndo;
    if (!previous) return;
    this.runner = previous.runner;
    this.state = { ...this.state, flights: previous.flights };
    this.breakAssignments = previous.breakAssignments;
    this.message = "";
    this.save();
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
    const nights = this.state.flights.filter((f) => f.roundId.startsWith(`night-${day}`)).length;
    const roundId = this.live ? `night-${day}${nights ? `-${nights + 1}` : ""}` : `sample-${day}`;
    return { roundId, stopTime: end, blocks: [], breaks: [] };
  }
  opening(): string {
    const end = Date.parse(this.draft.stopTime);
    const p = parts(new Date(end - 12 * 60 * 60_000));
    const opens = localInstant(`${p.year}-${p.month}-${p.day}T14:00`);
    if (!this.live) return opens;
    // Hours that have passed can't be planned. Blocks already placed keep their place in view.
    const hour = 60 * 60_000;
    const current = Math.floor(this.clock.now().getTime() / hour) * hour;
    const from = Math.min(
      current,
      ...this.draft.blocks.map((b) => Date.parse(b.start)),
      end - hour,
    );
    return iso(Math.max(Date.parse(opens), Math.floor(from / hour) * hour));
  }
  async loadDates() {
    const existing = this.state.testDates.filter(
      (date): date is ZonedTestDate => typeof date.timeZone === "string",
    );
    if (!this.live) {
      this.dates = await findTestDates(sampleAnnouncements, this.clock, zone, undefined, existing);
      return;
    }
    this.dates = await findTestDates(
      this.announcements,
      this.clock,
      zone,
      this.helper?.ai ? askDates : undefined,
      existing,
    );
  }
  save() {
    this.extensionUndo = null;
    try {
      localStorage.setItem(
        this.live ? LIVE_KEY : "talon-sample-ui",
        JSON.stringify({
          version: 1,
          ...(this.live
            ? {
                tonight: this.tonight,
                decided: this.decided,
                announcements: this.announcements,
                schoolClasses: this.schoolClasses,
                syncedAt: this.syncedAt,
                undated: this.undated,
              }
            : {}),
          state: this.state,
          screen: this.screen,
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
    if (this.live) this.dropOldPlan();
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
        courses: f.getAll("courses").map(String),
        difficulty: String(f.get("difficulty") ?? "").trim(),
      },
    };
    this.screen = this.live && !this.planNext ? "homework" : "estimate";
    this.planNext = false;
    this.save();
    scrollTo(0, 0);
    void this.rateWork();
  }
  /** Works out Talon's number for any of tonight's work that doesn't have one, a few at a time. */
  async rateWork() {
    if (this.screen !== "estimate") return;
    const rater =
      this.live && this.helper?.ai ? httpRater(fetch.bind(globalThis), "/estimate") : undefined;
    const waiting = this.work.filter(
      (a) => !estimateView(this.state, a.id).talon && !this.rating.has(a.id),
    );
    for (const a of waiting) this.rating.add(a.id);
    const rateNext = async () => {
      for (let a = waiting.shift(); a; a = waiting.shift()) {
        const { id } = a;
        const rated = await prepareTalon(this.state, a, rater, () => this.clock.now());
        this.rating.delete(id);
        const estimate = rated.estimates.find((x) => x.assignmentId === id);
        // Only this estimate: the rest may have changed in the meantime.
        if (estimate)
          this.state = {
            ...this.state,
            estimates: [...this.state.estimates.filter((x) => x.assignmentId !== id), estimate],
          };
      }
    };
    await Promise.all([rateNext(), rateNext(), rateNext(), rateNext()]);
    this.save();
  }
  /** Tonight's minutes for one assignment: the student's number, or Talon's until they change it. */
  minutesFor(id: string): number | undefined {
    const view = estimateView(this.state, id);
    return view.finalMinutes ?? view.talon?.shownMinutes;
  }
  /** Changes the time, along with any block already made for it. The caller saves. */
  setMinutes(id: string, minutes: number) {
    this.state = recordFinal(this.state, id, minutes, this.clock.now());
    this.unplaced = this.unplaced.map((u) => (u.block.assignmentId === id ? { ...u, minutes } : u));
    const stop = Date.parse(this.draft.stopTime);
    this.draft = {
      ...this.draft,
      blocks: this.draft.blocks
        .map((b) =>
          b.assignmentId === id ? { ...b, end: iso(Date.parse(b.start) + minutes * 60_000) } : b,
        )
        // A block that no longer fits before the stop time goes back to the list.
        .filter((b) => b.assignmentId !== id || Date.parse(b.end) <= stop),
    };
  }
  finishEstimates() {
    for (const a of this.work) {
      const view = estimateView(this.state, a.id);
      if (!view.talon) return;
      if (view.finalMinutes === undefined)
        this.state = recordFinal(this.state, a.id, view.talon.shownMinutes, this.clock.now());
    }
    this.preparePlan();
    this.adjusting = "";
    this.error = "";
    this.screen = "planning";
    this.save();
    scrollTo(0, 0);
  }
  /** One step back while planning. Everything entered so far stays. */
  back() {
    if (this.screen === "planning") this.screen = "estimate";
    else if (this.screen === "estimate") this.screen = this.live ? "homework" : "goal";
    else if (this.screen === "goal") this.screen = "homework";
    this.planNext = false;
    this.adjusting = "";
    this.error = "";
    this.message = "";
    this.save();
    scrollTo(0, 0);
  }
  preparePlan() {
    const { kept, missing } = planTonight(
      this.draft.blocks,
      this.work.map((a) => a.id),
    );
    this.draft = { ...this.draft, blocks: kept };
    const start = this.opening();
    const waiting = new Map(this.unplaced.map((u) => [u.block.assignmentId, u.minutes]));
    const reviews = this.live
      ? dueReviews(this.state.topics, this.clock, this.state.goal?.courses)
          .filter((r) => !kept.some((b) => b.topic === r.topic.name))
          .map((r, i) => ({
            block: reviewBlock(r, `review-${this.draft.roundId}-${i + 1}`, start),
            minutes: r.minutes,
          }))
      : [];
    this.unplaced = [
      ...missing.map((id) => ({
        block: {
          id: `block-${id}`,
          kind: "homework" as const,
          assignmentId: id,
          start,
          end: iso(Date.parse(start) + 5 * 60000),
          locked: false,
          state: "planned" as const,
        },
        minutes: waiting.get(id) ?? this.minutesFor(id) ?? 40,
      })),
      ...reviews,
    ];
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
    const past = this.live ? startedAlready(this.draft.blocks, this.clock.now()) : undefined;
    if (past) {
      this.error = `${title(past, this.state.assignments)} starts at a time that has passed. Move it later.`;
      return;
    }
    const initial = createFlightState(
      this.draft,
      this.state.fixedEvents,
      this.planned.assignments,
      this.planned.estimates,
      this.clock,
    );
    const result = confirm(initial, this.clock);
    if (
      !result.confirmed ||
      result.problems.some(
        (p) =>
          p.kind === "fixed-event" ||
          (p.kind === "deadline" && !this.lateAlready(p.assignmentId)) ||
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
  /** Late work can still be planned: no time tonight would meet its due time. */
  lateAlready(assignmentId: string) {
    const due = this.state.assignments.find((a) => a.id === assignmentId)?.dueAt;
    return this.live && Date.parse(due ?? "") <= this.clock.now().getTime();
  }
  doAction(action: Action, breakAssignment?: string) {
    if (!this.runner) return;
    try {
      const interrupted =
        action.type === "break"
          ? (breakAssignment ??
            this.runner.flight.blocks.find((b) => b.state === "running")?.assignmentId)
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
        if (this.live && b?.assignmentId)
          this.state = finishWork(
            this.state,
            b.assignmentId,
            this.clock.now(),
            this.workedOn(r.state, b.assignmentId),
          );
        else if (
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
    if (this.live && done && b.assignmentId)
      this.state = finishWork(
        this.state,
        b.assignmentId,
        this.clock.now(),
        this.workedOn(this.completedRunner, b.assignmentId),
      );
    else if (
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
    if (this.live) {
      this.screen = "next-day";
      void this.loadReport();
      this.save();
      return;
    }
    const p = parts(this.clock.now());
    const next = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + 1))
      .toISOString()
      .slice(0, 10);
    this.clock.set(localInstant(`${next}T15:00`));
    const plan = this.newFlight();
    for (const topic of weakTopics(this.state.topics, this.state.goal?.courses)) {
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
    if (this.busy) return;
    if (this.live) {
      if (!this.helper?.ai) {
        this.message = "Quizzes need a model key, and this copy of Talon doesn't have one yet.";
        return;
      }
      this.busy = "Writing your quiz. This can take a minute.";
      this.message = "";
    }
    const offer = await makeQuiz(
      {
        flight: f,
        assignments: this.state.assignments,
        sources: this.state.sources,
        sampleQuestions: this.state.questions,
        finishedAssignmentIds: done,
      },
      this.live ? askQuestions : async () => [],
      this.clock,
    );
    this.busy = "";
    if (this.live) {
      const add = <T extends { id: string }>(old: T[], more: T[]) => [
        ...old.filter((x) => !more.some((y) => y.id === x.id)),
        ...more,
      ];
      this.state = {
        ...this.state,
        sources: add(this.state.sources, offer.sources),
        questions: add(this.state.questions, offer.questions),
      };
    }
    if (!offer.questions.length) {
      this.message =
        this.live && offer.sources.length
          ? "Talon couldn't write a quiz this time. Try again or skip it."
          : "There is not enough finished work with source text for a quiz. Add notes and try again.";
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
    return html`<div
      class="app"
      data-theme=${!this.panel && isNight(this.screen) ? "night" : "day"}
    >
      ${topBar(this)}${band(this)}
      <main>
        ${this.message ? html`<aside class="banner" role="status">${this.message}</aside>` : nothing}${this.error ? html`<p role="alert" class="warning">${this.error}</p>` : nothing}
        ${this.panel === "connect" ? connectView(this) : this.panel === "settings" ? settingsView(this) : this.screenView()}
        ${this.live || this.panel ? nothing : controlsView(this)}
      </main>
      ${bottomNav(this)}
    </div>`;
  }
  screenView() {
    return html`${this.screen === "homework" ? homeworkView(this) : nothing}
    ${this.screen === "goal" ? goalView(this) : nothing}
    ${this.screen === "estimate" ? estimatesView(this) : nothing}
    ${this.screen === "planning" ? planningView(this) : nothing}
    ${this.screen === "flight" ? html`${extensionView(this)}${flightView(this)}` : nothing}
    ${this.screen === "end" ? endView(this) : nothing}
    ${this.screen === "quiz" ? quizView(this) : nothing}
    ${this.screen === "results" ? resultsView(this) : nothing}
    ${this.screen === "next-day" ? nextDayView(this) : nothing}
    ${this.screen === "review" ? reviewView(this) : nothing}`;
  }
}
customElements.define("talon-app", TalonApp);
