import type { Night } from './night.ts';
import { checkSuggestion, pickSuggestion, type Suggestion } from './suggestions.ts';

export type ReportFacts = {
  minutes: number; unlocks: number; focusPercent: number | null; sessions: number;
  finishedEarlyMinutes: number | null; bestClass: string | null; bestMinutes: number | null;
  hardClass: string | null; hardUnlocks: number | null; overClass: string | null; overMinutes: number | null;
  bestHour: number | null;
  previous: { kind: Suggestion['kind']; tried: boolean; before: number | null; after: number | null } | null;
  suggestion: { kind: Suggestion['kind']; class: string | null; minutes: number | null } | null;
};
export type ReportReply = { win: string | null; experiment: string | null; tonight: string | null; source?: string };

export function reportFacts(night: Night, previousNight: Night | null, previousSuggestion: Suggestion | null): { facts: ReportFacts; labels: Record<string, string> } {
  const labels: Record<string, string> = {};
  const label = (name: string | null): string | null => {
    if (!name) return null;
    const existing = Object.keys(labels).find((key) => labels[key] === name);
    if (existing) return existing;
    const index = Object.keys(labels).length;
    if (index >= 8) return null;
    const key = `{${String.fromCharCode(65 + index)}}`;
    labels[key] = name;
    return key;
  };
  const best = [...night.sessions].sort((a, b) => a.unlocks / Math.max(a.minutes, 1) - b.unlocks / Math.max(b.minutes, 1) || b.minutes - a.minutes)[0];
  const classes = [...new Set(night.sessions.map((s) => s.course))].map((course) => ({ course, unlocks: night.sessions.filter((s) => s.course === course).reduce((n, s) => n + s.unlocks, 0) })).sort((a, b) => b.unlocks - a.unlocks);
  const over = [...night.sessions].filter((s) => s.plannedMinutes !== null && s.minutes > s.plannedMinutes).sort((a, b) => (b.minutes - b.plannedMinutes!) - (a.minutes - a.plannedMinutes!))[0];
  const suggestion = pickSuggestion([night, ...(previousNight ? [previousNight] : [])]);
  const checked = previousSuggestion ? checkSuggestion(previousSuggestion, night) : null;
  const bounded = (n: number | null) => n === null ? null : Math.min(1440, Math.max(0, n));
  const previous = previousSuggestion && checked ? { kind: previousSuggestion.kind, tried: checked.tried, before: bounded(checked.before), after: bounded(checked.after) } : null;
  const facts: ReportFacts = {
    minutes: night.minutes, unlocks: night.unlocks, focusPercent: night.focusPercent, sessions: night.sessions.length,
    finishedEarlyMinutes: best?.plannedMinutes != null && best.plannedMinutes > best.minutes ? best.plannedMinutes - best.minutes : null,
    bestClass: label(best?.course ?? null), bestMinutes: best?.minutes ?? null,
    hardClass: classes[0]?.unlocks ? label(classes[0].course) : null, hardUnlocks: classes[0]?.unlocks || null,
    overClass: label(over?.course ?? null), overMinutes: over ? over.minutes - over.plannedMinutes! : null,
    bestHour: best ? new Date(best.startedAt).getHours() : null, previous,
    suggestion: suggestion ? { kind: suggestion.kind, class: label(suggestion.course), minutes: suggestion.minutes } : null,
  };
  return { facts, labels };
}

export function fillReport(reply: ReportReply, labels: Record<string, string>): ReportReply {
  const fill = (text: string | null) => text?.replace(/\{[A-H]\}/g, (key) => labels[key] ?? key) ?? null;
  return { ...reply, win: fill(reply.win), experiment: fill(reply.experiment), tonight: fill(reply.tonight) };
}
