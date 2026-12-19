import { nextRound, lastClosedRound, roundAt } from './rounds';
import { summarizeNight, nightReport } from './night';
import { pickSuggestion, checkSuggestion, sentenceFor, type Suggestion } from './suggestions';
import { reportFacts, fillReport } from './report';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import type { CalendarSpan } from './calendar-spans';
import { useCalendarDay, type CalendarState } from './use-calendar';

import {
  estimateDifficulty,
  fetchExtensionUnlocks,
  getLeaderboard,
  parsePlanEvent,
  postSession,
  postReport,
  postSuggestion,
  postSurvey,
  setCurrentSession,
  type FocusApiConfig,
} from './focus-api';
import {
  completedPoints,
  planningMinutes,
  sessionResult,
  sessionTimes,
  dailyRating,
  type CompletedPoint,
  type SessionResult,
} from './focus-formulas';
import {
  addUnlock,
  endSession,
  mergeExtensionUnlocks,
  pauseSession,
  resumeSession,
  startSession,
  summarize,
} from './focus-session';
import {
  DAILY_ALLOWANCE_MINUTES,
  MAX_PARTS,
  MIN_PARTS,
  RATING_VERSION,
  type DayPlan,
  type DifficultyEstimate,
  type EndReason,
  type FocusSession,
  type Leaderboard,
  type PlannerState,
  type SessionPart,
  type SessionSummary,
  type SurveyAnswers,
} from './focus-types';
import {
  dequeueSurvey,
  enqueueSurvey,
  pickCycle,
  readCycles,
  readPending,
  surveyDue,
  type PendingSurvey,
} from './survey';
import { sortByDue } from './logic';
import { hourProfile, hourQualityFor } from './focus-hours';
import { applyPlanEvent, DEFAULT_PLAN_SETTINGS, initialPlannerState, planDay, splitTask } from './plan-engine';
import { PREVIEW, previewCalendar, previewDifficulty, previewSessions, PREVIEW_PLACES } from './preview';
import { DEFAULT_PLACES, readPlaces, type Places } from './travel';
import { GATEWAY, useStore } from './store';
import type { Assignment, StudyBlock } from './types';

const STORAGE_KEY = 'talon/focus/v1';
/** Difficulty used until the estimate arrives. */
const DEFAULT_DIFFICULTY = 5;
const DEFAULT_GROUP = 'mock';
const MAX_NAME_LENGTH = 24;
const MAX_SESSIONS = 200;
/** Open assignments rated ahead of time, soonest due first. */
const PREFETCH_LIMIT = 10;
const CLOCK_MS = 30_000;

type DailyReport = { win: string; experiment: string | null; tonight: string | null; suggestion: Suggestion | null; tried: boolean | null; accepted?: boolean };
type PendingSuggestion = { round: string; kind: Suggestion['kind']; tried: boolean };

type PendingPost = { summary: SessionSummary; displayName: string; group: string };

/** What is written to the device. */
type Saved = {
  /** Random ID made on first launch. It is the student's ID on the gateway and for the extension. */
  installId: string;
  displayName: string;
  group: string;
  sessions: FocusSession[];
  currentId: string | null;
  planner: PlannerState;
  /** Difficulty by assignment ID. */
  difficulty: Record<string, DifficultyEstimate>;
  /** Finished sessions the gateway hasn't accepted yet. */
  pending: PendingPost[];
  /** Number of equal parts (2 to 4) an assignment is split into, by assignment ID. */
  splits: Record<string, number>;
  /** Survey days already answered. */
  surveysAnswered: string[];
  /** Surveys the gateway hasn't accepted yet. */
  surveyPending: PendingSurvey[];
  /** The student chose to plan around their calendar. */
  calendar: boolean;
  /** Home, school and trip times. Missing on phones with older data. */
  places: Places;
  reports: Record<string, DailyReport>;
  suggestionPending: PendingSuggestion[];
  bedtimeMigrated: boolean;
  overrides: Record<string, { more: Record<string, number>; bedtime?: string }>;
};

type Focus = {
  installId: string;
  displayName: string;
  group: string;
  sessions: FocusSession[];
  /** The running session, if any. */
  current: FocusSession | null;
  /** Soft-unlock minutes left today. */
  allowanceLeft: number;
  difficulty: Record<string, DifficultyEstimate>;
  plan: DayPlan | null;
  /** Why the plan couldn't be built. Null when it was. */
  planError: string | null;
  /** The latest problem starting, changing or sending a session. Null when there isn't one. */
  error: string | null;
  clearError: () => void;
  /** Finished sessions waiting to be sent to the gateway. */
  unsentCount: number;
  leaderboard: Leaderboard | null;
  lastBoard: Leaderboard | null;
  report: DailyReport | null;
  acceptSuggestion: () => void;
  bedtime: string;
  /** The most work Talon plans in one night, in minutes. */
  nightlyCap: number;
  setBedtime: (time: string) => void;
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  /** The local score for an ended session, or null when it can't be worked out. */
  resultFor: (session: FocusSession) => SessionResult | null;
  /** Today's rating from the sessions on this phone, or null with none. */
  ratingToday: number | null;
  /** Parts an assignment is split into, by assignment ID. Assignments that aren't split are absent. */
  splits: Record<string, number>;
  /** Whether the assignment can be split now: it is open, not split, and has no session yet. */
  canSplit: (assignmentId: string) => boolean;
  /** Whether a split can still be undone: no part has been started. */
  canUnsplit: (assignmentId: string) => boolean;
  /** Splits an assignment into 2 to 4 equal parts. Returns false when it can't. */
  splitAssignment: (assignmentId: string, count: number) => boolean;
  /** Puts a split assignment back together. Returns false once a part has been started. */
  unsplitAssignment: (assignmentId: string) => boolean;
  /** Starts a session, or one part of a split assignment. Returns false when it couldn't start; `error` says why. */
  startFocus: (assignment: Assignment, part?: SessionPart) => boolean;
  takeUnlock: (minutes: number) => boolean;
  /** Stops the timer for an offline break. Returns false when there is nothing to pause. */
  pauseFocus: () => boolean;
  resumeFocus: () => boolean;
  /** Pulls laptop unlocks from the gateway into the running session. Never throws. */
  syncExtensionUnlocks: () => Promise<void>;
  /** Ends the running session. Returns true when it ended. */
  finishFocus: (reason: EndReason) => Promise<boolean>;
  /** Turns a request like "dinner for an hour" into a plan change. Resolves with the explanation. */
  applyChange: (text: string) => Promise<string>;
  refreshLeaderboard: () => Promise<void>;
  setDisplayName: (name: string) => void;
  /** The day the survey reviews: the latest earlier day with a session on this phone, else yesterday. */
  surveyCycle: string;
  /** The day to prompt for on Home, or null when there is none or it is answered. */
  surveyDue: string | null;
  /** Saves the survey as answered and sends it, or keeps it to retry. Resolves true when the gateway took it. */
  submitSurvey: (cycle: string, answers: SurveyAnswers) => Promise<boolean>;
  /** Planning around the phone's calendar: whether it is on, allowed, and today's events. */
  calendar: CalendarState;
  /** Turning it on asks for calendar access first, and stays off if it is refused. */
  setCalendarOn: (on: boolean) => Promise<void>;
  /** Home, school, trip times and when school ends. Never leaves this phone. */
  places: Places;
  setPlaces: (next: Places) => void;
};

const FocusContext = createContext<Focus | null>(null);

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date, YYYY-MM-DD. */
export function localDate(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local time, HH:MM. */
export function localTime(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function randomHex(bytes: number) {
  const values = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(values);
  } else {
    for (let i = 0; i < bytes; i += 1) values[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(values, (v) => v.toString(16).padStart(2, '0')).join('');
}

function newInstallId() {
  const hex = randomHex(16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${randomHex(3)}`;

function freshSaved(): Saved {
  const installId = newInstallId();
  return {
    installId,
    displayName: `Student ${installId.slice(0, 4)}`,
    group: DEFAULT_GROUP,
    sessions: [],
    currentId: null,
    planner: initialPlannerState,
    difficulty: {},
    pending: [],
    splits: {},
    surveysAnswered: [],
    surveyPending: [],
    calendar: false,
    places: DEFAULT_PLACES,
    reports: {},
    suggestionPending: [],
    bedtimeMigrated: true,
    overrides: {},
  };
}

/** The made-up student of preview mode: six nights of work, Alex, and no survey waiting. */
function previewSaved(assignments: Assignment[]): Saved {
  const now = Date.now();
  const sessions = previewSessions(now);
  const today = localDate(now);
  return {
    ...freshSaved(),
    displayName: 'Alex',
    sessions,
    difficulty: previewDifficulty(assignments.filter((a) => a.status === 'open')),
    surveysAnswered: [...new Set(sessions.map((s) => localDate(s.startedAt)).filter((date) => date < today))],
    calendar: true,
    places: PREVIEW_PLACES,
  };
}

function restore(text: string | null): Saved {
  const base = freshSaved();
  if (!text) return base;
  const old = JSON.parse(text) as Partial<Saved>;
  const sessions = Array.isArray(old.sessions) ? old.sessions : [];
  const currentId =
    typeof old.currentId === 'string' &&
    sessions.some((s) => s.id === old.currentId && s.endedAt === undefined)
      ? old.currentId
      : null;
  return {
    installId: typeof old.installId === 'string' && old.installId ? old.installId : base.installId,
    displayName:
      typeof old.displayName === 'string' && old.displayName.trim() ? old.displayName : base.displayName,
    group: typeof old.group === 'string' && old.group ? old.group : base.group,
    sessions: sessions.map((s) => ({ ...s, pauses: Array.isArray(s.pauses) ? s.pauses : [] })),
    currentId,
    planner:
      old.planner && typeof old.planner === 'object'
        ? { ...old.planner, settings: { ...DEFAULT_PLAN_SETTINGS, ...old.planner.settings, bedtime: !old.bedtimeMigrated && old.planner.settings?.bedtime === '22:30' ? DEFAULT_PLAN_SETTINGS.bedtime : old.planner.settings?.bedtime ?? DEFAULT_PLAN_SETTINGS.bedtime } }
        : base.planner,
    difficulty: old.difficulty && typeof old.difficulty === 'object' ? old.difficulty : {},
    pending: Array.isArray(old.pending) ? old.pending : [],
    splits: validSplits(old.splits),
    surveysAnswered: readCycles(old.surveysAnswered),
    surveyPending: readPending(old.surveyPending),
    calendar: old.calendar === true,
    places: readPlaces(old.places),
    reports: old.reports && typeof old.reports === 'object' && !Array.isArray(old.reports) ? Object.fromEntries(Object.entries(old.reports).filter(([, r]) => r && typeof r.win === 'string' && (r.tonight === null || typeof r.tonight === 'string'))) : {},
    suggestionPending: Array.isArray(old.suggestionPending) ? old.suggestionPending.filter((p) => p && /^\d{4}-\d{2}-\d{2}$/.test(p.round) && ['phone-away', 'more-time', 'start-earlier', 'split', 'stop-earlier'].includes(p.kind) && typeof p.tried === 'boolean') : [],
    bedtimeMigrated: true,
    overrides: old.overrides && typeof old.overrides === 'object' && !Array.isArray(old.overrides) ? old.overrides : {},
  };
}

function validSplits(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (value && typeof value === 'object') {
    for (const [id, count] of Object.entries(value)) {
      if (Number.isInteger(count) && count >= MIN_PARTS && count <= MAX_PARTS) out[id] = count;
    }
  }
  return out;
}

/** True once a session has been started on a part of the assignment. */
function partStarted(sessions: FocusSession[], assignmentId: string) {
  return sessions.some((s) => s.assignmentId === assignmentId && s.part !== undefined);
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

function usedOn(sessions: FocusSession[], now: number) {
  const round = nextRound(now);
  return sessions.filter((s) => s.startedAt >= round.opensAt && s.startedAt < round.closesAt)
    .flatMap((s) => s.unlocks).reduce((sum, u) => sum + u.minutes, 0);
}

/** Minutes of a session that count as task time so far (T_task). */
function sessionMinutes(session: FocusSession, now: number) {
  return sessionTimes(session, now).taskMinutes;
}

/** Assignments the student has finished: submitted at the LMS, or a session ended on submission. */
function completedChecker(sessions: FocusSession[], assignments: Assignment[]) {
  const done = new Set(assignments.filter((a) => a.status !== 'open').map((a) => a.id));
  for (const s of sessions) if (s.endReason === 'submitted') done.add(s.assignmentId);
  return (assignmentId: string) => done.has(assignmentId);
}

type PlanInputs = {
  assignments: Assignment[];
  blocks: StudyBlock[];
  sessions: FocusSession[];
  planner: PlannerState;
  difficulty: Record<string, DifficultyEstimate>;
  splits: Record<string, number>;
  now: number;
  calendar: CalendarSpan[];
  places: Places;
  override?: { more: Record<string, number>; bedtime?: string };
};

function buildPlan({ assignments, blocks, sessions, planner, difficulty, splits, now, calendar, places, override }: PlanInputs) {
  try {
    const date = localDate(now);
    const round = nextRound(now);
    const history = completedPoints(sessions, completedChecker(sessions, assignments));
    const tasks = assignments
      .filter((a) => a.status === 'open')
      .flatMap((a) => {
        const own = sessions.filter((s) => s.assignmentId === a.id);
        const logged = own.reduce((sum, s) => sum + sessionMinutes(s, now), 0);
        const level = difficulty[a.id]?.difficulty ?? DEFAULT_DIFFICULTY;
        const expected = planningMinutes(level, history) + (override?.more?.[a.course] ?? 0);
        const base = { assignmentId: a.id, title: a.title, course: a.course, due: a.due, difficulty: level };
        const count = splits[a.id];
        if (count) {
          // Each part is T̂/count. A part marked done is finished; the rest show what is left.
          return splitTask(base, expected, count, (index) => {
            const mine = own.filter((s) => s.part?.index === index);
            return {
              logged: mine.reduce((sum, s) => sum + sessionMinutes(s, now), 0),
              done: mine.some((s) => s.endReason === 'done'),
            };
          });
        }
        return [{ ...base, remainingMinutes: Math.max(0, Math.round(expected - logged)) }];
      });
    const workedMinutesToday = Math.round(
      sessions.filter((s) => s.startedAt >= round.opensAt && s.startedAt < round.closesAt).reduce((sum, s) => sum + sessionMinutes(s, now), 0),
    );
    const plan = planDay({
      date,
      now: localTime(now),
      eveningDate: round.id,
      tasks,
      pinned: blocks,
      state: override?.bedtime ? { ...planner, settings: { ...planner.settings, bedtime: override.bedtime } } : planner,
      workedMinutesToday,
      hourQuality: hourQualityFor(hourProfile(sessions)),
      calendar,
      places,
    });
    return { plan, error: null };
  } catch (caught) {
    return { plan: null, error: `Talon couldn't build today's plan (${describe(caught)}).` };
  }
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const { assignments, blocks, account, refresh } = store;

  const [saved, setSaved] = useState<Saved | null>(null);
  const savedRef = useRef<Saved | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
  const [lastBoard, setLastBoard] = useState<Leaderboard | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);

  const config = useMemo<FocusApiConfig | null>(
    () => (saved ? { gateway: GATEWAY, teamCode: account.teamCode, studentId: saved.installId } : null),
    [saved?.installId, account.teamCode], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const configRef = useRef(config);
  const refreshRef = useRef(refresh);
  const assignmentsRef = useRef(assignments);
  useEffect(() => {
    configRef.current = config;
    refreshRef.current = refresh;
    assignmentsRef.current = assignments;
  }, [config, refresh, assignments]);

  const commit = useCallback((change: (current: Saved) => Partial<Saved>) => {
    const current = savedRef.current;
    if (!current) return;
    const next = { ...current, ...change(current) };
    savedRef.current = next;
    setSaved(next);
  }, []);

  useEffect(() => {
    // Unreadable storage must not keep the app from opening.
    const stored: Promise<Saved> = PREVIEW
      ? Promise.resolve(previewSaved(assignmentsRef.current))
      : AsyncStorage.getItem(STORAGE_KEY).then(restore).catch(freshSaved);
    stored.then((next) => {
      savedRef.current = next;
      setSaved(next);
    });
  }, []);

  useEffect(() => {
    // Preview data belongs to this run only.
    if (PREVIEW) return;
    if (saved) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  }, [saved]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  const reachFailure = (caught: unknown) =>
    `Talon couldn't reach its service (${describe(caught)}). Your sessions are kept on this phone.`;

  const refreshLeaderboard = useCallback(async () => {
    const api = configRef.current;
    const current = savedRef.current;
    if (!api || !current) return;
    const now = Date.now();
    const round = roundAt(now);
    if (!round) {
      setLeaderboard(null);
      setLeaderboardLoading(false);
      if (!PREVIEW) return;
    }

    const currentBoard = async () => {
      if (!round) return;
      setLeaderboardLoading(true);
      try {
        const board = await getLeaderboard(api, current.group, round.id, round.id);
        if (roundAt(Date.now())?.id === round.id) {
          setLeaderboard(board);
          setLeaderboardError(null);
        }
      } catch (caught) {
        setLeaderboardError(`The leaderboard couldn't load (${describe(caught)}).`);
      } finally {
        setLeaderboardLoading(false);
      }
    };
    const previewBoard = async () => {
      if (!PREVIEW) return;
      const last = lastClosedRound(now).id;
      try {
        const board = await getLeaderboard(api, current.group, last, last);
        setLastBoard(board.round === last && board.final ? board : null);
      } catch {
        setLastBoard(null);
      }
    };
    await Promise.all([currentBoard(), previewBoard()]);
  }, []);

  const flushing = useRef(false);
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    let sent = 0;
    try {
      for (;;) {
        const api = configRef.current;
        const item = savedRef.current?.pending[0];
        if (!api || !item) break;
        try {
          await postSession(api, item.summary, item.displayName, item.group);
        } catch (caught) {
          setSyncError(reachFailure(caught));
          return;
        }
        sent += 1;
        commit((current) => ({
          pending: current.pending.filter((p) => p.summary.id !== item.summary.id),
        }));
      }
      if (sent) {
        setSyncError(null);
        void refreshLeaderboard();
      }
    } finally {
      flushing.current = false;
    }
  }, [commit, refreshLeaderboard]);

  const flushingSurveys = useRef(false);
  /** Sends the queued surveys in order. Resolves true when the queue is empty. */
  const flushSurveys = useCallback(async () => {
    if (flushingSurveys.current) return false;
    flushingSurveys.current = true;
    try {
      for (;;) {
        const api = configRef.current;
        const item = savedRef.current?.surveyPending[0];
        if (!api || !item) break;
        try {
          await postSurvey(api, item);
        } catch {
          // It stays queued. The next launch or return to the app tries again.
          return false;
        }
        commit((current) => ({ surveyPending: dequeueSurvey(current.surveyPending, item) }));
      }
      return true;
    } finally {
      flushingSurveys.current = false;
    }
  }, [commit]);

  const pushCurrent = useCallback((session: FocusSession | null) => {
    const api = configRef.current;
    if (!api) return;
    setCurrentSession(api, session).then(
      () => setSyncError(null),
      (caught: unknown) => setSyncError(reachFailure(caught)),
    );
  }, []);

  // Difficulty is rated once per assignment, one request at a time.
  const attempted = useRef(new Set<string>());
  const inFlight = useRef(new Set<string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const rate = useCallback((assignment: Assignment) => {
    if (inFlight.current.has(assignment.id)) return;
    inFlight.current.add(assignment.id);
    attempted.current.add(assignment.id);
    queue.current = queue.current.then(async () => {
      try {
        const api = configRef.current;
        if (!api) return;
        const estimate = await estimateDifficulty(api, assignment);
        commit((current) => ({
          difficulty: { ...current.difficulty, [assignment.id]: estimate },
          // A session that started on the default takes the real rating once it arrives.
          sessions: current.sessions.map((s) =>
            s.assignmentId === assignment.id && s.endedAt === undefined && s.difficulty !== estimate.difficulty
              ? { ...s, difficulty: estimate.difficulty }
              : s,
          ),
        }));
      } catch {
        // The default stays in use. A later launch tries again.
      } finally {
        inFlight.current.delete(assignment.id);
      }
    });
  }, [commit]);

  const loaded = saved !== null;
  useEffect(() => {
    if (!loaded) return;
    const todo = sortByDue(assignments.filter((a) => a.status === 'open'))
      .slice(0, PREFETCH_LIMIT)
      .filter((a) => {
        const known = savedRef.current?.difficulty[a.id];
        return !attempted.current.has(a.id) && (!known || known.fallback || known.version !== RATING_VERSION);
      });
    // The requests only change state after they settle.
    const timer = setTimeout(() => todo.forEach(rate), 0);
    return () => clearTimeout(timer);
  }, [loaded, assignments, rate]);

  // Unposted summaries go out when the app opens and when it comes back to the front.
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      void flush();
      void flushSurveys();
    }, 0);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setClock(Date.now());
      void flush();
      void flushSurveys();
      // A running session may have ended at the LMS while the phone was away.
      const current = savedRef.current;
      if (current?.currentId) void refreshRef.current();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [loaded, flush, flushSurveys]);

  const current = useMemo(
    () => saved?.sessions.find((s) => s.id === saved.currentId && s.endedAt === undefined) ?? null,
    [saved],
  );

  const finishFocus = useCallback(
    async (reason: EndReason) => {
      const now = Date.now();
      // Laptop unlocks join the session before it is summarized. A slow or failed fetch is ignored.
      const api = configRef.current;
      const runningId = savedRef.current?.currentId;
      const laptop = api && runningId ? await fetchExtensionUnlocks(api, runningId) : [];
      const snapshot = savedRef.current;
      const running = snapshot?.sessions.find((s) => s.id === snapshot.currentId && s.endedAt === undefined);
      if (!snapshot || !running) return false;
      let ended: FocusSession;
      let summary: SessionSummary;
      try {
        ended = endSession(mergeExtensionUnlocks(running, laptop), now, reason);
        const history: CompletedPoint[] = completedPoints(
          snapshot.sessions.filter((s) => s.id !== running.id),
          completedChecker(snapshot.sessions, assignmentsRef.current),
          running.assignmentId,
        );
        summary = summarize(ended, history);
        // T̂ is fixed now, so the score for this session doesn't move as later work comes in.
        ended = { ...ended, plannedMinutes: summary.t0 };
      } catch (caught) {
        setActionError(`Talon couldn't end the session (${describe(caught)}).`);
        return false;
      }
      setActionError(null);
      commit((state) => ({
        sessions: state.sessions.map((s) => (s.id === ended.id ? ended : s)),
        currentId: null,
        pending: [
          ...state.pending.filter((p) => p.summary.id !== summary.id),
          { summary, displayName: state.displayName, group: state.group },
        ],
      }));
      pushCurrent(null);
      await flush();
      return true;
    },
    [commit, flush, pushCurrent],
  );

  // A session ends by itself once the LMS shows its assignment as submitted.
  const submitted = Boolean(
    current && assignments.some((a) => a.id === current.assignmentId && a.status !== 'open'),
  );
  useEffect(() => {
    if (!submitted) return;
    const timer = setTimeout(() => void finishFocus('submitted'), 0);
    return () => clearTimeout(timer);
  }, [submitted, finishFocus]);

  const startFocus = useCallback(
    (assignment: Assignment, part?: SessionPart) => {
      const snapshot = savedRef.current;
      if (!snapshot) return false;
      if (snapshot.currentId) {
        setActionError('Finish the session that is running before you start another.');
        return false;
      }
      const known = snapshot.difficulty[assignment.id];
      if (!known || known.fallback || known.version !== RATING_VERSION) rate(assignment);
      let session: FocusSession;
      try {
        session = startSession(
          {
            assignmentId: assignment.id,
            title: assignment.title,
            course: assignment.course,
            difficulty: known?.difficulty ?? DEFAULT_DIFFICULTY,
            part,
          },
          Date.now(),
          newId('focus'),
        );
      } catch (caught) {
        setActionError(`Talon couldn't start the session (${describe(caught)}).`);
        return false;
      }
      setActionError(null);
      commit((state) => ({
        sessions: [...state.sessions, session].slice(-MAX_SESSIONS),
        currentId: session.id,
      }));
      pushCurrent(session);
      return true;
    },
    [commit, pushCurrent, rate],
  );

  const canSplit = useCallback(
    (assignmentId: string) => {
      const snapshot = savedRef.current;
      if (!snapshot || snapshot.splits[assignmentId]) return false;
      return !snapshot.sessions.some((s) => s.assignmentId === assignmentId);
    },
    [],
  );

  const canUnsplit = useCallback((assignmentId: string) => {
    const snapshot = savedRef.current;
    return Boolean(snapshot?.splits[assignmentId]) && !partStarted(snapshot?.sessions ?? [], assignmentId);
  }, []);

  const splitAssignment = useCallback(
    (assignmentId: string, count: number) => {
      const snapshot = savedRef.current;
      if (!snapshot || !Number.isInteger(count) || count < MIN_PARTS || count > MAX_PARTS) return false;
      if (snapshot.sessions.some((s) => s.assignmentId === assignmentId)) return false;
      commit((state) => ({ splits: { ...state.splits, [assignmentId]: count } }));
      return true;
    },
    [commit],
  );

  const unsplitAssignment = useCallback(
    (assignmentId: string) => {
      const snapshot = savedRef.current;
      if (!snapshot?.splits[assignmentId] || partStarted(snapshot.sessions, assignmentId)) return false;
      commit((state) => {
        const { [assignmentId]: _removed, ...rest } = state.splits;
        return { splits: rest };
      });
      return true;
    },
    [commit],
  );

  const takeUnlock = useCallback(
    (minutes: number) => {
      const snapshot = savedRef.current;
      const running = snapshot?.sessions.find((s) => s.id === snapshot.currentId && s.endedAt === undefined);
      if (!snapshot || !running) return false;
      const now = Date.now();
      const left = DAILY_ALLOWANCE_MINUTES - usedOn(snapshot.sessions, now);
      if (minutes > left) {
        setActionError(`Only ${Math.max(0, left)} minutes of today's allowance are left.`);
        return false;
      }
      let next: FocusSession;
      try {
        next = addUnlock(running, minutes, now, newId('unlock'));
      } catch (caught) {
        setActionError(`Talon couldn't record the unlock (${describe(caught)}).`);
        return false;
      }
      setActionError(null);
      commit((state) => ({ sessions: state.sessions.map((s) => (s.id === next.id ? next : s)) }));
      pushCurrent(next);
      return true;
    },
    [commit, pushCurrent],
  );

  const pauseFocus = useCallback(() => {
    const snapshot = savedRef.current;
    const running = snapshot?.sessions.find((s) => s.id === snapshot.currentId && s.endedAt === undefined);
    if (!snapshot || !running) return false;
    let next: FocusSession;
    try {
      next = pauseSession(running, Date.now());
    } catch (caught) {
      setActionError(`Talon couldn't pause the session (${describe(caught)}).`);
      return false;
    }
    setActionError(null);
    commit((state) => ({ sessions: state.sessions.map((s) => (s.id === next.id ? next : s)) }));
    pushCurrent(next);
    return true;
  }, [commit, pushCurrent]);

  const resumeFocus = useCallback(() => {
    const snapshot = savedRef.current;
    const running = snapshot?.sessions.find((s) => s.id === snapshot.currentId && s.endedAt === undefined);
    if (!snapshot || !running) return false;
    let next: FocusSession;
    try {
      next = resumeSession(running, Date.now());
    } catch (caught) {
      setActionError(`Talon couldn't resume the session (${describe(caught)}).`);
      return false;
    }
    setActionError(null);
    commit((state) => ({ sessions: state.sessions.map((s) => (s.id === next.id ? next : s)) }));
    pushCurrent(next);
    return true;
  }, [commit, pushCurrent]);

  const syncExtensionUnlocks = useCallback(async () => {
    const api = configRef.current;
    const runningId = savedRef.current?.currentId;
    if (!api || !runningId) return;
    const laptop = await fetchExtensionUnlocks(api, runningId);
    if (laptop.length === 0) return;
    commit((state) => ({
      sessions: state.sessions.map((s) => (s.id === runningId && s.endedAt === undefined ? mergeExtensionUnlocks(s, laptop) : s)),
    }));
  }, [commit]);

  const applyChange = useCallback(
    async (text: string) => {
      const api = configRef.current;
      const snapshot = savedRef.current;
      const request = text.trim();
      if (!api || !snapshot) throw new Error('Talon is still starting. Try again in a moment.');
      if (!request) throw new Error('Type what changed first.');
      const at = { date: localDate(Date.now()), now: localTime(Date.now()) };
      let reply;
      try {
        reply = await parsePlanEvent(api, request, at);
      } catch (caught) {
        throw new Error(`Talon couldn't read that change (${describe(caught)}).`);
      }
      if (!reply.event) return reply.explanation;
      const event = reply.event;
      try {
        const planner = applyPlanEvent(savedRef.current?.planner ?? snapshot.planner, event, at);
        commit(() => ({ planner }));
      } catch (caught) {
        throw new Error(`Talon couldn't apply that change (${describe(caught)}).`);
      }
      return reply.explanation;
    },
    [commit],
  );

  const setDisplayName = useCallback(
    (name: string) => {
      const next = name.trim().slice(0, MAX_NAME_LENGTH);
      if (next) commit(() => ({ displayName: next }));
    },
    [commit],
  );

  const submitSurvey = useCallback(
    async (cycle: string, answers: SurveyAnswers) => {
      const snapshot = savedRef.current;
      if (!snapshot) return false;
      const item: PendingSurvey = { cycle, displayName: snapshot.displayName, answers };
      // Queued first, so the survey counts as answered even if the phone is offline.
      commit((state) => enqueueSurvey(state, item));
      return await flushSurveys();
    },
    [commit, flushSurveys],
  );

  const clearError = useCallback(() => setActionError(null), []);

  const setCalendarWanted = useCallback((on: boolean) => commit(() => ({ calendar: on })), [commit]);
  const { calendar, setCalendarOn } = useCalendarDay(nextRound(clock).id, saved?.calendar ?? false, setCalendarWanted);
  const setPlaces = useCallback((next: Places) => commit(() => ({ places: readPlaces(next) })), [commit]);

  const { plan, error: planError } = useMemo(
    () =>
      saved
        ? buildPlan({
            assignments,
            blocks,
            sessions: saved.sessions,
            planner: saved.planner,
            difficulty: saved.difficulty,
            splits: saved.splits,
            now: clock,
            calendar: PREVIEW ? [...calendar.spans, ...previewCalendar(clock)] : calendar.spans,
            places: saved.places,
            override: saved.overrides[nextRound(clock).id],
          })
        : { plan: null, error: null },
    [saved, assignments, blocks, clock, calendar.spans],
  );

  const roundId = roundAt(clock)?.id;
  const closedId = lastClosedRound(clock).id;
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => void refreshLeaderboard(), 0);
    return () => clearTimeout(timer);
  }, [loaded, roundId, closedId, refreshLeaderboard]);

  const reportInFlight = useRef(new Set<string>());
  useEffect(() => {
    if (!saved || !config || saved.reports[closedId] || reportInFlight.current.has(closedId)) return;
    const closed = lastClosedRound(clock);
    const night = summarizeNight(closed, saved.sessions, clock);
    if (!night) return;
    const beforeRound = lastClosedRound(closed.opensAt - 1);
    const before = summarizeNight(beforeRound, saved.sessions, clock);
    const prior = saved.reports[beforeRound.id]?.suggestion ?? (PREVIEW && before ? pickSuggestion([before]) : null);
    const checked = prior ? checkSuggestion(prior, night) : null;
    const olderRound = lastClosedRound(beforeRound.opensAt - 1);
    const older = summarizeNight(olderRound, saved.sessions, clock);
    const history = [night, ...(before ? [{ ...before, suggestion: saved.reports[beforeRound.id]?.suggestion ?? null }] : []), ...(older ? [{ ...older, suggestion: saved.reports[olderRound.id]?.suggestion ?? null }] : [])];
    const suggestion = pickSuggestion(history);
    const local = nightReport(night);
    const report: DailyReport = { win: local.win, experiment: checked ? (checked.tried ? 'You tried the experiment.' : 'The experiment was not tried yet.') : null, tonight: suggestion ? sentenceFor(suggestion) : null, suggestion, tried: checked?.tried ?? null };
    reportInFlight.current.add(closedId);
    commit((state) => ({ reports: { ...state.reports, [closedId]: report }, suggestionPending: prior && checked ? [...state.suggestionPending, { round: closedId, kind: prior.kind, tried: checked.tried }] : state.suggestionPending }));
    const { facts, labels } = reportFacts(night, before, prior);
    if (facts.suggestion && suggestion) {
      let label = Object.keys(labels).find((key) => labels[key] === suggestion.course) ?? null;
      if (!label && suggestion.course && Object.keys(labels).length < 8) {
        label = `{${String.fromCharCode(65 + Object.keys(labels).length)}}`;
        labels[label] = suggestion.course;
      }
      facts.suggestion = { kind: suggestion.kind, class: label, minutes: suggestion.minutes };
    } else if (!suggestion) facts.suggestion = null;
    void postReport(config, closedId, facts).then((reply) => {
      const filled = fillReport(reply, labels);
      commit((state) => ({ reports: { ...state.reports, [closedId]: { ...state.reports[closedId], win: filled.win ?? report.win, experiment: filled.experiment ?? report.experiment, tonight: filled.tonight ?? report.tonight } } }));
    }).catch(() => {});
  }, [saved, config, closedId, clock, commit]);

  const sendingSuggestion = useRef(false);
  const flushSuggestions = useCallback(async () => {
    if (sendingSuggestion.current) return;
    sendingSuggestion.current = true;
    try {
      while (configRef.current && savedRef.current?.suggestionPending.length) {
        const item = savedRef.current.suggestionPending[0];
        try { await postSuggestion(configRef.current, item.round, item.kind, item.tried); } catch { break; }
        commit((state) => ({ suggestionPending: state.suggestionPending.filter((p) => p.round !== item.round) }));
      }
    } finally { sendingSuggestion.current = false; }
  }, [commit]);
  useEffect(() => {
    if (!loaded) return;
    void flushSuggestions();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void flushSuggestions(); });
    return () => sub.remove();
  }, [loaded, saved?.suggestionPending, flushSuggestions]);

  const setBedtime = useCallback((time: string) => {
    if (!/^(?:2[1-3]:[03]0|0[0-7]:[03]0|08:00)$/.test(time)) return;
    commit((state) => ({ planner: { ...state.planner, settings: { ...state.planner.settings, bedtime: time } } }));
  }, [commit]);
  const acceptSuggestion = useCallback(() => {
    const state = savedRef.current;
    const id = lastClosedRound(Date.now()).id;
    const report = state?.reports[id];
    if (!state || !report?.suggestion || report.accepted) return;
    const suggestion = report.suggestion;
    const round = nextRound(Date.now()).id;
    const old = state.overrides[round] ?? { more: {} };
    const override = { ...old, more: { ...old.more } };
    let splits = state.splits;
    if (suggestion.kind === 'more-time' && suggestion.course && suggestion.minutes) override.more[suggestion.course] = (override.more[suggestion.course] ?? 0) + suggestion.minutes;
    if (suggestion.kind === 'stop-earlier') { const m = Math.max(21 * 60, suggestion.before - 20) % 1440; override.bedtime = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; }
    if (suggestion.kind === 'split') {
      const task = assignmentsRef.current.filter((a) => a.status === 'open' && a.course === suggestion.course && !state.splits[a.id] && !state.sessions.some((s) => s.assignmentId === a.id)).sort((a, b) => (state.difficulty[b.id]?.minutes ?? 0) - (state.difficulty[a.id]?.minutes ?? 0))[0];
      if (task) splits = { ...splits, [task.id]: 2 };
    }
    commit((current) => ({ reports: { ...current.reports, [id]: { ...report, accepted: true } }, overrides: { ...current.overrides, [round]: override }, splits }));
  }, [commit]);

  if (!saved) return null;

  const resultFor = (session: FocusSession) => sessionResult(session, saved.sessions);
  const todayResults = saved.sessions
    .filter((s) => s.endedAt !== undefined && roundAt(s.startedAt)?.id === nextRound(clock).id)
    .map(resultFor)
    .filter((r): r is SessionResult => r !== null);
  const ratingToday = dailyRating(todayResults);

  const value: Focus = {
    installId: saved.installId,
    displayName: saved.displayName,
    group: saved.group,
    sessions: saved.sessions,
    current,
    allowanceLeft: Math.max(0, DAILY_ALLOWANCE_MINUTES - usedOn(saved.sessions, clock)),
    difficulty: saved.difficulty,
    plan,
    planError,
    error: actionError ?? syncError,
    clearError,
    unsentCount: saved.pending.length,
    leaderboard,
    lastBoard,
    report: saved.reports[lastClosedRound(clock).id] ?? null,
    acceptSuggestion,
    bedtime: saved.planner.settings.bedtime,
    nightlyCap: saved.planner.settings.dailyCapMinutes,
    setBedtime,
    leaderboardLoading,
    leaderboardError,
    resultFor,
    ratingToday,
    splits: saved.splits,
    canSplit,
    canUnsplit,
    splitAssignment,
    unsplitAssignment,
    startFocus,
    takeUnlock,
    pauseFocus,
    resumeFocus,
    syncExtensionUnlocks,
    finishFocus,
    applyChange,
    refreshLeaderboard,
    setDisplayName,
    surveyCycle: pickCycle(saved.sessions, clock).cycle,
    surveyDue: PREVIEW ? null : surveyDue(saved, clock),
    submitSurvey,
    calendar,
    setCalendarOn,
    places: saved.places,
    setPlaces,
  };

  return <FocusContext value={value}>{children}</FocusContext>;
}

export function useFocus() {
  const focus = useContext(FocusContext);
  if (!focus) throw new Error('useFocus needs a FocusProvider above it.');
  return focus;
}
