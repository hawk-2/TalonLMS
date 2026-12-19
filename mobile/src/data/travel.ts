// Where the student has to be and how long it takes to get there. Pure: the place of an event
// never leaves the phone, so nothing here looks an address up.

/** What the student saved under Settings, "Getting around". */
export type Places = {
  home: string;
  school: string;
  /** Minutes between home and school. */
  commute: number;
  /** Minutes for a place Talon doesn't know. */
  other: number;
  /** When school ends each weekday, or null on a day with no school. */
  schoolEnd: Record<Weekday, string | null>;
  /** Minutes for one place, by its key from placeKey. */
  saved: Record<string, number>;
};

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const DEFAULT_PLACES: Places = {
  home: '',
  school: '',
  commute: 30,
  other: 30,
  schoolEnd: { mon: '15:00', tue: '15:00', wed: '15:00', thu: '15:00', fri: '15:00' },
  saved: {},
};

export type PlaceKind = 'none' | 'online' | 'home' | 'school' | 'other';
export type Place = { kind: PlaceKind; /** Groups events at the same place. Empty for none and online. */ key: string; name: string };

/** One trip on the plan. Times are local HH:MM on `date`. */
export type Trip = { id: string; title: string; start: string; end: string; date: string; kind: 'travel' };

const HOME_WORDS = ['home', 'house'];
const SCHOOL_WORDS = ['school', 'campus'];
/** Words that say nothing about which home or school it is. */
const GENERIC = new Set(['home', 'house', 'school', 'campus', 'high', 'hs', 'academy', 'middle', 'elementary', 'junior', 'senior']);
const ONLINE_WORDS = ['zoom', 'teams', 'webex', 'facetime', 'skype', 'phone', 'telephone', 'online', 'virtual', 'remote', 'webinar', 'livestream', 'telehealth'];
const ONLINE_PHRASES = ['google meet', 'video call', 'conference call', 'phone call', 'dial in', 'hangouts meet'];
const LINK = /https?:\/\/|www\.|\b[\w-]+\.(?:com|org|net|edu|gov|io|co|us|uk|ca)\b/i;
/** How addresses get shortened. */
const SHORT = new Map<string, string>([
  ['st', 'street'], ['ave', 'avenue'], ['av', 'avenue'], ['rd', 'road'], ['blvd', 'boulevard'], ['dr', 'drive'], ['ln', 'lane'],
  ['ct', 'court'], ['pl', 'place'], ['sq', 'square'], ['ter', 'terrace'], ['pkwy', 'parkway'], ['hwy', 'highway'], ['cir', 'circle'],
  ['apt', 'apartment'], ['ste', 'suite'], ['bldg', 'building'], ['rm', 'room'], ['fl', 'floor'], ['mt', 'mount'],
  ['n', 'north'], ['s', 'south'], ['e', 'east'], ['w', 'west'], ['ne', 'northeast'], ['nw', 'northwest'], ['se', 'southeast'], ['sw', 'southwest'],
]);
const HOME: Place = { kind: 'home', key: 'home', name: '' };
const SCHOOL: Place = { kind: 'school', key: 'school', name: '' };
/** Shortest visit home that's worth the trouble. */
const STAY_HOME = 30;
const MAX_NAME = 120;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY = 24 * 60;

const tokens = (text: string) => {
  const words = text.toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean);
  return words.map((word) => SHORT.get(word) ?? word).filter((word) => word !== 'the');
};

/** One spelling for a place, whatever its case, punctuation or abbreviations. */
export function placeKey(text: string) {
  return tokens(text).join(' ');
}

const hasPhrase = (text: string[], part: string[]) => {
  if (!part.length) return false;
  return text.some((_, index) => part.every((word, offset) => text[index + offset] === word));
};

/** True when a word is long enough to tell places apart. "Jo" or "St" alone would match too much. */
const telltale = (words: string[]) => words.some((word) => word.length >= 3 && Number.isNaN(Number(word)));

/** Whether `location` is the saved home or school: the same address, or a name it contains. */
function isNamed(words: string[], name: string, generics: string[]) {
  // "School", "At school" or "My home" means theirs, whatever they named it.
  const bare = words.filter((word) => word !== 'my' && word !== 'at');
  if (bare.length === 1 && generics.includes(bare[0])) return true;
  if (!name) return false;
  const saved = tokens(name);
  if (!saved.length) return false;
  if (words.join(' ') === saved.join(' ')) return true;
  let core = saved.filter((word) => !GENERIC.has(word));
  if (!core.length || !telltale(core)) return false;
  // One word is too little on its own: "Lincoln Park" isn't Lincoln High School.
  const enough = (part: string[]) => part.length > 1 || words.length === 1 || words.some((word) => GENERIC.has(word));
  if (hasPhrase(words, core)) return enough(core);
  // "Oak Street" is still "12 Oak Street" when the event leaves the number out. "90 Oak Street" isn't.
  if (!/^\d+$/.test(core[0]) || words.some((word) => /^\d+$/.test(word))) return false;
  core = core.slice(1);
  return telltale(core) && enough(core) && hasPhrase(words, core);
}

/** What kind of place an event's location is. */
export function classifyPlace(location: string | null | undefined, places: Places): Place {
  const name = location?.trim() ?? '';
  if (!name) return { kind: 'none', key: '', name };
  const words = tokens(name);
  const text = words.join(' ');
  const online =
    LINK.test(name) ||
    words.some((word) => ONLINE_WORDS.includes(word)) ||
    (words.includes('google') && words.includes('meet')) ||
    text === 'meet' ||
    ONLINE_PHRASES.some((phrase) => hasPhrase(words, tokens(phrase)));
  if (online) return { kind: 'online', key: '', name };
  if (isNamed(words, places.home, HOME_WORDS)) return { kind: 'home', key: 'home', name };
  if (isNamed(words, places.school, SCHOOL_WORDS)) return { kind: 'school', key: 'school', name };
  return { kind: 'other', key: placeKey(shortName(name)) || placeKey(name), name };
}

/** The minutes a place takes: the commute for home and school, the student's own figure, else the default. */
export function minutesFor(place: Place, places: Places): number {
  if (place.kind === 'home' || place.kind === 'school') return places.commute;
  if (place.kind === 'other' && Object.prototype.hasOwnProperty.call(places.saved, place.key)) return places.saved[place.key];
  return places.other;
}

/** What one trip blocks: the minutes and a 25% margin, at least 10 more, rounded up to 5. */
export function blockedMinutes(minutes: number) {
  const safe = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  return Math.ceil(Math.max(safe * 1.25, safe + 10) / 5) * 5;
}

/** Minutes between two places. Two places Talon doesn't know take the longer of their times. */
function between(from: Place, to: Place, places: Places): number {
  if (from.kind === to.kind && from.key === to.key) return 0;
  if (from.kind === 'home') return minutesFor(to, places);
  if (to.kind === 'home') return minutesFor(from, places);
  return Math.max(minutesFor(from, places), minutesFor(to, places));
}

/** The name of a place in a sentence: "Riverside Gym", not the whole address. */
export function shortName(location: string) {
  // iPhone calendars put the name on one line and the address on the next.
  return (location.split(/[,\n\r]/)[0]?.trim() || location.trim()).slice(0, 60);
}

/** When school ends on `date`, in minutes after midnight. Null on weekends and days off. */
export function schoolEndFor(date: string, places: Places): number | null {
  const [y, m, d] = date.split('-').map(Number);
  const day = WEEKDAYS[new Date(y, m - 1, d).getDay() - 1];
  const time = day ? places.schoolEnd[day] : null;
  if (!time || !TIME.test(time)) return null;
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

/** The other places in `events`, each once, in the order first seen. */
export function otherPlaces(events: { location?: string | null }[], places: Places): { key: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const event of events) {
    const place = classifyPlace(event.location, places);
    if (place.kind === 'other' && !seen.has(place.key)) seen.set(place.key, shortName(place.name));
  }
  return [...seen].map(([key, name]) => ({ key, name }));
}

/** Saved places, with defaults for anything missing or broken, so older data still loads. */
export function readPlaces(value: unknown): Places {
  const saved = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const minutes = (figure: unknown, fallback: number) =>
    typeof figure === 'number' && Number.isFinite(figure) ? Math.min(180, Math.max(0, Math.round(figure / 5) * 5)) : fallback;
  const name = (text: unknown) => (typeof text === 'string' ? text.trim().slice(0, MAX_NAME) : '');
  const ends = saved.schoolEnd && typeof saved.schoolEnd === 'object' ? (saved.schoolEnd as Record<string, unknown>) : {};
  const schoolEnd = {} as Record<Weekday, string | null>;
  for (const day of WEEKDAYS) {
    const time = ends[day];
    schoolEnd[day] = time === null ? null : typeof time === 'string' && TIME.test(time) ? time : DEFAULT_PLACES.schoolEnd[day];
  }
  const known: Record<string, number> = {};
  if (saved.saved && typeof saved.saved === 'object') {
    for (const [key, figure] of Object.entries(saved.saved)) {
      if (key && typeof figure === 'number' && Number.isFinite(figure)) known[key] = minutes(figure, DEFAULT_PLACES.other);
    }
  }
  return {
    home: name(saved.home),
    school: name(saved.school),
    commute: minutes(saved.commute, DEFAULT_PLACES.commute),
    other: minutes(saved.other, DEFAULT_PLACES.other),
    schoolEnd,
    saved: known,
  };
}

export type TripInput = {
  /** The evening's date, YYYY-MM-DD. */
  date: string;
  /** Located events of the evening, in minutes after its midnight. */
  events: { id: string; start: number; end: number; location?: string | null }[];
  /** Minutes after midnight, or null with no school that day. */
  schoolEnd: number | null;
  places: Places;
};

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** The calendar date of a minute offset from `date`'s midnight. */
export function tripDate(date: string, minutes: number) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d + Math.floor(minutes / DAY));
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/**
 * The trips to block for one evening: home after school, to each event with a place in time for
 * it to start, and home at the end. A trip the student can't make in time is cut short, never
 * negative. Also gives the minute the student is home after school, for the planner's start.
 */
export function planTrips({ date, events, schoolEnd, places }: TripInput): { trips: Trip[]; homeBy: number | null } {
  const located = events
    .map((event) => ({ ...event, place: classifyPlace(event.location, places) }))
    .filter((event) => event.place.kind !== 'none' && event.place.kind !== 'online')
    .sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  const trips: Trip[] = [];
  // A trip past midnight is cut at it, one block per calendar day.
  const add = (id: string, title: string, start: number, end: number) => {
    for (let from = start, part = 0; end > from; part += 1) {
      const to = Math.min(end, (Math.floor(from / DAY) + 1) * DAY);
      // Midnight reads 23:59, as the last minute of the day, like calendar events.
      trips.push({ id: part ? `${id}-${part}` : id, title, start: clock(from % DAY), end: to % DAY ? clock(to % DAY) : '23:59', date: tripDate(date, from), kind: 'travel' });
      from = to;
    }
  };

  const commute = blockedMinutes(places.commute);
  let where: Place | null = schoolEnd === null ? null : SCHOOL;
  let free = schoolEnd ?? -Infinity;
  let last = 'school';
  for (const event of located) {
    // Before anything is known, the student is taken to be home.
    if (!where) where = HOME;
    // An event that's over, or already started where the student wasn't, doesn't move them.
    // Except for leaving school early: an appointment that runs past the last bell is where the
    // student goes home from.
    const leftEarly = last === 'school' && where.kind === 'school' && event.start < free && event.end > free;
    if (event.end <= free || (event.start < free && !leftEarly)) continue;
    const target = event.place;
    if (leftEarly) {
      where = target;
      free = event.end;
      last = event.id;
      continue;
    }
    if (target.kind === where.kind && target.key === where.key) {
      free = event.end;
      last = event.id;
      continue;
    }
    const back = where.kind === 'home' ? 0 : blockedMinutes(between(where, HOME, places));
    const forth = blockedMinutes(between(HOME, target, places));
    const title = target.kind === 'home' ? 'Head home' : `Go to ${shortName(target.name)}`;
    if (where.kind !== 'home' && back + STAY_HOME + forth <= event.start - free) {
      add(`travel-home-${last}`, 'Head home', free, free + back);
      add(`travel-${event.id}`, title, event.start - forth, event.start);
    } else {
      add(`travel-${event.id}`, title, Math.max(free, event.start - blockedMinutes(between(where, target, places))), event.start);
    }
    where = target;
    free = event.end;
    last = event.id;
  }
  if (where && where.kind !== 'home') {
    add(`travel-home-${last}`, 'Head home', free, free + blockedMinutes(between(where, HOME, places)));
  }
  return { trips, homeBy: schoolEnd === null ? null : schoolEnd + commute };
}
