import type { Question, QuizAttempt } from "../records/index.ts";

/** Equation numbers in comments match docs/scoring.md. */

/** The only switch left: whether skipped work stays in the rating as a zero. */
export interface ScoreSettings {
  skippedWorkCountsZero: boolean;
}
export const DEFAULT_SCORE_SETTINGS: Readonly<ScoreSettings> = Object.freeze({
  skippedWorkCountsZero: false,
});

/** Weights of complexity and volume in difficulty (1). The spec says they may change. */
export const DIFFICULTY_WEIGHTS = Object.freeze({ complexity: 0.6, volume: 0.4 });
/** Starter curve (2): 5 minutes at D = 1, growing with D^1.4. */
export const STARTER_CURVE = Object.freeze({ base: 5, exponent: 1.4 });
/** The starter curve counts as this many finished assignments in the blend (3). */
export const STARTER_WEIGHT = 5;
export const SLOPE_RANGE = Object.freeze({ low: 0.5, high: 2.5 });
export const BASE_RANGE = Object.freeze({ low: 0.5, high: 60 });
/** Keeps a student from sandbagging the target: T̂ stays within this band of the starter curve. */
export const GUARD_BAND = Object.freeze({ low: 0.67, high: 1.5 });
/** D_avg (7) starts from this many imaginary assignments at this difficulty. */
export const D_AVG_PRIOR = Object.freeze({ count: 3, difficulty: 5 });
export const FOCUS_FLOOR = 0.4;
export const FOCUS_STEP = 0.1;
export const PACE_RANGE = Object.freeze({ low: 0.5, high: 1.5 });
export const DIFFICULTY_BONUS = 0.25;
/** Shortest quiz that counts. One lucky guess would move M_quiz by 30% otherwise. */
export const MIN_QUIZ_QUESTIONS = 3;
export const QUIZ_FLOOR = 0.85;
/** M_quiz = max(0.85, 0.775 + 0.375 Q): 1.0 at Q = 0.6, 1.15 at Q = 1. */
export const QUIZ_LINE = Object.freeze({ intercept: 0.775, slope: 0.375 });

export interface HistoryPoint {
  difficulty: number;
  taskMinutes: number;
}
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

/** (1) D = 0.6 C + 0.4 V, rounded to one decimal. Out-of-range ratings are rejected. */
export function difficulty(complexity: number, volume: number): number {
  if (![complexity, volume].every((v) => Number.isFinite(v) && v >= 1 && v <= 10))
    throw new RangeError("Ratings must be from 1 to 10");
  return (
    Math.round(
      (DIFFICULTY_WEIGHTS.complexity * complexity + DIFFICULTY_WEIGHTS.volume * volume) * 10,
    ) / 10
  );
}
/** (2) The starter curve, 5 · D^1.4. */
export function defaultMinutes(d: number): number {
  if (!Number.isFinite(d) || d < 1 || d > 10) throw new RangeError("Invalid difficulty");
  return STARTER_CURVE.base * d ** STARTER_CURVE.exponent;
}
/**
 * (3) Predicted minutes: the personal curve blended with the starter curve by n/(n+5), then held
 * to 0.67x to 1.5x of the starter curve. History is pure work time per finished assignment.
 */
export function scoringMinutes(d: number, history: readonly HistoryPoint[]): number {
  const starter = defaultMinutes(d);
  const points = history.filter(
    (p) =>
      Number.isFinite(p.difficulty) &&
      p.difficulty > 0 &&
      Number.isFinite(p.taskMinutes) &&
      p.taskMinutes > 0,
  );
  const n = points.length;
  if (n === 0) return starter;
  const xs = points.map((p) => Math.log(p.difficulty));
  const ys = points.map((p) => Math.log(p.taskMinutes));
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const spread = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  // One point, or every point at the same difficulty: no slope to fit, so keep the starter exponent.
  const slope =
    spread < 1e-9
      ? STARTER_CURVE.exponent
      : clamp(
          xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / spread,
          SLOPE_RANGE.low,
          SLOPE_RANGE.high,
        );
  const personalBase = clamp(Math.exp(my - slope * mx), BASE_RANGE.low, BASE_RANGE.high);
  const personal = personalBase * d ** slope;
  const blended = (n * personal + STARTER_WEIGHT * starter) / (n + STARTER_WEIGHT);
  return clamp(blended, GUARD_BAND.low * starter, GUARD_BAND.high * starter);
}

export interface ScoredWork {
  assignmentId: string;
  /** Course of the assignment; M_quiz applies only to work in the quiz's course. */
  course?: string;
  /** T̂, the predicted minutes. */
  expectedMinutes: number;
  difficulty: number;
  /** T_task: pure work time, with every break taken out. */
  workMinutes: number;
  /** T_distraction: time spent in unplanned breaks. */
  unplannedBreakMinutes: number;
  /** #unlocks: the number of unplanned breaks. */
  unplannedBreakCount: number;
  finished: boolean;
}
export interface QuizCourseResult {
  course: string;
  correct: number;
  counted: number;
}
/**
 * Counts correct and counted answers per course. A question whose course is unknown is left out,
 * and so is any unanswered question. A skipped or unfinished attempt gives no results. Disputed
 * questions are already gone from the attempt (see reportWrongEverywhere), so they are in neither
 * count.
 */
export function quizResults(
  attempt: QuizAttempt | undefined,
  courseOfQuestion: (question: Question) => string | undefined,
): QuizCourseResult[] {
  if (!attempt || attempt.skipped || !attempt.takenAt) return [];
  const byCourse = new Map<string, QuizCourseResult>();
  for (const [i, question] of attempt.questions.entries()) {
    const answer = attempt.answers[i];
    const course = courseOfQuestion(question);
    if (answer === null || answer === undefined || !course) continue;
    const entry = byCourse.get(course) ?? { course, correct: 0, counted: 0 };
    entry.counted += 1;
    if (answer === question.rightChoice) entry.correct += 1;
    byCourse.set(course, entry);
  }
  return [...byCourse.values()];
}
/** (9) M_quiz = max(0.85, 0.775 + 0.375 Q); 1.0 when there are fewer than 3 counted questions. */
export function quizMultiplier(result?: { correct: number; counted: number }): number {
  if (!result || !Number.isInteger(result.counted) || result.counted < MIN_QUIZ_QUESTIONS) return 1;
  if (!Number.isInteger(result.correct) || result.correct < 0 || result.correct > result.counted)
    throw new RangeError("Invalid quiz result");
  const q = result.correct / result.counted;
  return Math.max(QUIZ_FLOOR, QUIZ_LINE.intercept + QUIZ_LINE.slope * q);
}

export interface ScoreContext {
  /** Difficulties of assignments finished before tonight; they feed D_avg. */
  priorDifficulties?: readonly number[];
  attempt?: QuizAttempt;
  courseOfQuestion?: (question: Question) => string | undefined;
  settings?: ScoreSettings;
}
export interface AssignmentScore {
  assignmentId: string;
  score: number;
  expectedMinutes: number;
  focus: number;
  pace: number;
  quiz: number;
}
export interface ScoreResult {
  rating: number | null;
  totalScore: number;
  totalExpectedMinutes: number;
  /** D_avg (7), smoothed over every finished assignment including tonight's. */
  averageDifficulty: number;
  assignments: AssignmentScore[];
}
/** (6) assignment scores, (7) D_avg, (8) focus, (10) rating. */
export function scoreFlight(work: readonly ScoredWork[], context: ScoreContext = {}): ScoreResult {
  const settings = context.settings ?? DEFAULT_SCORE_SETTINGS;
  const prior = context.priorDifficulties ?? [];
  if (!prior.every((d) => Number.isFinite(d) && d > 0))
    throw new RangeError("Invalid scoring input");
  for (const w of work) {
    if (!(
      Number.isFinite(w.expectedMinutes) &&
      w.expectedMinutes > 0 &&
      Number.isFinite(w.difficulty) &&
      w.difficulty > 0 &&
      Number.isFinite(w.workMinutes) &&
      w.workMinutes >= 0 &&
      Number.isFinite(w.unplannedBreakMinutes) &&
      w.unplannedBreakMinutes >= 0 &&
      Number.isInteger(w.unplannedBreakCount) &&
      w.unplannedBreakCount >= 0
    ))
      throw new RangeError("Invalid scoring input");
  }
  const finished = work.filter((w) => w.finished);
  const averageDifficulty =
    (D_AVG_PRIOR.count * D_AVG_PRIOR.difficulty +
      prior.reduce((s, d) => s + d, 0) +
      finished.reduce((s, w) => s + w.difficulty, 0)) /
    (D_AVG_PRIOR.count + prior.length + finished.length);
  const quiz = quizResults(context.attempt, context.courseOfQuestion ?? (() => undefined));
  const assignments = work
    .filter((w) => w.finished || settings.skippedWorkCountsZero)
    .map((w) => {
      const focus = Math.max(FOCUS_FLOOR, 1 - FOCUS_STEP * w.unplannedBreakCount);
      // T_leaderboard = T_task + T_distraction + 2 #unlocks (5).
      const leaderboard = w.workMinutes + w.unplannedBreakMinutes + 2 * w.unplannedBreakCount;
      const pace = clamp(2 - leaderboard / w.expectedMinutes, PACE_RANGE.low, PACE_RANGE.high);
      const mQuiz = w.course ? quizMultiplier(quiz.find((q) => q.course === w.course)) : 1;
      return {
        assignmentId: w.assignmentId,
        expectedMinutes: w.expectedMinutes,
        focus,
        pace,
        quiz: mQuiz,
        score: w.finished
          ? w.expectedMinutes *
            (1 + DIFFICULTY_BONUS * (w.difficulty / averageDifficulty)) *
            focus *
            pace *
            mQuiz
          : 0,
      };
    });
  const totalScore = assignments.reduce((s, w) => s + w.score, 0);
  const totalExpectedMinutes = assignments.reduce((s, w) => s + w.expectedMinutes, 0);
  return {
    rating: totalExpectedMinutes > 0 ? (1000 * totalScore) / totalExpectedMinutes : null,
    totalScore,
    totalExpectedMinutes,
    averageDifficulty,
    assignments,
  };
}
