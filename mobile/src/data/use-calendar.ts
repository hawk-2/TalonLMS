import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import type { CalendarSpan } from './calendar-spans';
import { askCalendarAccess, calendarAccess, readCalendarDay, type CalendarAccess } from './device-calendar';

// Events change while the app is in the background, so they're read again on return, and
// every few minutes while it stays open.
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
      void readCalendarDay(date)
        .then((next) => {
          if (!live) return;
          setSpans(next);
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
