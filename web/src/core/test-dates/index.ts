import type { Clock } from "../clock/index.ts";
import type { TestDate } from "../records/index.ts";

export interface DateSource {
  id: string;
  course: string;
  text: string;
  postedAt: string;
  where: string;
}
export interface Candidate {
  course: string;
  date: string;
  kind: "test" | "quiz";
  sentence: string;
}
export interface ZonedTestDate extends TestDate {
  timeZone: string;
}
export type Proposer = (source: DateSource, timeZone: string) => Promise<Candidate[] | null>;
const dayMs = 86_400_000;
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const dayString = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Format an instant in the student's zone; calendar arithmetic below uses abstract days. */
export function calendarDay(instant: Date, timeZone: string): string {
  if (typeof timeZone !== "string" || !timeZone || /^[+-]/.test(timeZone))
    throw new RangeError("Use an IANA time zone");
  const parts = new Intl.DateTimeFormat("en-US-u-ca-iso8601-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")?.padStart(4, "0")}-${part("month")}-${part("day")}`;
}
const validDay = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(`${s}T00:00:00Z`)) &&
  dayString(Date.parse(`${s}T00:00:00Z`)) === s;
const datePattern =
  /\b(?:\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|(?:this|next)\s+(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)|(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)|tomorrow)\b/gi;

/** Resolve explicit calendar dates and weekdays using the post's calendar date, not today's. */
export function datesInSentence(sentence: string, postedAt: string, timeZone: string): string[] {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(postedAt) || !Number.isFinite(Date.parse(postedAt)))
    return [];
  const postDay = calendarDay(new Date(postedAt), timeZone);
  if (!validDay(postDay)) return [];
  const base = Date.parse(`${postDay}T00:00:00Z`);
  const year = new Date(base).getUTCFullYear();
  return [...sentence.matchAll(datePattern)].flatMap(([match]) => {
    const lower = match.toLowerCase();
    if (lower === "tomorrow") return [dayString(base + dayMs)];
    if (/^\d/.test(lower)) return validDay(lower) ? [lower] : [];
    const parts = lower.split(/\s+/);
    const month = months.indexOf(parts[0]!);
    if (month >= 0) {
      const number = Number.parseInt(parts[1]!, 10);
      const explicitYear = parts[2] ? Number(parts[2].replace(",", "")) : year;
      const date = `${explicitYear.toString().padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
      return validDay(date) ? [date] : [];
    }
    const weekday = weekdays.indexOf(parts.at(-1)!);
    if (weekday < 0) return [];
    const delta = (weekday - new Date(base).getUTCDay() + 7) % 7;
    // “next” means the next calendar week; “this” means the current week.
    const shift =
      parts[0] === "next"
        ? weekday - new Date(base).getUTCDay() + 7
        : parts[0] === "this"
          ? weekday - new Date(base).getUTCDay()
          : delta;
    return [dayString(base + shift * dayMs)];
  });
}
function sentences(text: string): string[] {
  return (
    text
      .match(/[^.!?\n]+(?:[.!?]+|$)/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? []
  );
}
function kindOf(sentence: string): "test" | "quiz" | null {
  const match = /\b(test|quiz|exam)\b/i.exec(sentence);
  return match ? (match[1]!.toLowerCase() === "quiz" ? "quiz" : "test") : null;
}
/** A source must contain a whole sentence and its proposed date must be present in that sentence. */
export function validateCandidate(
  source: DateSource,
  candidate: Candidate,
  clock: Clock,
  timeZone: string,
  guess = false,
): ZonedTestDate | null {
  if (
    !candidate ||
    typeof candidate.sentence !== "string" ||
    candidate.course !== source.course ||
    !["test", "quiz"].includes(candidate.kind) ||
    kindOf(candidate.sentence) !== candidate.kind ||
    !sentences(source.text).includes(candidate.sentence)
  )
    return null;
  const dates = datesInSentence(candidate.sentence, source.postedAt, timeZone);
  const isMove = /\b(?:moved|changed|rescheduled|postponed)\b[\s\S]*\bfrom\b[\s\S]*\bto\b/i.test(
    candidate.sentence,
  );
  if (
    !validDay(candidate.date) ||
    !dates.includes(candidate.date) ||
    (isMove && (dates.length !== 2 || dates[1] !== candidate.date)) ||
    candidate.date < calendarDay(clock.now(), timeZone)
  )
    return null;
  return {
    course: source.course,
    date: candidate.date,
    timeZone,
    sentence: candidate.sentence,
    where: source.where,
    confirmed: false,
    kind: candidate.kind,
    guess,
    postedAt: source.postedAt,
  };
}
export function ruleCandidates(source: DateSource, timeZone: string): Candidate[] {
  return sentences(source.text).flatMap((sentence) => {
    const kind = kindOf(sentence);
    const dates = datesInSentence(sentence, source.postedAt, timeZone);
    return kind && dates.length
      ? [{ course: source.course, date: dates.at(-1)!, kind, sentence }]
      : [];
  });
}
/** Only an explicit “from ... to ...” change can replace an existing date. */
export function mergeTestDates(existing: ZonedTestDate[], found: ZonedTestDate[]): ZonedTestDate[] {
  const result = structuredClone(existing);
  for (const item of found) {
    const sameCourseKind = (entry: ZonedTestDate) =>
      entry.course.toLowerCase() === item.course.toLowerCase() &&
      entry.kind === item.kind &&
      entry.timeZone === item.timeZone;
    const duplicate = result.find((entry) => sameCourseKind(entry) && entry.date === item.date);
    const move = /\b(?:moved|changed|rescheduled|postponed)\b[\s\S]*\bfrom\b[\s\S]*\bto\b/i.test(
      item.sentence,
    );
    const dates =
      move && item.postedAt ? datesInSentence(item.sentence, item.postedAt, item.timeZone) : [];
    const old =
      dates.length === 2 && dates[1] === item.date
        ? result.find(
            (entry) =>
              sameCourseKind(entry) &&
              entry.date === dates[0] &&
              (!entry.postedAt || Date.parse(entry.postedAt) < Date.parse(item.postedAt!)),
          )
        : undefined;
    if (old) {
      if (duplicate) result.splice(result.indexOf(duplicate), 1);
      result[result.indexOf(old)] = { ...item, movedFrom: old.date, confirmed: false };
    } else if (
      !duplicate &&
      !result.some(
        (entry) =>
          sameCourseKind(entry) &&
          entry.movedFrom === item.date &&
          !!entry.postedAt &&
          !!item.postedAt &&
          Date.parse(entry.postedAt) > Date.parse(item.postedAt),
      )
    ) {
      result.push(structuredClone(item));
    }
  }
  return result;
}
/** Unconfirmed dates are exposed as probable; callers must not treat them as confirmed. */
export function planningDates(dates: ZonedTestDate[]): {
  confirmed: ZonedTestDate[];
  probably: ZonedTestDate[];
} {
  return {
    confirmed: dates.filter((d) => d.confirmed),
    probably: dates.filter((d) => !d.confirmed),
  };
}
export function confirmDate(entry: ZonedTestDate): ZonedTestDate {
  return { ...entry, confirmed: true };
}
export function fixDate(entry: ZonedTestDate, date: string, clock: Clock): ZonedTestDate {
  if (!validDay(date) || date < calendarDay(clock.now(), entry.timeZone))
    throw new RangeError("Date must be a real upcoming day");
  return { ...entry, date, confirmed: true };
}
export async function findTestDates(
  sources: DateSource[],
  clock: Clock,
  timeZone: string,
  propose?: Proposer,
  existing: ZonedTestDate[] = [],
): Promise<ZonedTestDate[]> {
  calendarDay(clock.now(), timeZone);
  let result = structuredClone(existing);
  for (const source of [...sources].sort(
    (a, b) => Date.parse(a.postedAt) - Date.parse(b.postedAt),
  )) {
    let candidates: Candidate[] | null = null;
    try {
      candidates = propose ? await propose(source, timeZone) : null;
    } catch {
      candidates = null;
    }
    const guess = !Array.isArray(candidates);
    const found = (guess ? ruleCandidates(source, timeZone) : candidates!).flatMap((candidate) => {
      const validated = validateCandidate(source, candidate, clock, timeZone, guess);
      return validated ? [validated] : [];
    });
    result = mergeTestDates(result, found);
  }
  return result;
}
