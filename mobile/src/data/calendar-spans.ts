// Turns the student's calendar events into busy spans for one day, for the planner to work
// around. Pure, so it runs in tests without the native calendar.

/** One event as the device calendar reports it. */
export type CalendarEventLike = {
  id?: string;
  title?: string;
  startDate?: Date | string;
  endDate?: Date | string;
  allDay?: boolean;
  /** 'free' events, like a reminder to themselves, don't block study time. */
  availability?: string;
  status?: string;
  /** Where it happens. It stays on the phone. */
  location?: string | null;
};

/** A busy stretch of the day, local HH:MM. */
export type CalendarSpan = { id: string; title: string; start: string; end: string; date?: string; location?: string };

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const DAY = 24 * 60;

/** Midnight at the start of a local YYYY-MM-DD date. */
export function dayStart(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * The events that take up time on `date`, clipped to that day and sorted by start. All-day
 * events (holidays, birthdays), events marked free, and cancelled events are left out.
 */
export function busySpans(events: CalendarEventLike[], date: string): CalendarSpan[] {
  const midnight = dayStart(date).getTime();
  const spans: CalendarSpan[] = [];
  for (const [index, event] of events.entries()) {
    if (event.allDay) continue;
    if (event.availability === 'free') continue;
    if (event.status === 'canceled' || event.status === 'cancelled') continue;
    const start = event.startDate === undefined ? NaN : new Date(event.startDate).getTime();
    const end = event.endDate === undefined ? NaN : new Date(event.endDate).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const from = Math.max(0, Math.floor((start - midnight) / 60_000));
    const to = Math.min(DAY - 1, Math.ceil((end - midnight) / 60_000));
    if (to <= from) continue;
    const place = event.location?.trim();
    spans.push({
      id: event.id || `event-${index}`,
      title: event.title?.trim() || 'Busy',
      start: hhmm(from),
      end: hhmm(to),
      ...(place ? { location: place } : {}),
    });
  }
  return spans.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}
