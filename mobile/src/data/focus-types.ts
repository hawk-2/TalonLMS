import type { Due } from './types.ts';

/** Daily budget of soft-unlock minutes. */
export const DAILY_ALLOWANCE_MINUTES = 30;
/** Minutes of T0 a student needs in a day to rank. */
export const MIN_RANKED_T0 = 30;

export type UnlockSource = 'talon' | 'screen-time';

/** A few minutes of a distracting app taken during a session ("Take 10 min"). */
export type SoftUnlock = {
  id: string;
  /** Epoch milliseconds. */
  startedAt: number;
  minutes: number;
  source: UnlockSource;
  label?: string;
};

export type EndReason = 'submitted' | 'done' | 'abandoned';

export type FocusSession = {
  id: string;
  assignmentId: string;
  title: string;
  course: string;
  /** 1 to 10. */
  difficulty: number;
  /** Epoch milliseconds. */
  startedAt: number;
  endedAt?: number;
  endReason?: EndReason;
  unlocks: SoftUnlock[];
};

/** What the phone posts to the gateway when a session ends. */
export type SessionSummary = {
  id: string;
  assignmentId: string;
  course: string;
  /** Local calendar date the session started on, YYYY-MM-DD. */
  date: string;
  difficulty: number;
  /** Population minutes for this difficulty; null while the formulas are pending. */
  t0: number | null;
  focusedMinutes: number | null;
  wastedMinutes: number | null;
  unlockCount: number;
  unlockMinutes: number;
  endReason: EndReason;
  startedAt: number;
  endedAt: number;
};

export type LeaderboardRow = {
  rank: number;
  name: string;
  /** Null while the formulas are pending or the student hasn't qualified. */
  rating: number | null;
  focusPercent: number | null;
  minutesWorked: number;
  streak: number;
  qualifies: boolean;
  isMe?: boolean;
};

export type Leaderboard = {
  group: string;
  date: string;
  rows: LeaderboardRow[];
  formulasPending: boolean;
};

export type DifficultyEstimate = {
  assignmentId: string;
  difficulty: number;
  minutes: number;
  reason: string;
  /** True when the model was unavailable and D = 5 was used. */
  fallback: boolean;
};

/** A planner change the AI parsed from a chat request. */
export type PlanEvent =
  | { type: 'break'; minutes: number; label?: string }
  | { type: 'protect'; date?: string; start: string; end: string; label: string }
  | { type: 'skip'; assignmentId: string }
  | { type: 'cap'; minutes: number };

export type PlanEventReply = { event: PlanEvent | null; explanation: string };

/** Time work never takes: sleep, meals, downtime. Times are local HH:MM. */
export type ProtectedBlock = { id: string; date: string; start: string; end: string; label: string };

export type PlanTask = {
  assignmentId: string;
  title: string;
  course: string;
  due?: Due;
  remainingMinutes: number;
};

export type PlannedBlock = {
  id: string;
  assignmentId?: string;
  title: string;
  date: string;
  start: string;
  end: string;
  kind: 'work' | 'break' | 'protected';
};

export type PlanSettings = {
  /** Local HH:MM. Nothing is planned after it. */
  bedtime: string;
  dailyCapMinutes: number;
  minBlockMinutes: number;
  maxBlockMinutes: number;
  shortBreakMinutes: number;
};

/** What the student has changed about their day. */
export type PlannerState = {
  protectedBlocks: ProtectedBlock[];
  settings: PlanSettings;
  /** Assignments the student skipped for today. */
  skipped: string[];
};

export type DayPlan = {
  blocks: PlannedBlock[];
  /** Assignment IDs that can't fit before they're due. */
  atRisk: string[];
  now?: PlannedBlock;
  next?: PlannedBlock;
};
