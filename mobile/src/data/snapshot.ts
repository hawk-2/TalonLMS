import { announcements, assignments } from './demo.ts';
import { addMinutes, DEFAULT_ESTIMATE } from './intelligence.ts';
import { minutesBetween } from './logic.ts';
import { weekDays } from './planner.ts';
import type {
  Announcement,
  Assignment,
  AssignmentGrade,
  AssignmentProgress,
  Material,
  Proposal,
  StudyBlock,
} from './types.ts';

export type AssignmentCapabilities = { readAssignment?: boolean; readProgress?: boolean; updateProgress?: boolean };

export type SourceStatus = {
  id: string;
  name: string;
  ok: boolean;
  reason?: 'permission' | 'unavailable';
  /** ISO time of the last successful read. */
  syncedAt?: string;
  capabilities?: AssignmentCapabilities;
};

export type Snapshot = {
  sources: SourceStatus[];
  assignments: Assignment[];
  announcements: Announcement[];
  /** Absent from a gateway that doesn't send class materials yet. */
  materials?: Material[];
};

export type LoadStatus = 'loading' | 'ready' | 'error';
export type DemoState = 'normal' | 'loading' | 'empty' | 'stale' | 'error';

export const demoSources: SourceStatus[] = [
  { id: 'merlin', name: 'Google Classroom', ok: true, syncedAt: '2026-12-14T08:12:00' },
  { id: 'corvus', name: 'Blackbaud', ok: true, syncedAt: '2026-12-14T09:04:00' },
];

export const staleSources = (sources: SourceStatus[]) => sources.filter((s) => !s.ok);

/** The demo records as they'd look in each state the design specifies. */
export function demoData(state: DemoState): Snapshot & { status: LoadStatus } {
  const full = { status: 'ready' as const, sources: demoSources, assignments, announcements };
  if (state === 'loading') return { ...full, status: 'loading', assignments: [], announcements: [] };
  if (state === 'error') return { ...full, status: 'error', assignments: [], announcements: [] };
  if (state === 'empty') {
    return { ...full, assignments: assignments.filter((a) => a.status !== 'open') };
  }
  if (state === 'stale') {
    const sources = demoSources.map((s) =>
      s.id === 'merlin' ? { ...s, ok: false, reason: 'permission' as const } : s,
    );
    return { ...full, sources };
  }
  return full;
}

const FIRST_SLOT = '16:00';
const LAST_END = '21:00';
const BREAK = 15;

/**
 * A plain scheduler for real records: open work due this week or next, soonest
 * first, in free afternoon time on or before its due date. Blocks are 45 minutes
 * unless the estimate says otherwise, with a break between them.
 */
export function proposeBlocks(
  list: Assignment[],
  blocks: StudyBlock[],
  today: string,
  estimates: Record<string, number> = {},
): Proposal[] {
  const days = [...weekDays(today), ...weekDays(addDays(today, 7))]
    .map((d) => d.date)
    .filter((d) => d >= today);
  const horizon = days[days.length - 1];
  const taken = blocks.map(({ date, start, end }) => ({ date, start, end }));
  const waiting = list
    .filter(
      (a) =>
        a.status === 'open' &&
        a.due &&
        a.due.date >= today &&
        a.due.date <= horizon &&
        !blocks.some((b) => b.assignmentId === a.id),
    )
    .sort((a, b) => `${a.due!.date} ${a.due!.time ?? '99'}`.localeCompare(`${b.due!.date} ${b.due!.time ?? '99'}`))
    .slice(0, 5);

  return waiting.flatMap((assignment) => {
    const length = estimates[assignment.id] ?? DEFAULT_ESTIMATE;
    for (const date of days.filter((d) => d <= assignment.due!.date)) {
      let start = FIRST_SLOT;
      for (const block of taken.filter((t) => t.date === date).sort((a, b) => a.start.localeCompare(b.start))) {
        if (minutesBetween(start, block.start) >= length + BREAK) break;
        if (block.end >= start) start = addMinutes(block.end, BREAK);
      }
      if (minutesBetween(start, LAST_END) < length) continue;
      taken.push({ date, start, end: addMinutes(start, length) });
      const note = assignment.due!.time ? 'Before its deadline.' : 'Due time unknown. Verify it in the LMS.';
      return [{ assignmentId: assignment.id, date, start, note }];
    }
    return [];
  });
}

function addDays(date: string, count: number) {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(y, m - 1, d + count);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

/**
 * Applies a new read without losing work from a source that failed: a missing
 * record there says nothing about whether the work still exists.
 */
export function keepCached(before: Snapshot | null, after: Snapshot): Snapshot {
  if (!before) return after;
  const lost = after.sources.filter(
    (s) => !s.ok && !after.assignments.some((a) => a.id.startsWith(`${s.id}:`)),
  );
  const fromLost = <T extends { id: string }>(items: T[]) =>
    items.filter((item) => lost.some((s) => item.id.startsWith(`${s.id}:`)));
  return {
    sources: after.sources.map((s) => ({
      ...s,
      syncedAt: s.syncedAt ?? before.sources.find((b) => b.id === s.id)?.syncedAt,
    })),
    assignments: [...after.assignments, ...fromLost(before.assignments)],
    announcements: [...after.announcements, ...fromLost(before.announcements)],
    materials: [...(after.materials ?? []), ...fromLost(before.materials ?? [])],
  };
}

// The same bounds the gateway applies. An older or odd reply can't push more than this through.
const TOPIC_MAX = 120;
const GRADE_MAX = 40;
const FEEDBACK_MAX = 1000;
const TEXT_MAX = 1500;
const MATERIALS_MAX = 300;

const text = (value: unknown, limit: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : undefined;

function readGrade(value: unknown): AssignmentGrade | undefined {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const display = text(raw.display, GRADE_MAX);
  const feedback = text(raw.feedback, FEEDBACK_MAX);
  return display || feedback ? { ...(display ? { display } : {}), ...(feedback ? { feedback } : {}) } : undefined;
}

const PROGRESS: readonly unknown[] = ['not-started', 'in-progress', 'completed'];

function readAssignment(value: Assignment): Assignment {
  const { topic, grade, submittedText, progress, hasStudentAssignment, ...rest } = value as Assignment &
    Record<string, unknown>;
  const clean = {
    topic: text(topic, TOPIC_MAX),
    grade: readGrade(grade),
    submittedText: text(submittedText, TEXT_MAX),
    progress: PROGRESS.includes(progress) ? progress : undefined,
    hasStudentAssignment: typeof hasStudentAssignment === 'boolean' ? hasStudentAssignment : undefined,
  };
  return { ...rest, ...Object.fromEntries(Object.entries(clean).filter(([, v]) => v !== undefined)) } as Assignment;
}

function readMaterial(value: unknown): Material[] {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const { id, course } = raw;
  const title = text(raw.title, 120);
  if (typeof id !== 'string' || !id || typeof course !== 'string' || !title) return [];
  const topic = text(raw.topic, TOPIC_MAX);
  const body = text(raw.text, TEXT_MAX);
  return [{ id, course, title, ...(topic ? { topic } : {}), ...(body ? { text: body } : {}) }];
}

/**
 * One assignment with a new progress, and the status the gateway would derive from it: completed
 * is submitted, anything else is open, and returned work stays returned.
 */
export function withProgress(list: Assignment[], id: string, progress: AssignmentProgress): Assignment[] {
  return list.map((a) =>
    a.id === id
      ? {
          ...a,
          progress,
          status: a.status === 'returned' ? 'returned' : progress === 'completed' ? 'submitted' : 'open',
        }
      : a,
  );
}

/**
 * Takes the gateway's JSON as a snapshot. Topics, grades, submitted work, progress and materials are optional
 * and checked here; everything else is passed through as it always was.
 */
export function readSnapshot(value: unknown): Snapshot {
  if (!value || typeof value !== 'object') return value as Snapshot;
  const raw = value as Snapshot;
  const { materials, ...rest } = raw;
  return {
    ...rest,
    ...(Array.isArray(raw.assignments) ? { assignments: raw.assignments.map(readAssignment) } : {}),
    ...(Array.isArray(materials) ? { materials: materials.flatMap(readMaterial).slice(0, MATERIALS_MAX) } : {}),
  };
}
