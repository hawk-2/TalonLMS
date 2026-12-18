import type { Night, NightSession } from './night.ts';

export type Suggestion = {
  kind: 'phone-away' | 'more-time' | 'start-earlier' | 'split' | 'stop-earlier';
  course: string | null;
  minutes: number | null;
  before: number;
  total: number | null;
  round: string;
};

const minute = (ms: number) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes() + (d.getHours() < 8 ? 1440 : 0); };
const first = (n: Night) => Math.min(...n.sessions.map((s) => minute(s.startedAt)));
const last = (n: Night) => Math.max(...n.sessions.map((s) => minute(s.endedAt)));
const inClass = (n: Night, course: string | null) => n.sessions.filter((s) => s.course === course);

function candidates(n: Night): Suggestion[] {
  if (n.sessions.length < 2) return [];
  const out: Suggestion[] = [];
  const add = (kind: Suggestion['kind'], course: string | null, minutes: number | null, before: number, total: number | null = null) => out.push({ kind, course, minutes, before, total, round: n.round.id });
  const courses = [...new Set(n.sessions.map((s) => s.course))];
  const ranked = courses.map((course) => ({ course, count: inClass(n, course).reduce((a, s) => a + s.unlocks, 0) })).sort((a, b) => b.count - a.count);
  // Two unlocks identify a recurring interruption, provided one class stands out.
  if (ranked[0]?.count >= 2 && ranked[0].count > (ranked[1]?.count ?? 0)) add('phone-away', ranked[0].course, null, ranked[0].count, n.unlocks);
  const over = n.sessions.filter((s) => s.plannedMinutes !== null).sort((a, b) => (b.minutes - (b.plannedMinutes ?? 0)) - (a.minutes - (a.plannedMinutes ?? 0)))[0];
  // Eight minutes over an estimate is a meaningful planning miss.
  if (over && over.minutes - (over.plannedMinutes ?? 0) >= 8) add('more-time', over.course, over.minutes - (over.plannedMinutes ?? 0), over.minutes);
  // A start after 7 pm leaves less evening for homework.
  if (first(n) >= 19 * 60) add('start-earlier', null, 20, first(n));
  const longest = [...n.sessions].sort((a, b) => b.minutes - a.minutes)[0];
  // An hour in one block is long enough to try a split.
  if (longest.minutes >= 60) add('split', longest.course, null, longest.minutes);
  // Work after 11:30 pm is a concrete opportunity to stop earlier.
  if (last(n) >= 23 * 60 + 30) add('stop-earlier', null, 20, last(n));
  return out;
}

export function pickSuggestion(nights: Night[]): Suggestion | null {
  if (!nights.length) return null;
  const options = candidates(nights[0]);
  if (!options.length) return null;
  const previous = nights.slice(1, 3).map((n) => n.suggestion?.kind);
  return options.find((s) => !(previous.length === 2 && previous.every((k) => k === s.kind))) ?? options[0];
}

export function checkSuggestion(s: Suggestion, night: Night): { tried: boolean; before: number | null; after: number | null } {
  if (!night.sessions.length) return { tried: false, before: s.before, after: null };
  const sessions: NightSession[] = inClass(night, s.course);
  let after: number | null = null;
  switch (s.kind) {
    case 'phone-away': after = sessions.length ? sessions.reduce((a, item) => a + item.unlocks, 0) : null; break;
    case 'more-time': after = sessions.length ? Math.max(...sessions.map((item) => item.plannedMinutes ?? 0)) : null; break;
    case 'start-earlier': after = first(night); break;
    case 'split': after = sessions.length ? Math.max(...sessions.map((item) => item.minutes)) : null; break;
    case 'stop-earlier': after = last(night); break;
  }
  const tried = after !== null && (s.kind === 'phone-away' ? after < s.before : s.kind === 'more-time' ? after >= s.before : s.kind === 'split' ? sessions.length >= 2 && after < s.before : after <= s.before - 20);
  return { tried, before: s.before, after };
}

export function sentenceFor(s: Suggestion): string {
  switch (s.kind) {
    case 'phone-away': return `Leave your phone in another room during ${s.course}. It had ${s.before} of your ${s.total} unlocks.`;
    case 'more-time': return `Give ${s.course} ${s.minutes} more ${s.minutes === 1 ? 'minute' : 'minutes'} tonight.`;
    case 'start-earlier': return 'Start your first session 20 minutes earlier tonight.';
    case 'split': return `Split your largest ${s.course} assignment into smaller parts.`;
    case 'stop-earlier': return 'Stop working 20 minutes earlier tonight.';
  }
}
