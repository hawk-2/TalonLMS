import type { Announcement, Assignment, Due, Source, StudyBlock } from './types.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

export type Filter = 'all' | 'upcoming' | 'returned';

/** Parses YYYY-MM-DD as a local date, so the day never shifts with the timezone. */
export function parseDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function clock(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return {
    text: `${hours % 12 || 12}:${String(minutes).padStart(2, '0')}`,
    period: hours < 12 ? 'am' : 'pm',
  };
}

export function timeLabel(time: string) {
  const { text, period } = clock(time);
  return `${text} ${period}`;
}

export function timeRange(start: string, end: string) {
  const from = clock(start);
  const to = clock(end);
  const prefix = from.period === to.period ? from.text : `${from.text} ${from.period}`;
  return `${prefix} to ${to.text} ${to.period}`;
}

export function dateHeading(date: string) {
  const d = parseDate(date);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function dueLabel(due: Due | undefined, today: string) {
  if (!due) return 'No due date';
  const d = parseDate(due.date);
  const day =
    due.date === today
      ? 'Today'
      : `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return due.date === today && due.time ? `${day}, ${timeLabel(due.time)}` : day;
}

export function isUrgent(assignment: Assignment, today: string) {
  return assignment.status === 'open' && !!assignment.due && assignment.due.date <= today;
}

export function sortByDue(list: Assignment[]) {
  // Undated work goes last. Array sort is stable, so ties keep their order.
  const key = (a: Assignment) => (a.due ? `${a.due.date} ${a.due.time ?? '99:99'}` : '9999');
  return [...list].sort((a, b) => key(a).localeCompare(key(b)));
}

export function filterAssignments(list: Assignment[], filter: Filter, today: string) {
  const sorted = sortByDue(list);
  if (filter === 'returned') return sorted.filter((a) => a.status === 'returned');
  if (filter === 'upcoming') {
    return sorted.filter((a) => a.status === 'open' && (!a.due || a.due.date >= today));
  }
  return sorted;
}

export function courses(list: Assignment[]) {
  const found = new Map<string, { name: string; sources: Source[]; count: number }>();
  for (const a of list) {
    const course = found.get(a.course) ?? { name: a.course, sources: [], count: 0 };
    course.count += 1;
    if (!course.sources.includes(a.source)) course.sources.push(a.source);
    found.set(a.course, course);
  }
  return [...found.values()];
}

export function countWord(count: number) {
  return WORDS[count] ?? String(count);
}

export function plural(count: number, noun: string) {
  return `${noun}${count === 1 ? '' : 's'}`;
}

export function todaySummary(list: Assignment[], today: string) {
  const count = list.filter((a) => a.status === 'open' && a.due?.date === today).length;
  if (count === 0) return 'Nothing due tonight';
  return `${countWord(count)} ${plural(count, 'assignment')} due tonight`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The Monday and Sunday, as YYYY-MM-DD, of the week that holds `date`. */
export function weekBounds(date: string) {
  const d = parseDate(date);
  const monday = (offset: number) => {
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) + offset);
    return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  };
  return { first: monday(0), last: monday(6) };
}

/**
 * Two figures for the top of Home: open work due in this Monday-to-Sunday week, and everything
 * the school shows as submitted or returned.
 */
export function workSummary(list: Assignment[], today: string) {
  const { first, last } = weekBounds(today);
  return {
    dueThisWeek: list.filter((a) => a.status === 'open' && a.due && a.due.date >= first && a.due.date <= last)
      .length,
    finished: list.filter((a) => a.status !== 'open').length,
  };
}

export function needsStudyBlock(list: Assignment[], blocks: StudyBlock[], today: string) {
  return list.filter(
    (a) =>
      a.status === 'open' && a.due?.date === today && !blocks.some((b) => b.assignmentId === a.id),
  );
}

export function minutesBetween(start: string, end: string) {
  const [h1, m1] = start.split(':').map(Number);
  const [h2, m2] = end.split(':').map(Number);
  return (h2 - h1) * 60 + m2 - m1;
}

/** Announcements not yet seen, newest first; undated ones last. */
export function newAnnouncements(list: Announcement[], seen: string[]) {
  return list
    .filter((a) => !seen.includes(a.id))
    .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
}

export function newReturned(list: Assignment[], seen: string[]) {
  return list.filter((a) => a.status === 'returned' && !seen.includes(a.id));
}

/** 1st, 2nd, 3rd, 11th. */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
