import { assignmentBody, pickSources, type RequestSource } from './chat-live.ts';
import type { Announcement, Assignment } from './types.ts';

/** Something the person chose to put in front of the model, kept until they remove it. */
export type Pin = {
  id: string;
  kind: 'assignment' | 'announcement' | 'note' | 'file';
  title: string;
  course: string;
  body: string;
  /** The assignment it came from, when it came from one. */
  ref?: string;
};

/** Which classes the chat draws on, plus anything pinned by hand. */
export type ChatContext = { all: boolean; courses: string[]; pins: Pin[] };

export const initialContext: ChatContext = { all: true, courses: [], pins: [] };

export const MAX_PINS = 6;
/** The service accepts 12 records; a few are left free for what the question itself turns up. */
const MAX_SENT = 10;
const PER_CLASS = 3;
export const MAX_FILE_CHARS = 4000;

export const selectedCourses = (context: ChatContext, allCourses: string[]) =>
  context.all ? allCourses : context.courses.filter((c) => allCourses.includes(c));

export function allClasses(context: ChatContext): ChatContext {
  return { ...context, all: true, courses: [] };
}

/** Adds or drops one class. Choosing every class is the same as "all classes". */
export function toggleCourse(context: ChatContext, course: string, allCourses: string[]): ChatContext {
  const current = selectedCourses(context, allCourses);
  const next = current.includes(course) ? current.filter((c) => c !== course) : [...current, course];
  if (allCourses.length > 0 && next.length === allCourses.length) return allClasses(context);
  return { ...context, all: false, courses: next };
}

export function contextLabel(context: ChatContext, allCourses: string[]) {
  const chosen = selectedCourses(context, allCourses);
  if (context.all || chosen.length === allCourses.length) return 'All classes';
  if (chosen.length === 0) return 'No classes';
  return chosen.length === 1 ? chosen[0] : `${chosen.length} classes`;
}

export function addPin(context: ChatContext, pin: Pin): ChatContext {
  if (context.pins.some((p) => p.id === pin.id)) return context;
  return { ...context, pins: [...context.pins, pin].slice(-MAX_PINS) };
}

export const removePin = (context: ChatContext, id: string): ChatContext => ({
  ...context,
  pins: context.pins.filter((p) => p.id !== id),
});

export const assignmentPin = (a: Assignment, today: string): Pin => ({
  id: `assignment:${a.id}`,
  kind: 'assignment',
  title: a.title,
  course: a.course,
  body: assignmentBody(a, today),
  ref: a.id,
});

export const announcementPin = (n: Announcement): Pin => ({
  id: `announcement:${n.id}`,
  kind: 'announcement',
  title: 'Announcement',
  course: n.course,
  body: n.text,
});

export const notePin = (text: string, id: string): Pin => ({
  id: `note:${id}`,
  kind: 'note',
  title: 'My note',
  course: '',
  body: text.trim(),
});

/** Only text can be read. `clipped` says whether the file was cut to fit. */
export function filePin(name: string, text: string, id: string): { pin: Pin; clipped: boolean } {
  const clipped = text.length > MAX_FILE_CHARS;
  return {
    clipped,
    pin: {
      id: `file:${id}`,
      kind: 'file',
      title: name,
      course: '',
      body: text.slice(0, MAX_FILE_CHARS),
    },
  };
}

/**
 * What goes with one question: everything pinned, then the best-matching records from each chosen
 * class. Classes take turns, so a busy class can't crowd out the others.
 */
export function sourcesFor(
  question: string,
  context: ChatContext,
  allCourses: string[],
  assignments: Assignment[],
  announcements: Announcement[],
  today: string,
): RequestSource[] {
  const pinned: RequestSource[] = context.pins.map((p) => ({
    title: p.title,
    course: p.course,
    body: p.body,
    ref: p.ref,
  }));
  const room = Math.max(0, MAX_SENT - pinned.length);
  const lists = selectedCourses(context, allCourses).map((course) =>
    pickSources(question, course, assignments, announcements, today)
      .filter((s) => !s.ref || !context.pins.some((p) => p.ref === s.ref))
      .slice(0, PER_CLASS),
  );
  const turns: RequestSource[] = [];
  for (let i = 0; i < PER_CLASS; i += 1) for (const list of lists) if (list[i]) turns.push(list[i]);
  return [...pinned, ...turns.slice(0, room)];
}
