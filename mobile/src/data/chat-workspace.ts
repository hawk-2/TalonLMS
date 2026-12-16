import { selectedCourses, type ChatContext, type Pin } from './chat-context.ts';
import type { SourceRef } from './chat-live.ts';
import type { Announcement, Assignment, Material } from './types.ts';

/** One record the study helper's tools can read. The ids are short so replies can cite them. */
export type WorkspaceItem = {
  id: string;
  kind: 'assignment' | 'announcement' | 'material' | 'note' | 'file';
  course: string;
  title: string;
  due?: string;
  posted?: string;
  status?: Assignment['status'];
  points?: number;
  text?: string;
  resources?: string[];
  /** The unit an assignment or material belongs to. */
  topic?: string;
  /** What the teacher graded it, as the school shows it. Assignments only. */
  grade?: string;
  /** The teacher's comment on the assignment. */
  feedback?: string;
  /** The student's own earlier submission. */
  submitted?: string;
};

/** Everything the tools may read for one question. It is not put in the prompt. */
export type Workspace = { today: string; focus: string; items: WorkspaceItem[] };

/** The workspace, plus what each id points back to, so citations can link to the assignment. */
export type Prepared = { workspace: Workspace; refs: Record<string, SourceRef> };

// How much leaves the phone. The model reads little of it, but all of it travels once a question.
const RECENT_DAYS = 45;
const NEWS_PER_CLASS = 5;
const SIZE_LIMIT = 150_000;
// The service takes at most this many records.
const MAX_ITEMS = 250;
const MAX_MATERIALS = 40;
/**
 * How much text each record keeps, from most to least. Teacher comments, earlier submissions and
 * materials shrink and then go before instructions do, and all of them before any assignment is dropped.
 */
const STEPS = [
  { text: 1200, feedback: 1000, submitted: 1000, material: 600 },
  { text: 1200, feedback: 400, submitted: 300, material: 300 },
  { text: 500, feedback: 150, submitted: 0, material: 150 },
  { text: 200, feedback: 0, submitted: 0, material: 0 },
  { text: 0, feedback: 0, submitted: 0, material: 0 },
];

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000);

function dueText(a: Assignment) {
  if (!a.due) return undefined;
  return a.due.time ? `${a.due.date} ${a.due.time}` : a.due.date;
}

const cut = (text: string | undefined, limit: number) => (text ? text.trim().slice(0, limit) : undefined);

/** `{ key: value }` when there is something to send, so records without it stay as they were. */
const given = <K extends string>(key: K, value: string | undefined) =>
  (value ? { [key]: value } : {}) as { [P in K]?: string };

/**
 * The records for the classes the person chose, plus anything they pinned. Open work is always
 * included; finished work only if it is recent, so months of old term work don't travel. The size
 * shrinks step by step (shorter instructions, then only open work) until it fits.
 */
export function workspaceFor(
  context: ChatContext,
  allCourses: string[],
  assignments: Assignment[],
  announcements: Announcement[],
  today: string,
  focus = '',
  materials: Material[] = [],
): Prepared {
  const chosen = selectedCourses(context, allCourses);
  const now = dayNumber(today);
  const pinnedRefs = new Set(context.pins.map((p) => p.ref).filter(Boolean));

  const build = (step: (typeof STEPS)[number], openOnly: boolean): Prepared => {
    const textLimit = step.text;
    const work = assignments
      .filter((a) => chosen.includes(a.course) || pinnedRefs.has(a.id))
      .filter((a) => {
        if (a.status === 'open') return true;
        if (openOnly) return false;
        return a.due ? now - dayNumber(a.due.date) <= RECENT_DAYS : false;
      })
      // The chat's own class first, then by class and due date, so ids stay the same between questions.
      .sort(
        (a, b) =>
          Number(b.course === focus) - Number(a.course === focus) ||
          a.course.localeCompare(b.course) ||
          (a.due?.date ?? '9999').localeCompare(b.due?.date ?? '9999') ||
          a.id.localeCompare(b.id),
      );

    const items: WorkspaceItem[] = [];
    const refs: Record<string, SourceRef> = {};
    work.forEach((a, index) => {
      const id = `A${index + 1}`;
      items.push({
        id,
        kind: 'assignment',
        course: a.course,
        title: a.title,
        due: dueText(a),
        status: a.status,
        points: a.points,
        text: cut(a.instructions, textLimit),
        resources: a.resources?.slice(0, 8),
        ...given('topic', a.topic),
        ...given('grade', a.grade?.display),
        ...given('feedback', cut(a.grade?.feedback, step.feedback)),
        ...given('submitted', cut(a.submittedText, step.submitted)),
      });
      refs[id] = { id, title: a.title, course: a.course, ref: a.id };
    });

    let news = 0;
    for (const course of chosen) {
      for (const n of announcements.filter((x) => x.course === course).slice(-NEWS_PER_CLASS).reverse()) {
        news += 1;
        const id = `N${news}`;
        items.push({ id, kind: 'announcement', course, title: 'Announcement', posted: n.postedAt?.slice(0, 10), text: cut(n.text, Math.min(textLimit, 600) || 0) });
        refs[id] = { id, title: 'Announcement', course };
      }
    }

    context.pins
      .filter((p: Pin) => p.kind === 'note' || p.kind === 'file')
      .forEach((p, index) => {
        const id = `P${index + 1}`;
        items.push({ id, kind: p.kind as 'note' | 'file', course: '', title: p.title, text: cut(p.body, 1800) });
        refs[id] = { id, title: p.title, course: '' };
      });

    // Materials come last, so they are the first records to go when there are too many.
    const units = new Set(work.flatMap((a) => (a.topic ? [`${a.course}\n${a.topic}`] : [])));
    const shared = materials
      .filter((m) => chosen.includes(m.course))
      .sort(
        (a, b) =>
          Number(b.course === focus) - Number(a.course === focus) ||
          Number(units.has(`${b.course}\n${b.topic}`)) - Number(units.has(`${a.course}\n${a.topic}`)) ||
          a.course.localeCompare(b.course) ||
          (a.topic ?? '').localeCompare(b.topic ?? '') ||
          a.title.localeCompare(b.title) ||
          a.id.localeCompare(b.id),
      )
      .slice(0, Math.max(0, Math.min(MAX_MATERIALS, MAX_ITEMS - items.length)));
    shared.forEach((m, index) => {
      const id = `M${index + 1}`;
      items.push({
        id,
        kind: 'material',
        course: m.course,
        title: m.title,
        ...given('topic', m.topic),
        ...given('text', cut(m.text, step.material)),
      });
      refs[id] = { id, title: m.title, course: m.course };
    });

    return { workspace: { today, focus, items }, refs };
  };

  for (const step of STEPS) {
    const prepared = build(step, false);
    if (prepared.workspace.items.length <= MAX_ITEMS && JSON.stringify(prepared.workspace).length <= SIZE_LIMIT) {
      return prepared;
    }
  }
  // Still too big: open work only, with the shortest text. The service accepts at most 250 records.
  const smallest = build(STEPS[STEPS.length - 1], true);
  smallest.workspace.items = smallest.workspace.items.slice(0, MAX_ITEMS);
  return smallest;
}

/** Matches the service's `[A3]` style citations back to the records the phone sent. */
export function citedFrom(cited: { id: string }[], refs: Record<string, SourceRef>): SourceRef[] {
  return cited.flatMap(({ id }) => (Object.hasOwn(refs, id) ? [refs[id]] : []));
}

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

/**
 * The class a question is about, so the tutor can pull that class's unit, materials and feedback.
 * Only classes the person chose (or pinned) are considered: one chosen class wins, then the class
 * of the first pinned assignment, then the class of the one open or recent assignment whose title
 * best matches the question. When nothing stands out it returns '' and the tutor uses its tools.
 */
export function chatFocus(context: ChatContext, allCourses: string[], assignments: Assignment[], question: string): string {
  const chosen = selectedCourses(context, allCourses);
  if (chosen.length === 1) return chosen[0];
  const pinned = context.pins.find((p) => p.kind === 'assignment' && p.course);
  if (pinned) return pinned.course;
  const asked = words(question);
  const scored = assignments
    .filter((a) => chosen.includes(a.course))
    .map((a) => ({ course: a.course, score: [...words(a.title)].filter((w) => asked.has(w)).length }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return '';
  if (scored.length > 1 && scored[1].score === scored[0].score && scored[1].course !== scored[0].course) return '';
  return scored[0].course;
}
