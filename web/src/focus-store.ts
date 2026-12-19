import {
  DEFAULT_DIFFICULTY,
  DEFAULT_GROUP,
  MAX_NAME_LENGTH,
  MAX_SESSIONS,
  CLOCK_MS,
  newInstallId,
  newId,
  usedOn,
  partStarted,
  validSplits,
  buildPlan,
  ratingsNeeded,
  finishSession,
  makeMorningReport,
  fillMorningReport,
  acceptMorningSuggestion,
  localDate,
  localTime,
  type DailyReport,
  type PendingPost,
  type PendingSuggestion,
  type PlanOverride,
} from "../../mobile/src/data/evening.ts";
import {
  estimateDifficulty,
  fetchExtensionUnlocks,
  getLeaderboard,
  parsePlanEvent,
  postSession,
  postReport,
  postSuggestion,
  putProfile,
  setCurrentSession,
  type FocusApiConfig,
} from "../../mobile/src/data/focus-api.ts";
import { completedPoints, planningMinutes, sessionResult } from "../../mobile/src/data/focus-formulas.ts";
import {
  addUnlock,
  mergeExtensionUnlocks,
  pauseSession,
  resumeSession,
  startSession,
} from "../../mobile/src/data/focus-session.ts";
import {
  DAILY_ALLOWANCE_MINUTES,
  MIN_PARTS,
  MAX_PARTS,
  RATING_VERSION,
  type DifficultyEstimate,
  type EndReason,
  type FocusSession,
  type Leaderboard,
  type PlannerState,
  type SessionPart,
} from "../../mobile/src/data/focus-types.ts";
import {
  applyPlanEvent,
  DEFAULT_PLAN_SETTINGS,
  initialPlannerState,
} from "../../mobile/src/data/plan-engine.ts";
import { lastClosedRound, nextRound, roundAt } from "../../mobile/src/data/rounds.ts";
import { DEFAULT_PLACES } from "../../mobile/src/data/travel.ts";
import type { Assignment, StudyBlock } from "../../mobile/src/data/types.ts";

export type FocusAccount = { key: string; gateway: string; teamCode: string; fetch?: typeof fetch };
type Saved = {
  installId: string;
  displayName: string;
  /** A saved name the gateway hasn't accepted yet. */
  profilePending: string | null;
  group: string;
  sessions: FocusSession[];
  currentId: string | null;
  planner: PlannerState;
  difficulty: Record<string, DifficultyEstimate>;
  pending: PendingPost[];
  splits: Record<string, number>;
  blocks: StudyBlock[];
  reports: Record<string, DailyReport>;
  suggestionPending: PendingSuggestion[];
  overrides: Record<string, PlanOverride>;
  bedtimeMigrated: boolean;
};
/** A little under a minute, so the check on every second clock tick never falls short by a few milliseconds. */
const BOARD_MS = 2 * CLOCK_MS - 5_000;
const emptyPlaces = {
  ...DEFAULT_PLACES,
  schoolEnd: { mon: null, tue: null, wed: null, thu: null, fri: null },
};
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
function fresh(): Saved {
  const installId = newInstallId();
  return {
    installId,
    displayName: `Student ${installId.slice(0, 4)}`,
    profilePending: null,
    group: DEFAULT_GROUP,
    sessions: [],
    currentId: null,
    planner: {
      ...initialPlannerState,
      settings: { ...initialPlannerState.settings },
      protectedBlocks: [],
      skipped: [],
    },
    difficulty: {},
    pending: [],
    splits: {},
    blocks: [],
    reports: {},
    suggestionPending: [],
    overrides: {},
    bedtimeMigrated: true,
  };
}
function restore(text: string | null): Saved {
  const base = fresh();
  try {
    const old: unknown = text ? JSON.parse(text) : null;
    if (!object(old)) return base;
    const sessions = Array.isArray(old.sessions)
      ? old.sessions
          .filter(
            (s): s is FocusSession =>
              object(s) &&
              typeof s.id === "string" &&
              typeof s.assignmentId === "string" &&
              typeof s.title === "string" &&
              typeof s.course === "string" &&
              typeof s.difficulty === "number" &&
              typeof s.startedAt === "number" &&
              Array.isArray(s.unlocks),
          )
          .map((s) => ({
            ...s,
            unlocks: s.unlocks.filter(
              (u) =>
                object(u) &&
                typeof u.id === "string" &&
                typeof u.minutes === "number" &&
                Number.isFinite(u.minutes) &&
                typeof u.startedAt === "number" &&
                ["talon", "screen-time", "extension"].includes(String(u.source)),
            ),
            pauses: Array.isArray(s.pauses)
              ? s.pauses.filter(
                  (p) =>
                    object(p) &&
                    typeof p.startedAt === "number" &&
                    (p.endedAt === undefined || typeof p.endedAt === "number"),
                )
              : [],
          }))
          .slice(-MAX_SESSIONS)
      : [];
    const planner = object(old.planner) ? old.planner : {};
    const settings = object(planner.settings) ? planner.settings : {};
    const safeSettings = { ...DEFAULT_PLAN_SETTINGS };
    for (const key of Object.keys(safeSettings) as (keyof typeof safeSettings)[]) {
      const value = settings[key];
      if (typeof value === typeof safeSettings[key]) Object.assign(safeSettings, { [key]: value });
    }
    if (!old.bedtimeMigrated && safeSettings.bedtime === "22:30")
      safeSettings.bedtime = DEFAULT_PLAN_SETTINGS.bedtime;
    const displayName =
      typeof old.displayName === "string" && old.displayName.trim() ? old.displayName : base.displayName;
    const profilePending =
      typeof old.profilePending === "string" && old.profilePending.trim()
        ? old.profilePending.trim().slice(0, MAX_NAME_LENGTH)
        : old.profilePending === undefined &&
            typeof old.displayName === "string" &&
            old.displayName.trim()
          ? displayName.trim().slice(0, MAX_NAME_LENGTH)
          : null;
    return {
      ...base,
      installId: typeof old.installId === "string" && old.installId ? old.installId : base.installId,
      displayName,
      profilePending,
      group: typeof old.group === "string" && old.group ? old.group : base.group,
      sessions,
      currentId:
        typeof old.currentId === "string" &&
        sessions.some((s) => s.id === old.currentId && s.endedAt === undefined)
          ? old.currentId
          : null,
      planner: {
        settings: safeSettings,
        protectedBlocks: Array.isArray(planner.protectedBlocks)
          ? planner.protectedBlocks.filter(
              (b) =>
                object(b) && ["id", "date", "start", "end", "label"].every((k) => typeof b[k] === "string"),
            )
          : [],
        skipped: Array.isArray(planner.skipped)
          ? planner.skipped.filter((x): x is string => typeof x === "string")
          : [],
      },
      difficulty: object(old.difficulty)
        ? Object.fromEntries(
            Object.entries(old.difficulty).filter(
              ([, d]) =>
                object(d) &&
                typeof d.assignmentId === "string" &&
                typeof d.difficulty === "number" &&
                typeof d.minutes === "number" &&
                typeof d.reason === "string" &&
                typeof d.fallback === "boolean",
            ),
          )
        : {},
      pending: Array.isArray(old.pending)
        ? old.pending.filter(
            (p) =>
              object(p) &&
              object(p.summary) &&
              typeof p.summary.id === "string" &&
              typeof p.displayName === "string" &&
              typeof p.group === "string",
          )
        : [],
      splits: validSplits(old.splits),
      blocks: Array.isArray(old.blocks)
        ? old.blocks.filter(
            (b) => object(b) && ["id", "date", "start", "end"].every((k) => typeof b[k] === "string"),
          )
        : [],
      reports: object(old.reports)
        ? Object.fromEntries(
            Object.entries(old.reports).filter(
              ([, r]) =>
                object(r) &&
                typeof r.win === "string" &&
                (r.tonight === null || typeof r.tonight === "string"),
            ),
          )
        : {},
      suggestionPending: Array.isArray(old.suggestionPending)
        ? old.suggestionPending.filter(
            (p) =>
              object(p) &&
              typeof p.round === "string" &&
              /^\d{4}-\d{2}-\d{2}$/.test(p.round) &&
              ["phone-away", "more-time", "start-earlier", "split", "stop-earlier"].includes(
                String(p.kind),
              ) &&
              typeof p.tried === "boolean",
          )
        : [],
      overrides: object(old.overrides)
        ? Object.fromEntries(Object.entries(old.overrides).filter(([, v]) => object(v) && object(v.more)))
        : {},
      bedtimeMigrated: true,
    } as Saved;
  } catch {
    return base;
  }
}

export class FocusStore extends EventTarget {
  private account: FocusAccount;
  private storage?: Pick<Storage, "getItem" | "setItem">;
  private clock: () => number;
  private saved: Saved;
  private lastText: string | null = null;
  private active = false;
  private generation = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private assignments: Assignment[] = [];
  private attempted = new Set<string>();
  private rating = false;
  private flushing = false;
  private profileFlushing = false;
  private suggestionFlushing = false;
  private boardRound: string | null = null;
  private boardAt = 0;
  private syncAt = 0;
  private actionError: string | null = null;
  private syncError: string | null = null;
  now: number;
  leaderboard: Leaderboard | null = null;
  leaderboardLoading = false;
  leaderboardError: string | null = null;
  constructor(
    account: FocusAccount,
    options?: { storage?: Pick<Storage, "getItem" | "setItem">; now?: () => number },
  ) {
    super();
    this.account = account;
    this.clock = options?.now ?? Date.now;
    this.now = this.clock();
    try {
      this.storage = options?.storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    } catch {
      this.storage = options?.storage;
    }
    this.saved = fresh();
    this.reload();
  }
  private get api(): FocusApiConfig {
    return {
      gateway: this.account.gateway,
      teamCode: this.account.teamCode,
      studentId: this.saved.installId,
      fetch: this.account.fetch,
    };
  }
  private read(): string | null {
    try {
      return this.storage?.getItem(this.account.key) ?? null;
    } catch {
      return null;
    }
  }
  private reload(): void {
    const text = this.read();
    if (text !== this.lastText) {
      this.saved = restore(text);
      this.lastText = text;
    }
  }
  private emit(): void {
    this.dispatchEvent(new Event("change"));
  }
  private commit(change: (s: Saved) => Partial<Saved>): void {
    this.reload();
    this.saved = { ...this.saved, ...change(this.saved) };
    try {
      const text = JSON.stringify(this.saved);
      this.storage?.setItem(this.account.key, text);
      this.lastText = text;
    } catch {
      /* Keep the in-memory state. */
    }
    this.emit();
  }
  private visible(): boolean {
    return typeof document === "undefined" || document.visibilityState === "visible";
  }
  private onStorage = (event: StorageEvent): void => {
    if (event.key === this.account.key) {
      this.reload();
      this.emit();
    }
  };
  private onVisibility = (): void => {
    if (this.visible()) {
      this.tick();
      void this.flushProfile();
      void this.flush();
      void this.flushSuggestions();
      void this.refreshLeaderboard();
      void this.syncExtensionUnlocks();
    }
  };
  start(): void {
    if (this.active) return;
    this.active = true;
    this.generation++;
    this.attempted.clear();
    this.reload();
    this.now = this.clock();
    if (typeof window !== "undefined") window.addEventListener("storage", this.onStorage);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
    this.timer = setInterval(() => this.tick(), CLOCK_MS);
    this.tick();
    void this.rateNext();
    void this.flushProfile();
    void this.flush();
    void this.flushSuggestions();
  }
  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (typeof window !== "undefined") window.removeEventListener("storage", this.onStorage);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
  }
  private tick(): void {
    this.now = this.clock();
    const round = roundAt(this.now);
    const id = round?.id ?? null;
    if (id !== this.boardRound) {
      this.boardRound = id;
      void this.refreshLeaderboard();
    } else if (round && this.visible() && this.now - this.boardAt >= BOARD_MS) void this.refreshLeaderboard();
    if (this.current && this.visible() && this.now - this.syncAt >= 60_000) {
      this.syncAt = this.now;
      void this.syncExtensionUnlocks();
    }
    this.makeReport();
    this.emit();
  }
  setAssignments(assignments: Assignment[]): void {
    this.assignments = assignments;
    this.reload();
    this.emit();
    if (this.active) {
      void this.rateNext();
      if (this.current && assignments.some((a) => a.id === this.current?.assignmentId && a.status !== "open"))
        void this.finishFocus("submitted");
    }
  }
  get studentId(): string {
    return this.saved.installId;
  }
  get displayName(): string {
    return this.saved.displayName;
  }
  get group(): string {
    return this.saved.group;
  }
  get sessions(): FocusSession[] {
    return this.saved.sessions;
  }
  get current(): FocusSession | null {
    return this.saved.sessions.find((s) => s.id === this.saved.currentId && s.endedAt === undefined) ?? null;
  }
  get allowanceLeft(): number {
    return Math.max(0, DAILY_ALLOWANCE_MINUTES - usedOn(this.sessions, this.now));
  }
  get blocks(): StudyBlock[] {
    return this.saved.blocks;
  }
  get difficulty(): Record<string, DifficultyEstimate> {
    return this.saved.difficulty;
  }
  private planCache?: {
    saved: Saved;
    assignments: Assignment[];
    now: number;
    value: ReturnType<typeof buildPlan>;
  };
  /** The timer redraws every second; the plan only changes with the clock tick, the classes or the saved state. */
  private get planned() {
    const { saved, assignments, now } = this;
    const cache = this.planCache;
    if (cache?.saved === saved && cache.assignments === assignments && cache.now === now) return cache.value;
    const value = this.makePlan();
    this.planCache = { saved, assignments, now, value };
    return value;
  }
  private makePlan() {
    return buildPlan({
      assignments: this.assignments,
      blocks: this.blocks,
      sessions: this.sessions,
      planner: this.saved.planner,
      difficulty: this.difficulty,
      splits: this.splits,
      now: this.now,
      calendar: [],
      places: emptyPlaces,
      override: this.saved.overrides[nextRound(this.now).id],
    });
  }
  get plan() {
    return this.planned.plan;
  }
  get planError() {
    return this.planned.error;
  }
  get error(): string | null {
    return this.actionError ?? this.syncError;
  }
  get unsentCount(): number {
    return this.saved.pending.length;
  }
  get report(): DailyReport | null {
    return this.saved.reports[lastClosedRound(this.now).id] ?? null;
  }
  get bedtime(): string {
    return this.saved.planner.settings.bedtime;
  }
  get splits(): Record<string, number> {
    return this.saved.splits;
  }
  estimate(assignment: Assignment) {
    const known = this.difficulty[assignment.id];
    return {
      minutes: planningMinutes(
        known?.difficulty ?? DEFAULT_DIFFICULTY,
        completedPoints(
          this.sessions,
          (id) =>
            this.assignments.some((a) => a.id === id && a.status !== "open") ||
            this.sessions.some((s) => s.assignmentId === id && s.endReason === "submitted"),
        ),
      ),
      reason: known?.reason ?? null,
      rated: !!known && !known.fallback && known.version === RATING_VERSION,
    };
  }
  resultFor(session: FocusSession) {
    return sessionResult(session, this.sessions);
  }
  private push(session: FocusSession | null): void {
    const generation = this.generation;
    void setCurrentSession(this.api, session).then(
      () => {
        if (this.active && generation === this.generation) {
          this.syncError = null;
          this.emit();
        }
      },
      (error: unknown) => {
        if (this.active && generation === this.generation) {
          this.syncError = `Talon couldn't reach its service (${message(error)}). Your sessions are kept on this browser.`;
          this.emit();
        }
      },
    );
  }
  startFocus(assignment: Assignment, part?: SessionPart): boolean {
    this.reload();
    if (this.current) {
      this.actionError = "Finish the session that is running before you start another.";
      this.emit();
      return false;
    }
    try {
      const session = startSession(
        {
          assignmentId: assignment.id,
          title: assignment.title,
          course: assignment.course,
          difficulty: this.difficulty[assignment.id]?.difficulty ?? DEFAULT_DIFFICULTY,
          part,
        },
        this.clock(),
        newId("focus"),
      );
      this.actionError = null;
      this.commit((s) => ({
        sessions: [...s.sessions, session].slice(-MAX_SESSIONS),
        currentId: session.id,
      }));
      this.push(session);
      if (this.active) void this.rateNext();
      return true;
    } catch (error) {
      this.actionError = `Talon couldn't start the session (${message(error)}).`;
      this.emit();
      return false;
    }
  }
  private changeSession(action: (s: FocusSession) => FocusSession, verb: string): boolean {
    this.reload();
    const running = this.current;
    if (!running) return false;
    try {
      const next = action(running);
      this.actionError = null;
      this.commit((s) => ({ sessions: s.sessions.map((item) => (item.id === next.id ? next : item)) }));
      this.push(next);
      return true;
    } catch (error) {
      this.actionError = `Talon couldn't ${verb} (${message(error)}).`;
      this.emit();
      return false;
    }
  }
  takeUnlock(minutes: number): boolean {
    this.reload();
    const left = Math.max(0, DAILY_ALLOWANCE_MINUTES - usedOn(this.sessions, this.clock()));
    if (minutes > left) {
      this.actionError = `Only ${left} minutes of today's allowance are left.`;
      this.emit();
      return false;
    }
    return this.changeSession(
      (s) => addUnlock(s, minutes, this.clock(), newId("unlock")),
      "record the unlock",
    );
  }
  pauseFocus(): boolean {
    return this.changeSession((s) => pauseSession(s, this.clock()), "pause the session");
  }
  resumeFocus(): boolean {
    return this.changeSession((s) => resumeSession(s, this.clock()), "resume the session");
  }
  async syncExtensionUnlocks(): Promise<void> {
    this.reload();
    const id = this.current?.id;
    if (!id) return;
    const generation = this.generation;
    const unlocks = await fetchExtensionUnlocks(this.api, id);
    if (!this.active || generation !== this.generation || !unlocks.length) return;
    this.commit((s) => ({
      sessions: s.sessions.map((item) =>
        item.id === id && item.endedAt === undefined ? mergeExtensionUnlocks(item, unlocks) : item,
      ),
    }));
  }
  async finishFocus(reason: EndReason): Promise<boolean> {
    this.reload();
    const id = this.current?.id;
    if (!id) return false;
    const now = this.clock();
    const generation = this.generation;
    const laptop = await fetchExtensionUnlocks(this.api, id);
    if (!this.active || generation !== this.generation) return false;
    this.reload();
    const running = this.current;
    if (!running || running.id !== id) return false;
    try {
      const { ended, summary } = finishSession(running, this.sessions, this.assignments, laptop, now, reason);
      this.actionError = null;
      this.commit((s) => ({
        sessions: s.sessions.map((item) => (item.id === id ? ended : item)),
        currentId: null,
        pending: [
          ...s.pending.filter((p) => p.summary.id !== id),
          { summary, displayName: s.displayName, group: s.group },
        ],
      }));
      this.push(null);
      await this.flush();
      return true;
    } catch (error) {
      this.actionError = `Talon couldn't end the session (${message(error)}).`;
      this.emit();
      return false;
    }
  }
  canSplit(id: string): boolean {
    return !this.splits[id] && !this.sessions.some((s) => s.assignmentId === id);
  }
  canUnsplit(id: string): boolean {
    return !!this.splits[id] && !partStarted(this.sessions, id);
  }
  splitAssignment(id: string, count: number): boolean {
    this.reload();
    if (!Number.isInteger(count) || count < MIN_PARTS || count > MAX_PARTS || !this.canSplit(id))
      return false;
    this.commit((s) => ({ splits: { ...s.splits, [id]: count } }));
    return true;
  }
  unsplitAssignment(id: string): boolean {
    this.reload();
    if (!this.canUnsplit(id)) return false;
    this.commit((s) => {
      const splits = { ...s.splits };
      delete splits[id];
      return { splits };
    });
    return true;
  }
  async applyChange(text: string): Promise<string> {
    const request = text.trim();
    if (!request) throw new Error("Type what changed first.");
    const at = { date: localDate(this.clock()), now: localTime(this.clock()) };
    const generation = this.generation;
    let reply;
    try {
      reply = await parsePlanEvent(this.api, request, at);
    } catch (error) {
      throw new Error(`Talon couldn't read that change (${message(error)}).`);
    }
    if (reply.event && this.active && generation === this.generation) {
      const event = reply.event;
      try {
        this.commit((s) => ({ planner: applyPlanEvent(s.planner, event, at) }));
      } catch (error) {
        throw new Error(`Talon couldn't apply that change (${message(error)}).`);
      }
    }
    return reply.explanation;
  }
  acceptSuggestion(): void {
    this.reload();
    const change = acceptMorningSuggestion(this.saved, this.assignments, this.clock());
    if (change) this.commit(() => change);
  }
  setDisplayName(name: string): void {
    const next = name.trim().slice(0, MAX_NAME_LENGTH);
    if (!next) return;
    this.commit((s) => ({
      displayName: next,
      profilePending: next,
      pending: s.pending.map((post) => ({ ...post, displayName: next })),
    }));
    if (this.active) void this.flushProfile();
  }
  setStudentId(id: string): boolean {
    this.reload();
    const next = id.trim().toLowerCase();
    if (this.current || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(next))
      return false;
    this.commit(() => ({ installId: next }));
    if (this.active) void this.refreshLeaderboard(); // "You" is a different row now.
    return true;
  }
  setBedtime(time: string): void {
    if (/^(?:2[1-3]:[03]0|0[0-7]:[03]0|08:00)$/.test(time))
      this.commit((s) => ({ planner: { ...s.planner, settings: { ...s.planner.settings, bedtime: time } } }));
  }
  addBlock(block: StudyBlock): void {
    this.commit((s) => ({ blocks: [...s.blocks.filter((b) => b.id !== block.id), block] }));
  }
  removeBlock(id: string): void {
    this.commit((s) => ({ blocks: s.blocks.filter((b) => b.id !== id) }));
  }
  clearError(): void {
    this.actionError = null;
    this.syncError = null;
    this.emit();
  }
  async refreshLeaderboard(): Promise<void> {
    const round = roundAt(this.clock());
    this.boardAt = this.clock();
    if (!round) {
      this.leaderboard = null;
      this.leaderboardLoading = false;
      this.leaderboardError = null;
      this.emit();
      return;
    }
    const generation = this.generation;
    this.leaderboardLoading = true;
    this.emit();
    try {
      const board = await getLeaderboard(this.api, this.group, round.id, round.id);
      if (this.active && generation === this.generation && roundAt(this.clock())?.id === round.id) {
        this.leaderboard = board;
        this.leaderboardError = null;
      }
    } catch (error) {
      if (this.active && generation === this.generation)
        this.leaderboardError = `The leaderboard couldn't load (${message(error)}).`;
    } finally {
      if (this.active && generation === this.generation) {
        this.leaderboardLoading = false;
        this.emit();
      }
    }
  }
  private async rateNext(): Promise<void> {
    if (!this.active || this.rating) return;
    this.rating = true;
    const generation = this.generation;
    try {
      while (this.active && generation === this.generation) {
        this.reload();
        const assignment = ratingsNeeded(this.assignments, this.difficulty, this.attempted)[0];
        if (!assignment) break;
        this.attempted.add(assignment.id);
        try {
          const estimate = await estimateDifficulty(this.api, assignment);
          if (!this.active || generation !== this.generation) break;
          this.commit((s) => ({
            difficulty: { ...s.difficulty, [assignment.id]: estimate },
            sessions: s.sessions.map((item) =>
              item.assignmentId === assignment.id && item.endedAt === undefined
                ? { ...item, difficulty: estimate.difficulty }
                : item,
            ),
          }));
        } catch {
          /* Try again on the next start. */
        }
      }
    } finally {
      this.rating = false;
      if (this.active && generation !== this.generation) void this.rateNext();
    }
  }
  private async flushProfile(): Promise<void> {
    if (!this.active || this.profileFlushing) return;
    this.profileFlushing = true;
    const generation = this.generation;
    try {
      while (this.active && generation === this.generation) {
        this.reload();
        const name = this.saved.profilePending;
        if (!name) break;
        try {
          await putProfile(this.api, name);
        } catch (error) {
          if (this.active && generation === this.generation) {
            this.syncError = `Talon couldn't save your name (${message(error)}). It will try again when the service is reachable.`;
            this.emit();
          }
          return;
        }
        if (!this.active || generation !== this.generation) return;
        this.reload();
        if (this.saved.profilePending !== name) continue;
        this.syncError = null;
        this.commit(() => ({ profilePending: null }));
        void this.refreshLeaderboard();
        return;
      }
    } finally {
      this.profileFlushing = false;
      if (this.active && generation !== this.generation) void this.flushProfile();
    }
  }
  private async flush(): Promise<void> {
    if (!this.active || this.flushing) return;
    this.flushing = true;
    const generation = this.generation;
    let sent = false;
    try {
      while (this.active && generation === this.generation) {
        this.reload();
        const item = this.saved.pending[0];
        if (!item) break;
        try {
          await postSession(this.api, item.summary, item.displayName, item.group);
        } catch (error) {
          if (this.active && generation === this.generation) {
            this.syncError = `Talon couldn't reach its service (${message(error)}). Your sessions are kept on this browser.`;
            this.emit();
          }
          return;
        }
        if (!this.active || generation !== this.generation) return;
        sent = true;
        this.commit((s) => ({ pending: s.pending.filter((p) => p.summary.id !== item.summary.id) }));
      }
      if (sent && this.active && generation === this.generation) {
        this.syncError = null;
        void this.refreshLeaderboard();
      }
    } finally {
      this.flushing = false;
      if (this.active && generation !== this.generation) void this.flush();
    }
  }
  private makeReport(): void {
    this.reload();
    const id = lastClosedRound(this.now).id;
    if (this.saved.reports[id]) return;
    const made = makeMorningReport(this.sessions, this.saved.reports, this.now);
    if (!made) return;
    this.commit((s) => ({
      reports: { ...s.reports, [id]: made.report },
      suggestionPending: made.pending ? [...s.suggestionPending, made.pending] : s.suggestionPending,
    }));
    const generation = this.generation;
    void postReport(this.api, id, made.facts)
      .then((reply) => {
        if (this.active && generation === this.generation)
          this.commit((s) => ({
            reports: {
              ...s.reports,
              [id]: fillMorningReport(s.reports[id] ?? made.report, reply, made.labels),
            },
          }));
      })
      .catch(() => {});
    void this.flushSuggestions();
  }
  private async flushSuggestions(): Promise<void> {
    if (!this.active || this.suggestionFlushing) return;
    this.suggestionFlushing = true;
    const generation = this.generation;
    try {
      while (this.active && generation === this.generation) {
        this.reload();
        const item = this.saved.suggestionPending[0];
        if (!item) break;
        try {
          await postSuggestion(this.api, item.round, item.kind, item.tried);
        } catch {
          break;
        }
        if (!this.active || generation !== this.generation) break;
        this.commit((s) => ({
          suggestionPending: s.suggestionPending.filter((p) => p.round !== item.round),
        }));
      }
    } finally {
      this.suggestionFlushing = false;
      if (this.active && generation !== this.generation) void this.flushSuggestions();
    }
  }
}
