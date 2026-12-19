import type { Due } from './types.ts';

/** Daily budget of soft-unlock minutes. */
export const DAILY_ALLOWANCE_MINUTES = 30;
/** A session allows this many pauses. */
export const MAX_PAUSES = 2;
/** A pause ends by itself after this many minutes. */
export const MAX_PAUSE_MINUTES = 30;
/** An assignment can be split into this many equal parts, at least and at most. */
export const MIN_PARTS = 2;
export const MAX_PARTS = 4;
/** Minutes of T̂ a student needs in a day to rank. */
export const MIN_RANKED_T0 = 30;

export type UnlockSource = 'talon' | 'screen-time' | 'extension';

/** A few minutes of a distracting app taken during a session ("Take 10 min"). */
export type SoftUnlock = {
  id: string;
  /** Epoch milliseconds. */
  startedAt: number;
  minutes: number;
  source: UnlockSource;
  label?: string;
};

/** A laptop unlock the Chrome extension reported through the gateway. */
export type ExtensionUnlock = {
  id: string;
  minutes: number;
  /** Epoch milliseconds. */
  startedAt: number;
};

/** One slice of an assignment the student split into equal parts. Index counts from 1. */
export type SessionPart = { index: number; count: number };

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
  /** Set when the student split the assignment into equal parts and this session is one of them. */
  part?: SessionPart;
  /** The t0 posted for scoring, in whole minutes, fixed when the session ends. It is what the server ranks on. */
  plannedMinutes?: number;
};

/** What the phone posts to the gateway when a session ends. */
export type SessionSummary = {
  id: string;
  assignmentId: string;
  course: string;
  /** Local calendar date the session started on, YYYY-MM-DD. */
  date: string;
  round?: string;
  difficulty: number;
  /** The scoring t0 in whole minutes (scoringMinutes, divided by the part count for a part). Used for ranking and the rating. */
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
  /** The rating includes the extra for trying the morning report's suggestion. */
  bonus?: boolean;
};

export type Leaderboard = {
  group: string;
  date: string;
  rows: LeaderboardRow[];
  formulasPending: boolean;
  round?: string;
  final?: boolean;
};

export const RATING_VERSION = 2;

export type DifficultyEstimate = {
  version?: number;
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
  /** D, 1 to 10. Decides which work goes into the best focus hours. */
  difficulty?: number;
  /** Set when this task is one slice of an assignment the student split. */
  part?: SessionPart;
};

export type PlannedBlock = {
  id: string;
  assignmentId?: string;
  /** Set on work for one part of a split assignment. */
  part?: SessionPart;
  title: string;
  date: string;
  start: string;
  end: string;
  /** 'event' comes from the student's own calendar; the planner only works around it. */
  kind: 'work' | 'break' | 'protected' | 'event';
};

export type PlanSettings = {
  /** Local HH:MM. Nothing is planned before it. */
  workStart: string;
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

export type SurveySessions = '0' | '1' | '2-3' | '4+';
export type SurveyEstimate = 'much-shorter' | 'bit-short' | 'about-right' | 'bit-long' | 'much-longer';
export type SurveyHonesty = 'always' | 'mostly' | 'sometimes' | 'rarely';

/** The mock competition's survey answers. Free text is at most 1000 characters and may be empty. */
export type SurveyAnswers = {
  sessions: SurveySessions;
  estimate: SurveyEstimate;
  fair: string;
  honesty: SurveyHonesty;
  /** 1 to 5. */
  push: 1 | 2 | 3 | 4 | 5;
  timing: string;
  confusing: string;
  change: string;
};

/** What the phone posts to /v1/survey. */
export type SurveyBody = {
  /** The day being reviewed, YYYY-MM-DD. */
  cycle: string;
  displayName: string;
  answers: SurveyAnswers;
};
