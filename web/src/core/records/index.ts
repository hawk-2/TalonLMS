/** Timestamps are ISO 8601 strings; durations are minutes. */
export interface Assignment {
  id: string;
  title: string;
  course: string;
  type: string;
  dueAt: string;
  instructions: string;
  schoolStatus: string;
  source: "school" | "own" | "sample";
}
export interface Estimate {
  assignmentId: string;
  /** Only on estimates made before Talon went first. */
  guessMinutes?: number;
  guessSetAt?: string;
  talonMinutes?: number;
  reason?: string;
  talonSetAt?: string;
  scoreMinutes?: number;
  shownMinutes?: number;
  range?: [number, number];
  rough?: boolean;
  thin?: boolean;
  rangeNote?: string;
  similarCount?: number;
  complexity?: number | null;
  volume?: number | null;
  kind?: "reading" | "problem set" | "writing" | "lab report" | "project" | "other";
  finalMinutes?: number;
  finalSetAt?: string;
}
export interface Block {
  id: string;
  kind: "homework" | "review";
  assignmentId?: string;
  topic?: string;
  start: string;
  end: string;
  locked: boolean;
  state: "planned" | "running" | "unconfirmed" | "done" | "moved";
  movedFrom?: string;
}
export interface FixedEvent {
  id: string;
  title: string;
  start: string;
  end: string;
}
export interface Break {
  id: string;
  start: string;
  plannedMinutes: number;
  actualEnd?: string;
}
export interface ConfirmedPlan {
  blocks: Block[];
  breaks: Break[];
}
export interface Flight {
  roundId: string;
  stopTime: string;
  blocks: Block[];
  breaks: Break[];
  confirmedAt?: string;
  confirmedPlan?: ConfirmedPlan;
}
/** Classes the student finds hard. Both parts may be empty. */
export interface Goal {
  courses: string[];
  difficulty: string;
}
export interface Source {
  id: string;
  assignmentId: string;
  kind: "assignment" | "pasted" | "wikipedia";
  link?: string;
  credit?: string;
  text: string;
}
export interface Question {
  id: string;
  topic: string;
  sourceSentence: string;
  sourceId: string;
  question: string;
  choices: [string, string, string, string];
  rightChoice: number;
  explanation: string;
}
export interface QuizAttempt {
  flightId: string;
  questions: Question[];
  answers: (number | null)[];
  takenAt?: string;
  skipped: boolean;
}
export interface TestDate {
  course: string;
  date: string;
  sentence: string;
  where: string;
  confirmed: boolean;
  kind?: "test" | "quiz";
  guess?: boolean;
  movedFrom?: string;
  postedAt?: string;
  /** IANA time zone the date was read in, such as America/New_York. */
  timeZone?: string;
}
export interface TopicResult {
  askedAt: string;
  correct: boolean;
}
export interface Topic {
  course: string;
  name: string;
  history: TopicResult[];
}
export interface FinishedWork {
  assignmentId: string;
  reportedMinutes?: number;
  doneAt: string;
  schoolSubmittedAt?: string;
  assignment?: Assignment;
}
export interface State {
  assignments: Assignment[];
  estimates: Estimate[];
  flights: Flight[];
  fixedEvents: FixedEvent[];
  goal: Goal | null;
  sources: Source[];
  questions: Question[];
  quizAttempts: QuizAttempt[];
  testDates: TestDate[];
  topics: Topic[];
  finishedWork: FinishedWork[];
}

export const STATE_VERSION = 1;
export function emptyState(): State {
  return {
    assignments: [],
    estimates: [],
    flights: [],
    fixedEvents: [],
    goal: null,
    sources: [],
    questions: [],
    quizAttempts: [],
    testDates: [],
    topics: [],
    finishedWork: [],
  };
}
type Check = (value: unknown) => boolean;
const str: Check = (v) => typeof v === "string" && v.trim().length > 0;
const date: Check = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?(?:Z|[+-]\d\d:\d\d)$/.test(v) &&
  Number.isFinite(Date.parse(v));
const day: Check = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const minutes: Check = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const bool: Check = (v) => typeof v === "boolean";
const one =
  (...values: unknown[]): Check =>
  (v) =>
    values.includes(v);
const optional =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const object =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    Object.entries(fields).every(([key, check]) => check((v as Record<string, unknown>)[key]));
const array =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
const block = object({
  id: str,
  kind: one("homework", "review"),
  assignmentId: optional(str),
  topic: optional(str),
  start: date,
  end: date,
  locked: bool,
  state: one("planned", "running", "unconfirmed", "done", "moved"),
  movedFrom: optional(str),
});
const breakCheck = object({
  id: str,
  start: date,
  plannedMinutes: minutes,
  actualEnd: optional(date),
});
const question = object({
  id: str,
  topic: str,
  sourceSentence: str,
  sourceId: str,
  question: str,
  choices: (v) => Array.isArray(v) && v.length === 4 && v.every(str),
  rightChoice: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 4,
  explanation: str,
});
const checks: Record<Exclude<keyof State, "goal">, Check> = {
  assignments: object({
    id: str,
    title: str,
    course: str,
    type: str,
    dueAt: date,
    instructions: str,
    schoolStatus: str,
    source: one("school", "own", "sample"),
  }),
  estimates: object({
    assignmentId: str,
    guessMinutes: optional(minutes),
    guessSetAt: optional(date),
    talonMinutes: optional(minutes),
    reason: optional(str),
    talonSetAt: optional(date),
    scoreMinutes: optional(minutes),
    shownMinutes: optional(minutes),
    range: optional((v) => Array.isArray(v) && v.length === 2 && v.every(minutes) && v[0] <= v[1]),
    rough: optional(bool),
    thin: optional(bool),
    rangeNote: optional(str),
    similarCount: optional((v) => Number.isInteger(v) && (v as number) >= 0),
    complexity: optional(
      (v) => v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10),
    ),
    volume: optional(
      (v) => v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10),
    ),
    kind: optional(one("reading", "problem set", "writing", "lab report", "project", "other")),
    finalMinutes: optional(minutes),
    finalSetAt: optional(date),
  }),
  flights: object({
    roundId: str,
    stopTime: date,
    blocks: array(block),
    breaks: array(breakCheck),
    confirmedAt: optional(date),
    confirmedPlan: optional(object({ blocks: array(block), breaks: array(breakCheck) })),
  }),
  fixedEvents: object({ id: str, title: str, start: date, end: date }),
  sources: object({
    id: str,
    assignmentId: str,
    kind: one("assignment", "pasted", "wikipedia"),
    link: optional(str),
    credit: optional(str),
    text: str,
  }),
  questions: question,
  quizAttempts: object({
    flightId: str,
    questions: array(question),
    answers: array(
      (v) => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 4),
    ),
    takenAt: optional(date),
    skipped: bool,
  }),
  testDates: object({
    course: str,
    date: day,
    sentence: str,
    where: str,
    confirmed: bool,
    kind: optional(one("test", "quiz")),
    guess: optional(bool),
    movedFrom: optional(day),
    postedAt: optional(date),
    timeZone: optional(str),
  }),
  topics: object({
    course: str,
    name: str,
    history: array(object({ askedAt: date, correct: bool })),
  }),
  finishedWork: object({
    assignmentId: str,
    reportedMinutes: optional(minutes),
    doneAt: date,
    schoolSubmittedAt: optional(date),
    assignment: optional(
      object({
        id: str,
        title: str,
        course: str,
        type: str,
        dueAt: date,
        instructions: str,
        schoolStatus: str,
        source: one("school", "own", "sample"),
      }),
    ),
  }),
};
function readGoal(value: unknown): Goal | null {
  if (typeof value !== "object" || value === null) return null;
  // Goals used to name one class.
  const { course, courses = [course], difficulty } = value as Record<string, unknown>;
  if (!array(str)(courses) || typeof difficulty !== "string") return null;
  return { courses: [...new Set(courses as string[])], difficulty };
}
/** Accept a versioned envelope or raw state. Invalid entries are discarded independently. */
export function readState(input: unknown): State {
  const result = emptyState();
  if (typeof input !== "object" || input === null || Array.isArray(input)) return result;
  const envelope = input as Record<string, unknown>;
  // Version 0 used the same field names; future migrations can be added here.
  if ("version" in envelope && envelope.version !== STATE_VERSION && envelope.version !== 0)
    return result;
  const raw = ("version" in envelope ? envelope.state : envelope) as unknown;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return result;
  const data = raw as Record<string, unknown>;
  for (const key of Object.keys(checks) as (keyof typeof checks)[]) {
    const values = data[key];
    if (!Array.isArray(values)) continue;
    // Preserve a Flight when individual blocks or breaks are corrupt.
    const candidates =
      key === "flights"
        ? values.map((value) => {
            if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
            const flight = { ...(value as Record<string, unknown>) };
            for (const field of ["blocks", "breaks"] as const)
              if (Array.isArray(flight[field]))
                flight[field] = (flight[field] as unknown[]).filter(
                  field === "blocks" ? block : breakCheck,
                );
            const plan = flight.confirmedPlan;
            if (typeof plan === "object" && plan !== null && !Array.isArray(plan)) {
              const copy = { ...(plan as Record<string, unknown>) };
              for (const field of ["blocks", "breaks"] as const)
                if (Array.isArray(copy[field]))
                  copy[field] = (copy[field] as unknown[]).filter(
                    field === "blocks" ? block : breakCheck,
                  );
              flight.confirmedPlan = copy;
            }
            return flight;
          })
        : values;
    (result[key] as unknown[]) = candidates.filter(checks[key]).map((v) => structuredClone(v));
  }
  result.goal = readGoal(data.goal);
  return result;
}
export function serializeState(state: State): string {
  return JSON.stringify({ version: STATE_VERSION, state: readState(state) });
}
