import type { Block } from './blocks.ts';
import { dueLabel } from './logic.ts';
import type { Announcement, Assignment } from './types.ts';

/** A class record the answer cited. `ref` is the assignment it came from, when there is one. */
export type SourceRef = { id: string; title: string; course: string; ref?: string };

/** One question and its answer. With neither an answer nor an error, it is still waiting. */
export type LiveMessage = {
  id: number;
  question: string;
  answer?: string;
  blocks?: Block[];
  sources: SourceRef[];
  error?: string;
};

export type RequestSource = { title: string; course: string; body: string; ref?: string };

const MAX_SOURCES = 6;
const WORD = /[a-z0-9]{4,}/g;

const words = (text: string) => new Set(text.toLowerCase().match(WORD) ?? []);

function daysFrom(today: string, date: string) {
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
}

/** What the model is told about one assignment. */
export function assignmentBody(a: Assignment, today: string) {
  return [
    `Due: ${dueLabel(a.due, today)}`,
    `Status: ${a.status}`,
    a.points !== undefined ? `Points: ${a.points}` : '',
    a.instructions ? `Instructions: ${a.instructions}` : '',
  ]
    .filter(Boolean)
    .join('. ');
}

/**
 * The few records from one class that could help with a question: those sharing words with it,
 * then open work due soonest. Only these leave the phone, never the whole class.
 */
export function pickSources(
  question: string,
  course: string,
  assignments: Assignment[],
  announcements: Announcement[],
  today: string,
): RequestSource[] {
  const asked = words(question);
  const overlap = (text: string) => [...words(text)].filter((w) => asked.has(w)).length;

  const fromAssignments = assignments
    .filter((a) => a.course === course)
    .map((a) => {
      const days = a.due ? daysFrom(today, a.due.date) : undefined;
      const soon = a.status === 'open' && days !== undefined && days >= 0 && days <= 14 ? 1 : 0;
      return {
        score: overlap(`${a.title} ${a.instructions ?? ''}`) * 2 + soon,
        source: { title: a.title, course, body: assignmentBody(a, today), ref: a.id },
      };
    });
  const fromNews = announcements
    .filter((n) => n.course === course)
    .map((n) => ({
      score: overlap(n.text) * 2,
      source: { title: 'Announcement', course, body: n.text },
    }));

  return [...fromAssignments, ...fromNews]
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SOURCES)
    .map((entry) => entry.source);
}

const MAX_HISTORY_ANSWER = 600;
const clipAnswer = (text: string) => (text.length > MAX_HISTORY_ANSWER ? `${text.slice(0, MAX_HISTORY_ANSWER - 1)}…` : text);

/** The recent exchanges plus the new question, as the service expects them. */
export function toRequestMessages(history: LiveMessage[], question: string) {
  const turns = history
    .filter((m) => m.answer)
    .slice(-4)
    .flatMap((m) => [
      { role: 'user' as const, content: m.question },
      // Earlier answers go back as context on every question, so long ones are cut to save tokens.
      { role: 'assistant' as const, content: clipAnswer(m.answer as string) },
    ]);
  return [...turns, { role: 'user' as const, content: question }];
}

/** Matches the service's `[S1]` citations back to the records the phone sent. */
export function citedSources(
  cited: { id: string }[],
  sent: RequestSource[],
): SourceRef[] {
  return cited.flatMap(({ id }) => {
    const index = Number(id.replace(/^S/, '')) - 1;
    const source = sent[index];
    return source ? [{ id, title: source.title, course: source.course, ref: source.ref }] : [];
  });
}
