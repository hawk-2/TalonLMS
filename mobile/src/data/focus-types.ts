import type { Due } from './types.ts';

/** Daily budget of soft-unlock minutes. */
export const DAILY_ALLOWANCE_MINUTES = 30;
/** Minutes of T̂ a student needs in a day to rank. */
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

/** A clean offline break. The timer stops for it; it isn't an unlock and doesn't count as distraction. */
export type Pause = {
  /** Epoch milliseconds. */
  startedAt: number;
  /** Absent while the pause is still open. */
  endedAt?: number;
};

export type EndReason = 'submitted' | 'done' | 'abandoned';

export type FocusSession = {
  id: string;
  assignmentId: string;
  title: string;
  course: string;
  /** 1 to 10, with one decimal place (D = 0.6·C + 0.4·V). */
  difficulty: number;
  /** Epoch milliseconds. */
  startedAt: number;
  endedAt?: number;
  endReason?: EndReason;
  unlocks: SoftUnlock[];
  pauses: Pause[];
  /** T̂ in whole minutes, fixed when the session ends. It is what the server ranks on. */
  plannedMinutes?: number;
};

/** What the phone posts to the gateway when a session ends. */
export type SessionSummary = {
  id: string;
  assignmentId: string;
  course: string;
  /** Local calendar date the session started on, YYYY-MM-DD. */
  date: string;
  difficulty: number;
  /** T̂ in whole minutes: the expected time for this assignment. Used for ranking and the rating. */
  t0: number;
  /** T_task in whole minutes: active time minus soft-unlock time. */
  focusedMinutes: number;
  /** T_distracted in whole minutes: time spent in soft unlocks. */
  wastedMinutes: number;
  unlockCount: number;
  unlockMinutes: number;
  endReason: EndReason;
  startedAt: number;
  endedAt: number;
};

export type LeaderboardRow = {
  rank: number;
  name: string;
  /** Null until the student has qualified. */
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
  /** 1 to 10, one decimal place. */
  difficulty: number;
  /** T_default(D) in minutes. */
  minutes: number;
  /** Complexity, an integer from 1 to 10. Absent on older replies. */
  complexity?: number;
  /** Volume, an integer from 1 to 10. Absent on older replies. */
  volume?: number;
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
