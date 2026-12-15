import { selectedCourses, type ChatContext, type Pin } from './chat-context.ts';
import type { SourceRef } from './chat-live.ts';
import type { Announcement, Assignment } from './types.ts';

/** One record the study helper's tools can read. The ids are short so replies can cite them. */
export type WorkspaceItem = {
  id: string;
  kind: 'assignment' | 'announcement' | 'note' | 'file';
  course: string;
  title: string;
  due?: string;
  posted?: string;
  status?: Assignment['status'];
  points?: number;
  text?: string;
  resources?: string[];
};

/** Everything the tools may read for one question. It is not put in the prompt. */
export type Workspace = { today: string; focus: string; items: WorkspaceItem[] };

/** The workspace, plus what each id points back to, so citations can link to the assignment. */
export type Prepared = { workspace: Workspace; refs: Record<string, SourceRef> };

// How much leaves the phone. The model reads little of it, but all of it travels once a question.
const RECENT_DAYS = 45;
const NEWS_PER_CLASS = 5;
const SIZE_LIMIT = 150_000;
const TEXT_STEPS = [1200, 500, 200, 0];

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000);

function dueText(a: Assignment) {
  if (!a.due) return undefined;
  return a.due.time ? `${a.due.date} ${a.due.time}` : a.due.date;
}

const cut = (text: string | undefined, limit: number) => (text ? text.trim().slice(0, limit) : undefined);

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
): Prepared {
  const chosen = selectedCourses(context, allCourses);
  const now = dayNumber(today);
  const pinnedRefs = new Set(context.pins.map((p) => p.ref).filter(Boolean));

  const build = (textLimit: number, openOnly: boolean): Prepared => {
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

    return { workspace: { today, focus, items }, refs };
  };

  for (const limit of TEXT_STEPS) {
    const prepared = build(limit, false);
    if (JSON.stringify(prepared.workspace).length <= SIZE_LIMIT) return prepared;
  }
  // Still too big: open work only, with the shortest text. The server accepts at most 250 records.
  const smallest = build(0, true);
  smallest.workspace.items = smallest.workspace.items.slice(0, 250);
  return smallest;
}

/** Matches the service's `[A3]` style citations back to the records the phone sent. */
export function citedFrom(cited: { id: string }[], refs: Record<string, SourceRef>): SourceRef[] {
  return cited.flatMap(({ id }) => (Object.hasOwn(refs, id) ? [refs[id]] : []));
}
