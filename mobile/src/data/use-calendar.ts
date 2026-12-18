import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { dayStart } from './calendar-spans';
import type { CalendarSpan } from './calendar-spans';
import { askCalendarAccess, calendarAccess, readCalendarDay, type CalendarAccess } from './device-calendar';

// Events change while the app is in the background, so they're read again on return, and
// every few minutes while it stays open.
function nextDate(date: string) {
  const day = dayStart(date);
  day.setDate(day.getDate() + 1);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

const RELOAD_MS = 5 * 60_000;

export type CalendarState = {
  /** The student turned it on, and the phone allows it. */
  on: boolean;
  access: CalendarAccess;
  /** Today's busy spans. Empty when off. */
  spans: CalendarSpan[];
  /** Why the events couldn't be read. Null when they could. */
  error: string | null;
};

/**
 * Today's calendar events for the planner. `wanted` is the student's choice, saved elsewhere;
 * `setWanted` saves a new one. Turning it on asks for access first and stays off if refused.
 */
export function useCalendarDay(date: string, wanted: boolean, setWanted: (on: boolean) => void) {
  const [access, setAccess] = useState<CalendarAccess>('undetermined');
  const [spans, setSpans] = useState<CalendarSpan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const on = wanted && access === 'granted';

  // Access can change in the Settings app at any time, so it's checked again on every return.
  useEffect(() => {
    let live = true;
    const check = () =>
      void calendarAccess().then((next) => {
        if (live) setAccess(next);
      });
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () =>
      void Promise.all([readCalendarDay(date), readCalendarDay(nextDate(date))])
        .then(([today, tomorrow]) => {
          if (!live) return;
          setSpans([...today.map((span) => ({ ...span, date })), ...tomorrow.filter((span) => span.start < '08:00').map((span) => ({ ...span, end: span.end > '08:00' ? '08:00' : span.end, date: nextDate(date) }))]);
          setError(null);
        })
        .catch(() => {
          if (live) setError("Talon couldn't read your calendar. It'll try again shortly.");
        });
    load();
    const timer = setInterval(load, RELOAD_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      live = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [on, date]);

  const turn = useCallback(
    async (next: boolean) => {
      if (!next) return setWanted(false);
      const granted = access === 'granted' ? access : await askCalendarAccess();
      setAccess(granted);
      setWanted(granted === 'granted');
    },
    [access, setWanted],
  );

  const state: CalendarState = { on, access, spans: on ? spans : [], error: on ? error : null };
  return { calendar: state, setCalendarOn: turn };
}
