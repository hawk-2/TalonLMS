// Reads the phone's calendars (Apple Calendar on iPhone, which includes any Google or Outlook
// accounts added there). Events never leave the phone: they only feed the day planner.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { busySpans, dayStart, type CalendarSpan } from './calendar-spans';

type CalendarModule = typeof import('expo-calendar');

let loaded: CalendarModule | null | undefined;

/**
 * The native calendar module, or null. A build made before calendar support was added has no
 * native side. Loading the package there ends the app even inside a try, because the module loader
 * reports the error as fatal first, so ask for the native parts before loading it.
 */
function calendarModule(): CalendarModule | null {
  if (loaded !== undefined) return loaded;
  if (Platform.OS === 'web') return (loaded = null);
  if (!['ExpoCalendar', 'CalendarNext'].every((name) => requireOptionalNativeModule(name))) return (loaded = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = require('expo-calendar') as CalendarModule;
  } catch {
    loaded = null;
  }
  return loaded;
}

export const calendarSupported = () => calendarModule() !== null;

export type CalendarAccess = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function calendarAccess(): Promise<CalendarAccess> {
  const calendar = calendarModule();
  if (!calendar) return 'unsupported';
  try {
    const { status } = await calendar.getCalendarPermissions();
    return status === 'granted' || status === 'denied' ? status : 'undetermined';
  } catch {
    return 'unsupported';
  }
}

/** Shows the system prompt the first time. After a refusal, only the Settings app can change it. */
export async function askCalendarAccess(): Promise<CalendarAccess> {
  const calendar = calendarModule();
  if (!calendar) return 'unsupported';
  try {
    const { status } = await calendar.requestCalendarPermissions();
    return status === 'granted' || status === 'denied' ? status : 'undetermined';
  } catch {
    return 'unsupported';
  }
}

/** Busy spans on a local YYYY-MM-DD date, from every calendar on the phone. */
export async function readCalendarDay(date: string): Promise<CalendarSpan[]> {
  const calendar = calendarModule();
  if (!calendar) return [];
  const calendars = await calendar.getCalendars(calendar.EntityTypes.EVENT);
  if (!calendars.length) return [];
  const start = dayStart(date);
  const end = new Date(start.getTime() + 24 * 60 * 60_000);
  const events = await calendar.listEvents(calendars, start, end);
  return busySpans(events, date);
}
