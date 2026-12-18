// One evening's competition: when a round opens and closes.

export type Round = {
  /** YYYY-MM-DD of the day it opened. */
  id: string;
  opensAt: number;
  closesAt: number;
};

const WEEKDAY_OPEN_HOUR = 15;
const WEEKEND_OPEN_HOUR = 9;
const CLOSE_HOUR = 8;

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes after local midnight. */
export function minuteOf(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

/** Local calendar date, YYYY-MM-DD. */
function dateOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The round that opened on the local day holding `now`. */
function roundOpeningOn(now: number): Round {
  const d = new Date(now);
  const day = d.getDay();
  const openingHour = day === 0 || day === 6 ? WEEKEND_OPEN_HOUR : WEEKDAY_OPEN_HOUR;
  // Built from local parts, so a round across a daylight saving change is an hour shorter or longer.
  const opensAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), openingHour).getTime();
  const closesAt = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, CLOSE_HOUR).getTime();
  return { id: dateOf(opensAt), opensAt, closesAt };
}

/** The start of the local day before the one holding `ms`. */
function dayBefore(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime();
}

/** The round in progress, or null between 8 am and the opening time. */
export function roundAt(now: number): Round | null {
  const today = roundOpeningOn(now);
  // From midnight to 8 am still belongs to the round that opened the evening before.
  if (now < today.opensAt) {
    const yesterday = roundOpeningOn(dayBefore(now));
    return now < yesterday.closesAt ? yesterday : null;
  }
  return today;
}

/** The most recent round that has closed. */
export function lastClosedRound(now: number): Round {
  const yesterday = roundOpeningOn(dayBefore(now));
  return yesterday.closesAt <= now ? yesterday : roundOpeningOn(dayBefore(dayBefore(now)));
}

/** The round in progress, or the next one to open. */
export function nextRound(now: number): Round {
  return roundAt(now) ?? roundOpeningOn(now);
}
