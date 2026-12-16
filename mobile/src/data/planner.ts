import { parseDate, timeRange } from './logic.ts';
import type { Assignment, StudyBlock } from './types.ts';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad = (n: number) => String(n).padStart(2, '0');

function isoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The Monday-to-Sunday week that holds `date`. */
export function weekDays(date: string) {
  const d = parseDate(date);
  const sinceMonday = (d.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday + i);
    return { date: isoDate(day), letter: LETTERS[day.getDay()], number: day.getDate() };
  });
}

export function longDate(date: string) {
  const d = parseDate(date);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function weekLabel(date: string) {
  const days = weekDays(date);
  const from = parseDate(days[0].date);
  const to = parseDate(days[6].date);
  const month = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  if (from.getFullYear() !== to.getFullYear()) {
    return `${month(from)}, ${from.getFullYear()} – ${month(to)}, ${to.getFullYear()}`;
  }
  if (from.getMonth() !== to.getMonth()) {
    return `${month(from)} – ${month(to)}, ${to.getFullYear()}`;
  }
  return `${month(from)}–${to.getDate()}, ${to.getFullYear()}`;
}

/**
 * Turns typed text into HH:MM. A 12-hour time needs AM or PM; a bare time is only
 * accepted when it can't be read two ways (13:00 and up, or a leading zero).
 */
export function parseTime(text: string) {
  const match = text.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m?\.?$/i);
  if (match) {
    const hours = Number(match[1]);
    const minutes = Number(match[2] ?? 0);
    if (hours < 1 || hours > 12 || minutes > 59) return null;
    const offset = match[3].toLowerCase() === 'p' ? 12 : 0;
    return `${pad((hours % 12) + offset)}:${pad(minutes)}`;
  }
  const bare = text.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!bare) return null;
  const hours = Number(bare[1]);
  const minutes = Number(bare[2]);
  const unambiguous = hours >= 13 || bare[1].startsWith('0');
  if (!unambiguous || hours > 23 || minutes > 59) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

/** Why a block can't be saved, or null when it can. */
export function blockProblem(
  draft: { date: string; start: string; end: string },
  blocks: StudyBlock[],
  assignments: Assignment[],
) {
  if (draft.end <= draft.start) return 'End time must be after the start time.';
  const clash = blocks.find(
    (b) => b.date === draft.date && draft.start < b.end && draft.end > b.start,
  );
  if (!clash) return null;
  const title =
    clash.title ?? assignments.find((a) => a.id === clash.assignmentId)?.title ?? 'another block';
  return `Overlaps ${title}, ${timeRange(clash.start, clash.end)}.`;
}

/** The blocks without the one with this id. An id nobody holds changes nothing. */
export const withoutBlock = (blocks: StudyBlock[], id: string) => blocks.filter((b) => b.id !== id);

export type AgendaEntry = {
  key: string;
  date: string;
  time?: string;
  end?: string;
  kind: 'block' | 'deadline';
  title: string;
  assignmentId?: string;
};

/** Study blocks and open deadlines on one day, earliest first, unknown times last. */
export function agendaFor(date: string, blocks: StudyBlock[], assignments: Assignment[]) {
  const titled = new Map(assignments.map((a) => [a.id, a.title]));
  const entries: AgendaEntry[] = [
    ...blocks
      .filter((b) => b.date === date)
      .map((b) => ({
        key: b.id,
        date,
        time: b.start,
        end: b.end,
        kind: 'block' as const,
        title: b.title ?? titled.get(b.assignmentId ?? '') ?? 'Study block',
        assignmentId: b.assignmentId,
      })),
    ...assignments
      .filter((a) => a.status === 'open' && a.due?.date === date)
      .map((a) => ({
        key: `due-${a.id}`,
        date,
        time: a.due!.time,
        kind: 'deadline' as const,
        title: a.title,
        assignmentId: a.id,
      })),
  ];
  return entries.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
}

/** A fresh value for the "saved" notice, so the same save isn't announced twice. */
export const saveStamp = () => String(Date.now());

/**
 * The first quarter hour at or after `from` with room for a block, so the form
 * doesn't open on a clash. Falls back to `from` when the day is full.
 */
export function freeStart(blocks: StudyBlock[], date: string, from: string, length: number) {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const sameDay = blocks.filter((b) => b.date === date);
  for (let at = minutes(from); at + length <= 22 * 60; at += 15) {
    if (!sameDay.some((b) => at < minutes(b.end) && at + length > minutes(b.start))) {
      return `${pad(Math.floor(at / 60))}:${pad(at % 60)}`;
    }
  }
  return from;
}
