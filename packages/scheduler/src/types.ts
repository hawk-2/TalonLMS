export type Due = { date: string; time?: string };
export type TaskPart = { index: number; count: number };
export type PlanTask = {
  assignmentId: string;
  title: string;
  due?: Due;
  remainingMinutes: number;
  part?: TaskPart;
};
export type StudyBlock = {
  id: string;
  assignmentId?: string;
  title?: string;
  date: string;
  start: string;
  end: string;
};
export type ProtectedBlock = { id: string; date: string; start: string; end: string; label: string };
export type PlanSettings = {
  workStart: string;
  bedtime: string;
  dailyCapMinutes: number;
  minBlockMinutes: number;
  maxBlockMinutes: number;
  shortBreakMinutes: number;
};
export type PlannerState = { protectedBlocks: ProtectedBlock[]; settings: PlanSettings; skipped: string[] };
export type PlanEvent =
  | { type: 'break'; minutes: number; label?: string }
  | { type: 'protect'; date?: string; start: string; end: string; label: string }
  | { type: 'skip'; assignmentId: string }
  | { type: 'cap'; minutes: number };
export type PlannedBlock = {
  id: string;
  assignmentId?: string;
  part?: TaskPart;
  title: string;
  date: string;
  start: string;
  end: string;
  kind: 'work' | 'break' | 'protected' | 'event';
};
export type UnplacedTask = { assignmentId: string; title: string; part?: TaskPart; due?: Due; minutes: number; reason: 'skipped' | 'not-fit' };
export type DayPlan = { blocks: PlannedBlock[]; atRisk: string[]; unplaced: UnplacedTask[]; now?: PlannedBlock; next?: PlannedBlock };
