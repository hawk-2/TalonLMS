// Preview mode: the app runs as a made-up student with no network and no sign-in, for design work.
// It is on only when EXPO_PUBLIC_TALON_PREVIEW is "1" at build time. On the web, ?at=HH:MM sets
// the clock to that time today, so every hour of the sky can be seen. A phone build has no address,
// so it takes the time from EXPO_PUBLIC_TALON_PREVIEW_AT.

import { defaultMinutes, difficultyOf } from './focus-formulas.ts';
import type { DifficultyEstimate, FocusSession, LeaderboardRow, PlanEvent, PlanEventReply } from './focus-types.ts';
import type { Estimates } from './intelligence.ts';
import type { SourceStatus } from './snapshot.ts';
import type { CalendarSpan } from './calendar-spans.ts';
import { lastClosedRound, type Round } from './rounds.ts';
import { DEFAULT_PLACES, type Places } from './travel.ts';
import type { Announcement, Assignment, StudyBlock } from './types.ts';

export const PREVIEW = process.env.EXPO_PUBLIC_TALON_PREVIEW === '1';

const MS_PER_MINUTE = 60_000;
const STORAGE_KEY = 'talon-preview-at';

/** Local calendar date, YYYY-MM-DD. */
function dateOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The HH:MM asked for in the page address, remembered for the rest of the tab's session. */
function requestedMinute(): number | null {
  let text: string | null = process.env.EXPO_PUBLIC_TALON_PREVIEW_AT ?? null;
  if (text === null) try {
    const query = new URLSearchParams(window.location.search).get('at');
    if (query) window.sessionStorage.setItem(STORAGE_KEY, query);
    text = query ?? window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  const match = /^(\d{1,2}):(\d{2})$/.exec(text ?? '');
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

type DateArgs =
  | []
  | [value: number | string | Date]
  | [year: number, monthIndex: number, date?: number, hours?: number, minutes?: number, seconds?: number, ms?: number];

function installClock(minute: number): void {
  const RealDate = globalThis.Date;
  const now = new RealDate();
  const target = new RealDate(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Math.floor(minute / 60),
    minute % 60,
  ).getTime();
  const shift = target - now.getTime();

  class PreviewDate extends RealDate {
    constructor(...args: DateArgs) {
      if (args.length === 0) super(RealDate.now() + shift);
      // Every other form is passed through untouched, so dates are still built from local parts.
      else super(...(args as unknown as [number | string | Date]));
    }

    static now(): number {
      return RealDate.now() + shift;
    }
  }

  // Dates made from local parts stay exact; only "now" moves.
  globalThis.Date = PreviewDate as DateConstructor;
}

type PreviewState = 'loading' | 'error' | 'offline' | 'empty' | 'long';

/** `?state=` in the page address shows a screen while it loads, after a failure, with nothing in it, or with far too much. */
export const PREVIEW_STATE: PreviewState | null = PREVIEW ? requestedState() : null;

function requestedState(): PreviewState | null {
  if (typeof window === 'undefined' || !window.location) return null;
  const query = new URLSearchParams(window.location.search).get('state');
  return query === 'loading' || query === 'error' || query === 'offline' || query === 'empty' || query === 'long' ? query : null;
}

const previewMinute = PREVIEW ? requestedMinute() : null;
if (previewMinute !== null) installClock(previewMinute);

/** The student's classes and the assignment each seeded session works on. */
const WORK: Record<string, { id: string; title: string; complexity: number; volume: number }> = {
  Chemistry: { id: 'corvus:chem-ps9', title: 'Problem set 9', complexity: 7, volume: 5 },
  'World History': { id: 'corvus:wh-reading', title: 'Source analysis', complexity: 4, volume: 6 },
  'Algebra II': { id: 'corvus:alg-ps', title: 'Chapter 6 problems', complexity: 5, volume: 7 },
  Spanish: { id: 'corvus:es-vocab', title: 'Short essay', complexity: 3, volume: 5 },
  English: { id: 'corvus:eng-reading', title: 'Reading check: chapters 4 and 5', complexity: 4, volume: 4 },
  'Computer Science': { id: 'corvus:cs-project', title: 'Hangman project', complexity: 8, volume: 6 },
};

type Seed = {
  course: string;
  /** Local time the session started. */
  start: [hour: number, minute: number];
  /** Task minutes. */
  task: number;
  /** Length of each unlock. */
  unlocks?: number[];
  /** Length of each pause. */
  pauses?: number[];
  planned: number;
};

/** A finished session: pauses, then half the task, the unlocks, then the rest of the task. */
function seeded(round: Round, seed: Seed, index: number): FocusSession {
  const [year, month, day] = round.id.split('-').map(Number);
  const startedAt = new Date(year, month - 1, day, seed.start[0], seed.start[1]).getTime();
  let cursor = startedAt;
  const pauses = (seed.pauses ?? []).map((minutes) => {
    const pause = { startedAt: cursor, endedAt: cursor + minutes * MS_PER_MINUTE };
    cursor = pause.endedAt;
    return pause;
  });
  cursor += Math.floor(seed.task / 2) * MS_PER_MINUTE;
  const work = WORK[seed.course];
  const unlocks = (seed.unlocks ?? []).map((minutes, at) => {
    const unlock = { id: `${round.id}-${index}-unlock-${at}`, startedAt: cursor, minutes, source: 'talon' as const };
    cursor += minutes * MS_PER_MINUTE;
    return unlock;
  });
  cursor += (seed.task - Math.floor(seed.task / 2)) * MS_PER_MINUTE;
  return {
    id: `${round.id}-${index}`,
    assignmentId: work.id,
    title: work.title,
    course: seed.course,
    difficulty: difficultyOf(work.complexity, work.volume),
    startedAt,
    endedAt: cursor,
    endReason: 'done',
    unlocks,
    pauses,
    plannedMinutes: seed.planned,
  };
}

/** The last night of the design, exactly. */
const LAST_NIGHT: Seed[] = [
  { course: 'Chemistry', start: [16, 10], task: 42, unlocks: [5], planned: 45 },
  { course: 'World History', start: [17, 5], task: 45, unlocks: [10, 5, 5], pauses: [8], planned: 35 },
  { course: 'Algebra II', start: [20, 20], task: 55, planned: 60 },
  { course: 'Spanish', start: [21, 30], task: 34, unlocks: [5], planned: 30 },
];

/** The five rounds before it, newest first. */
const EARLIER_NIGHTS: Seed[][] = [
  [
    { course: 'Chemistry', start: [16, 5], task: 38, unlocks: [5, 5], planned: 40 },
    { course: 'English', start: [17, 10], task: 30, planned: 30 },
  ],
  [
    { course: 'Algebra II', start: [16, 0], task: 48, unlocks: [10], planned: 45 },
    { course: 'Spanish', start: [17, 30], task: 25, unlocks: [5, 5], pauses: [5], planned: 30 },
    { course: 'World History', start: [20, 0], task: 40, unlocks: [5], planned: 35 },
  ],
  [
    { course: 'Computer Science', start: [15, 10], task: 55, planned: 50 },
    { course: 'English', start: [18, 0], task: 25, unlocks: [5], planned: 30 },
  ],
  [
    { course: 'World History', start: [16, 15], task: 35, unlocks: [5, 10, 5], planned: 40 },
    { course: 'Algebra II', start: [18, 0], task: 42, unlocks: [5], pauses: [6], planned: 45 },
  ],
  [
    { course: 'Chemistry', start: [16, 0], task: 28, unlocks: [5], planned: 30 },
    { course: 'Spanish', start: [17, 0], task: 33, planned: 30 },
    { course: 'English', start: [19, 30], task: 45, unlocks: [5, 5], pauses: [10], planned: 40 },
    { course: 'Algebra II', start: [20, 45], task: 30, unlocks: [5], planned: 35 },
  ],
];

/** Finished sessions for the last six rounds, and one earlier tonight after 5 pm. Nothing is running. */
export function previewSessions(now: number): FocusSession[] {
  const sessions: FocusSession[] = [];
  const latest = lastClosedRound(now);
  LAST_NIGHT.forEach((seed, index) => sessions.push(seeded(latest, seed, index)));
  let round: Round | null = latest;
  for (const night of EARLIER_NIGHTS) {
    // Each round before is the one that closed the morning after the previous one opened.
    const before: Round | null = round ? lastClosedRound(round.opensAt) : null;
    if (!before) break;
    night.forEach((seed, index) => sessions.push(seeded(before, seed, index)));
    round = before;
  }

  const [year, month, date] = dateOf(now).split('-').map(Number);
  const startedAt = new Date(year, month - 1, date, 16, 40).getTime();
  // It ended a little before now, so it never runs into the present.
  const task = Math.min(25, Math.floor((now - startedAt) / MS_PER_MINUTE) - 5);
  const pastFive = new Date(now).getHours() >= 17;
  if (pastFive && task >= 3) {
    const work = WORK.English;
    sessions.push({
      id: `${dateOf(now)}-tonight`,
      assignmentId: work.id,
      title: work.title,
      course: 'English',
      difficulty: difficultyOf(work.complexity, work.volume),
      startedAt,
      endedAt: startedAt + task * MS_PER_MINUTE,
      endReason: 'done',
      unlocks: [],
      pauses: [],
      plannedMinutes: 25,
    });
  }
  return sessions;
}

/** Records dated from today: about 11 assignments over 6 classes, 4 announcements and one block. */
type PreviewSaved = ReturnType<typeof previewRecords>;

/** The saved records of preview mode, or the part of them the asked-for state leaves. */
export function previewSaved(now: number): Omit<PreviewSaved, 'cache'> & { cache: PreviewSaved['cache'] | null } {
  const saved = previewRecords(now);
  if (PREVIEW_STATE === 'loading' || PREVIEW_STATE === 'error') return { ...saved, cache: null, liveBlocks: [] };
  if (PREVIEW_STATE === 'empty') return { ...saved, cache: { ...saved.cache, assignments: [], announcements: [] }, liveBlocks: [] };
  if (PREVIEW_STATE === 'long') {
    const stretch = (item: Assignment, copy: number): Assignment => ({
      ...item,
      id: copy ? `${item.id}-${copy}` : item.id,
      title: `${item.title}: comparing antidisestablishmentarianism across the nineteenth century`,
      course: `${item.course} Honors Section ${item.course.length} (Dr. Wolfeschlegelsteinhausen)`,
    });
    const assignments = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((copy) => saved.cache.assignments.map((item) => stretch(item, copy)));
    return { ...saved, cache: { ...saved.cache, assignments } };
  }
  return saved;
}

function previewRecords(now: number): {
  liveBlocks: StudyBlock[];
  estimates: Estimates;
  cache: { sources: SourceStatus[]; assignments: Assignment[]; announcements: Announcement[] };
  seen: string[];
  usernames: string[];
} {
  const today = dateOf(now);
  const dayFrom = (offset: number) => {
    const [year, month, date] = today.split('-').map(Number);
    return dateOf(new Date(year, month - 1, date + offset, 12).getTime());
  };
  const iso = (offset: number, hour: number) => {
    const [year, month, date] = today.split('-').map(Number);
    return new Date(year, month - 1, date + offset, hour).toISOString();
  };
  const source = 'Blackbaud' as const;
  const open = (progress: Assignment['progress']): Pick<Assignment, 'source' | 'status' | 'progress' | 'hasStudentAssignment'> => ({
    source,
    status: 'open',
    progress,
    hasStudentAssignment: true,
  });

  const assignments: Assignment[] = [
    {
      id: 'corvus:chem-ps9',
      title: 'Problem set 9',
      course: 'Chemistry',
      ...open('in-progress'),
      points: 20,
      due: { date: today, time: '23:59' },
      instructions: 'Problems 1 to 12 on stoichiometry. Show the setup for each one, then the answer with units.',
      resources: ['Stoichiometry review sheet.pdf'],
      topic: 'Unit 4',
    },
    {
      id: 'corvus:chem-lab',
      title: 'Lab: limiting reactants',
      course: 'Chemistry',
      ...open('not-started'),
      points: 50,
      due: { date: dayFrom(1), time: '08:00' },
      instructions: 'Finish the data table and answer the three conclusion questions in full sentences.',
      topic: 'Unit 4',
    },
    {
      id: 'corvus:wh-reading',
      title: 'Reading notes: chapter 7',
      course: 'World History',
      ...open('in-progress'),
      due: { date: today, time: '23:59' },
      instructions: 'Cornell notes for sections 7.1 and 7.2. At least one question in the margin for each page.',
      topic: 'Trade routes',
    },
    {
      id: 'corvus:wh-essay',
      title: 'Essay: the Silk Road',
      course: 'World History',
      ...open('not-started'),
      points: 100,
      due: { date: dayFrom(3), time: '08:00' },
      instructions:
        'Five paragraphs. Make one claim about how goods, ideas or diseases moved along the Silk Road and support it with at least three examples from class. Cite the textbook or a primary source for each example. Upload the draft, not the outline.',
      topic: 'Trade routes',
    },
    {
      id: 'corvus:alg-ps',
      title: 'Problem set 55',
      course: 'Algebra II',
      ...open('in-progress'),
      points: 15,
      due: { date: today, time: '23:59' },
      instructions: 'Problems 1 to 20, odd only.',
      topic: 'Quadratics',
    },
    {
      id: 'corvus:alg-review',
      title: 'Quadratics review',
      course: 'Algebra II',
      ...open('not-started'),
      due: { date: dayFrom(2), time: '23:59' },
      topic: 'Quadratics',
    },
    {
      id: 'corvus:es-vocab',
      title: 'Vocabulary quiz practice',
      course: 'Spanish',
      ...open('not-started'),
      due: { date: today, time: '23:59' },
      instructions: 'Write each word from list 6 in a sentence.',
    },
    {
      id: 'corvus:es-dialogue',
      title: 'Dialogue: la cafeteria',
      course: 'Spanish',
      ...open('not-started'),
      points: 25,
      due: { date: dayFrom(4), time: '23:59' },
      instructions: 'With a partner, eight lines each. Turn in one script with both names.',
    },
    {
      id: 'corvus:eng-essay',
      title:
        'Personal narrative final draft with cover letter, reflection questions and the graded rough draft attached for the writing conference',
      course: 'English',
      ...open('in-progress'),
      points: 100,
      due: { date: dayFrom(5), time: '08:00' },
      instructions:
        'Upload four things in one PDF: the final draft, a half page cover letter that explains two choices you made, the answers to the reflection questions from Monday, and the graded rough draft. Use 12 point type and double space. If your conference is Thursday, bring a printed copy as well.',
      topic: 'Narrative',
    },
    {
      id: 'corvus:cs-loops',
      title: 'Worksheet: loops and arrays',
      course: 'Computer Science',
      ...open('not-started'),
      points: 10,
      due: { date: dayFrom(-1), time: '23:59' },
      topic: 'Unit 3',
    },
    {
      id: 'corvus:eng-reading',
      title: 'Reading check: chapters 4 and 5',
      course: 'English',
      source,
      status: 'submitted',
      points: 10,
      due: { date: dayFrom(-1), time: '08:00' },
      submittedText: 'Chapter 4: the narrator lies to her mother about where she was.',
    },
    {
      id: 'corvus:cs-project',
      title: 'Hangman project',
      course: 'Computer Science',
      source,
      status: 'submitted',
      points: 50,
      due: { date: today, time: '23:59' },
      submittedText: 'Submitted Hangman.java',
    },
    {
      id: 'corvus:alg-test',
      title: 'Unit 4 test corrections',
      course: 'Algebra II',
      source,
      status: 'returned',
      points: 20,
      due: { date: dayFrom(-6), time: '23:59' },
      grade: { display: '18/20', feedback: 'Good corrections. Look at problem 6 again: the sign flips when you divide by a negative.' },
    },
  ];

  const announcements: Announcement[] = [
    {
      id: 'corvus:ann-chem',
      course: 'Chemistry',
      text: 'The limiting reactants lab report is due at the start of class tomorrow. Bring your goggles.',
      postedAt: iso(0, 8),
    },
    {
      id: 'corvus:ann-wh',
      course: 'World History',
      text: 'The Silk Road essay may be turned in until Friday without a late penalty.',
      postedAt: iso(-1, 14),
    },
    {
      id: 'corvus:ann-cs',
      course: 'Computer Science',
      text: 'Sign up for a Thursday help slot before the loops quiz. The sheet is outside room 214.',
      postedAt: iso(-1, 10),
    },
    {
      id: 'corvus:ann-alg',
      course: 'Algebra II',
      text: 'Problem set 55 is the last graded set before the break.',
      postedAt: iso(-2, 13),
    },
  ];

  return {
    // Placed by the student for tonight.
    liveBlocks: [{ id: 'preview-block', assignmentId: 'corvus:cs-loops', title: 'Worksheet: loops and arrays', date: today, start: '18:30', end: '19:00' }],
    estimates: { 'corvus:chem-ps9': 40, 'corvus:wh-reading': 30, 'corvus:alg-ps': 45 },
    cache: {
      sources: [
        {
          id: 'corvus',
          name: 'Blackbaud',
          ok: true,
          syncedAt: new Date(now).toISOString(),
          capabilities: { readAssignment: true, readProgress: true, updateProgress: true },
        },
      ],
      assignments,
      announcements,
    },
    seen: [],
    usernames: ['aperez'],
  };
}

const REASONS: Record<number, string> = {
  1: 'A single short answer.',
  2: 'A short piece with one or two steps.',
  3: 'A few short steps.',
  4: 'Several steps, but all routine.',
  5: 'A normal night of practice.',
  6: 'Several steps, and some are new.',
  7: 'New material with more than one step.',
  8: 'New material with several parts to keep straight.',
  9: 'A long piece that needs planning first.',
  10: 'A long project with many parts.',
};

/** Difficulty for an assignment, so nothing is asked of the service. `estimate` is the student's own guess. */
function estimateFor(assignment: Pick<Assignment, 'id' | 'course'>, estimate: number | undefined): DifficultyEstimate {
  const work = WORK[assignment.course];
  const complexity = work?.complexity ?? 5;
  const volume = work?.volume ?? 5;
  const difficulty = difficultyOf(complexity, volume);
  return {
    assignmentId: assignment.id,
    difficulty,
    minutes: Math.max(1, Math.round(estimate ?? defaultMinutes(difficulty))),
    complexity,
    volume,
    reason: REASONS[complexity] ?? REASONS[5],
    fallback: false,
  };
}

/** Difficulty for every open assignment. */
export function previewDifficulty(
  assignments: Pick<Assignment, 'id' | 'course'>[],
  estimates: Estimates = {},
): Record<string, DifficultyEstimate> {
  return Object.fromEntries(assignments.map((assignment) => [assignment.id, estimateFor(assignment, estimates[assignment.id])]));
}

/** The flock of the design: eight students, with Alex second. */
const FLOCK: Omit<LeaderboardRow, 'isMe'>[] = [
  { rank: 1, name: 'Maya', rating: 1131, minutesWorked: 201, focusPercent: null, streak: 0, qualifies: true },
  { rank: 2, name: 'Alex', rating: 1084, minutesWorked: 176, streak: 6, focusPercent: 93, qualifies: true },
  { rank: 3, name: 'Theo', rating: 1052, minutesWorked: 148, focusPercent: null, streak: 0, qualifies: true },
  { rank: 4, name: 'Priya', rating: 1017, minutesWorked: 162, focusPercent: null, streak: 0, qualifies: true },
  { rank: 5, name: 'Jonah', rating: 968, minutesWorked: 95, focusPercent: null, streak: 0, qualifies: true },
  { rank: 6, name: 'Elena', rating: 941, minutesWorked: 120, focusPercent: null, streak: 0, qualifies: true },
  { rank: 7, name: 'Sam', rating: 902, minutesWorked: 88, focusPercent: null, streak: 0, qualifies: true },
  { rank: 8, name: 'Kofi', rating: 861, minutesWorked: 64, focusPercent: null, streak: 0, qualifies: true },
];

const WORDS: Record<string, number> = { 'an hour': 60, 'a hour': 60, 'half an hour': 30, 'a half hour': 30 };

/** The made-up student's places: a 20 minute commute and practice after school on weekdays. */
export const PREVIEW_PLACES: Places = {
  ...DEFAULT_PLACES,
  home: '48 Maple Street',
  school: 'Corvus High School',
  commute: 20,
  saved: { 'riverside gym': 15 },
};

/** Tonight's made-up event with a place, so trips can be looked at. Weekends have none. */
export function previewCalendar(now: number): CalendarSpan[] {
  const weekday = new Date(now).getDay();
  if (weekday === 0 || weekday === 6) return [];
  return [{ id: 'preview-practice', title: 'Basketball practice', start: '17:00', end: '18:00', location: 'Riverside Gym, 900 Riverside Ave', date: dateOf(now) }];
}

/** Turns "dinner for an hour" or "practice ran 40 minutes late" into a break from now. */
export function previewPlanEvent(text: string, context: { date: string; now: string }): PlanEventReply {
  const lower = text.toLowerCase();
  let minutes = 0;
  for (const [phrase, value] of Object.entries(WORDS)) {
    if (lower.includes(phrase)) minutes = value;
  }
  const counted = /(\d+)\s*(?:min(?:ute)?s?|hours?|h)\b/.exec(lower);
  if (counted) minutes = Number(counted[1]) * (/h/.test(counted[0]) ? 60 : 1);
  if (!(minutes > 0)) {
    return { event: null, explanation: 'Talon could not find a length of time in that. Try "dinner for an hour".' };
  }
  // The word before "for" names the break: "dinner for an hour".
  const named = /([a-z][a-z ]*?)\s+(?:for|took|ran)\s/.exec(lower);
  const label = named ? named[1].trim() : '';
  const [hour, minute] = context.now.split(':').map(Number);
  const endTotal = Math.min(hour * 60 + minute + minutes, 23 * 60 + 59);
  const pad = (n: number) => String(n).padStart(2, '0');
  const end = `${pad(Math.floor(endTotal / 60))}:${pad(endTotal % 60)}`;
  const name = label ? label[0].toUpperCase() + label.slice(1) : 'Break';
  const event: PlanEvent = { type: 'break', minutes, label: name };
  return { event, explanation: `Set aside ${minutes} minutes for ${name} starting at ${context.now}. It ends at ${end}.` };
}

/** Made-up answers in place of the service: what the gateway would send back for this call. */
export async function previewReply(method: 'GET' | 'POST' | 'PUT', path: string, body: unknown): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (method === 'GET' && path.startsWith('/v1/leaderboard')) {
    const query = new URLSearchParams(path.slice(path.indexOf('?')));
    return {
      group: query.get('group') ?? '',
      date: query.get('date') ?? '',
      rows: FLOCK.map((row) => (row.name === 'Alex' ? { ...row, isMe: true } : row)),
      formulasPending: false,
      ...(query.get('round') ? { round: query.get('round'), final: query.get('round') === lastClosedRound(Date.now()).id } : {}),
    };
  }
  if (method === 'GET' && path === '/v1/focus/current') return { session: null };
  if (method === 'POST' && path === '/v1/plan/event') {
    const sent = body as { text?: unknown; date?: unknown; now?: unknown } | null;
    return previewPlanEvent(
      typeof sent?.text === 'string' ? sent.text : '',
      typeof sent?.date === 'string' && typeof sent.now === 'string' ? { date: sent.date, now: sent.now } : { date: '', now: '15:00' },
    );
  }
  if (method === 'POST' && path === '/v1/difficulty') {
    const sent = body as { assignment?: { id?: unknown; course?: unknown } } | null;
    const assignment = sent?.assignment;
    const id = typeof assignment?.id === 'string' ? assignment.id : '';
    const course = typeof assignment?.course === 'string' ? assignment.course : '';
    return id ? estimateFor({ id, course }, undefined) : null;
  }
  if (method === 'POST' && path === '/v1/report') return { win: null, experiment: null, tonight: null, source: 'code' };
  // Posting a session, a survey or the running session succeeds.
  return undefined;
}
