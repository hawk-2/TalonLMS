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

import {
  estimateDifficulty,
  getLeaderboard,
  parsePlanEvent,
  postSession,
  setCurrentSession,
  type FocusApiConfig,
} from './focus-api';
import {
  completedPoints,
  expectedMinutes,
  sessionResult,
  sessionTimes,
  dailyRating,
  type CompletedPoint,
  type SessionResult,
} from './focus-formulas';
import {
  addUnlock,
  allowanceUsed,
  endSession,
  pauseSession,
  resumeSession,
  startSession,
  summarize,
} from './focus-session';
import {
  DAILY_ALLOWANCE_MINUTES,
  type DayPlan,
  type DifficultyEstimate,
  type EndReason,
  type FocusSession,
  type Leaderboard,
  type PlannerState,
  type SessionSummary,
} from './focus-types';
import { sortByDue } from './logic';
import { applyPlanEvent, initialPlannerState, planDay } from './plan-engine';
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
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  /** The local score for an ended session, or null when it can't be worked out. */
  resultFor: (session: FocusSession) => SessionResult | null;
  /** Today's rating from the sessions on this phone, or null with none. */
  ratingToday: number | null;
  /** Starts a session. Returns false when it couldn't start; `error` says why. */
  startFocus: (assignment: Assignment) => boolean;
  takeUnlock: (minutes: number) => boolean;
  /** Stops the timer for an offline break. Returns false when there is nothing to pause. */
  pauseFocus: () => boolean;
  resumeFocus: () => boolean;
  /** Ends the running session. Returns true when it ended. */
  finishFocus: (reason: EndReason) => Promise<boolean>;
  /** Turns a request like "dinner for an hour" into a plan change. Resolves with the explanation. */
  applyChange: (text: string) => Promise<string>;
  refreshLeaderboard: () => Promise<void>;
  setDisplayName: (name: string) => void;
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
    planner: old.planner && typeof old.planner === 'object' ? old.planner : base.planner,
    difficulty: old.difficulty && typeof old.difficulty === 'object' ? old.difficulty : {},
    pending: Array.isArray(old.pending) ? old.pending : [],
  };
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Unlock minutes used on a date, for when the shared function can't answer. */
function usedOn(sessions: FocusSession[], date: string) {
  try {
    return allowanceUsed(sessions, date);
  } catch {
    return sessions
      .flatMap((s) => s.unlocks)
      .filter((u) => localDate(u.startedAt) === date)
      .reduce((sum, u) => sum + u.minutes, 0);
  }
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
  now: number;
};

function buildPlan({ assignments, blocks, sessions, planner, difficulty, now }: PlanInputs) {
  try {
    const date = localDate(now);
    const history = completedPoints(sessions, completedChecker(sessions, assignments));
    const tasks = assignments
      .filter((a) => a.status === 'open')
      .map((a) => {
        const logged = sessions
          .filter((s) => s.assignmentId === a.id)
          .reduce((sum, s) => sum + sessionMinutes(s, now), 0);
        const level = difficulty[a.id]?.difficulty ?? DEFAULT_DIFFICULTY;
        return {
          assignmentId: a.id,
          title: a.title,
          course: a.course,
          due: a.due,
          remainingMinutes: Math.max(0, Math.round(expectedMinutes(level, history) - logged)),
        };
      });
    const workedMinutesToday = Math.round(
      sessions.filter((s) => localDate(s.startedAt) === date).reduce((sum, s) => sum + sessionMinutes(s, now), 0),
    );
    const plan = planDay({
      date,
      now: localTime(now),
      tasks,
      pinned: blocks.filter((b) => b.date === date),
      state: planner,
      workedMinutesToday,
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
    AsyncStorage.getItem(STORAGE_KEY)
      .then(restore)
      // Unreadable storage must not keep the app from opening.
      .catch(freshSaved)
      .then((next) => {
        savedRef.current = next;
        setSaved(next);
      });
  }, []);

  useEffect(() => {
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
    setLeaderboardLoading(true);
    try {
      setLeaderboard(await getLeaderboard(api, current.group, localDate(Date.now())));
      setLeaderboardError(null);
    } catch (caught) {
      setLeaderboardError(`The leaderboard couldn't load (${describe(caught)}).`);
    } finally {
      setLeaderboardLoading(false);
    }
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
        return !attempted.current.has(a.id) && (!known || known.fallback);
      });
    // The requests only change state after they settle.
    const timer = setTimeout(() => todo.forEach(rate), 0);
    return () => clearTimeout(timer);
  }, [loaded, assignments, rate]);

  // Unposted summaries go out when the app opens and when it comes back to the front.
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => void flush(), 0);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setClock(Date.now());
      void flush();
      // A running session may have ended at the LMS while the phone was away.
      const current = savedRef.current;
      if (current?.currentId) void refreshRef.current();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [loaded, flush]);

  const current = useMemo(
    () => saved?.sessions.find((s) => s.id === saved.currentId && s.endedAt === undefined) ?? null,
    [saved],
  );

  const finishFocus = useCallback(
    async (reason: EndReason) => {
      const snapshot = savedRef.current;
      const running = snapshot?.sessions.find((s) => s.id === snapshot.currentId && s.endedAt === undefined);
      if (!snapshot || !running) return false;
      const now = Date.now();
      let ended: FocusSession;
      let summary: SessionSummary;
      try {
        ended = endSession(running, now, reason);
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
    (assignment: Assignment) => {
      const snapshot = savedRef.current;
      if (!snapshot) return false;
      if (snapshot.currentId) {
        setActionError('Finish the session that is running before you start another.');
        return false;
      }
      const known = snapshot.difficulty[assignment.id];
      if (!known || known.fallback) rate(assignment);
      let session: FocusSession;
      try {
        session = startSession(
          {
            assignmentId: assignment.id,
            title: assignment.title,
            course: assignment.course,
            difficulty: known?.difficulty ?? DEFAULT_DIFFICULTY,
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

  const takeUnlock = useCallback(
    (minutes: number) => {
      const snapshot = savedRef.current;
      const running = snapshot?.sessions.find((s) => s.id === snapshot.currentId && s.endedAt === undefined);
      if (!snapshot || !running) return false;
      const now = Date.now();
      const left = DAILY_ALLOWANCE_MINUTES - usedOn(snapshot.sessions, localDate(now));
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

  const clearError = useCallback(() => setActionError(null), []);

  const { plan, error: planError } = useMemo(
    () =>
      saved
        ? buildPlan({
            assignments,
            blocks,
            sessions: saved.sessions,
            planner: saved.planner,
            difficulty: saved.difficulty,
            now: clock,
          })
        : { plan: null, error: null },
    [saved, assignments, blocks, clock],
  );

  if (!saved) return null;

  const resultFor = (session: FocusSession) => sessionResult(session, saved.sessions);
  const today = localDate(clock);
  const todayResults = saved.sessions
    .filter((s) => s.endedAt !== undefined && localDate(s.startedAt) === today)
    .map(resultFor)
    .filter((r): r is SessionResult => r !== null);
  const ratingToday = dailyRating(todayResults);

  const value: Focus = {
    installId: saved.installId,
    displayName: saved.displayName,
    group: saved.group,
    sessions: saved.sessions,
    current,
    allowanceLeft: Math.max(0, DAILY_ALLOWANCE_MINUTES - usedOn(saved.sessions, localDate(clock))),
    difficulty: saved.difficulty,
    plan,
    planError,
    error: actionError ?? syncError,
    clearError,
    unsentCount: saved.pending.length,
    leaderboard,
    leaderboardLoading,
    leaderboardError,
    resultFor,
    ratingToday,
    startFocus,
    takeUnlock,
    pauseFocus,
    resumeFocus,
    finishFocus,
    applyChange,
    refreshLeaderboard,
    setDisplayName,
  };

  return <FocusContext value={value}>{children}</FocusContext>;
}

export function useFocus() {
  const focus = useContext(FocusContext);
  if (!focus) throw new Error('useFocus needs a FocusProvider above it.');
  return focus;
}
