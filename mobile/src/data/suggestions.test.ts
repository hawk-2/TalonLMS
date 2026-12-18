import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { pickSuggestion, checkSuggestion, sentenceFor } from './suggestions.ts';
import type { Night, NightSession } from './night.ts';

const session = (course: string, unlocks: number, hour = 16): NightSession => ({ id: course, title: course, course, startedAt: new Date(2026, 11, 15, hour).getTime(), endedAt: new Date(2026, 11, 15, hour, 30).getTime(), minutes: 30, plannedMinutes: 30, unlocks, splits: [], score: null });
const night = (sessions: NightSession[]): Night => ({ round: { id: '2026-12-15', opensAt: 0, closesAt: 1 }, sessions, minutes: 60, unlocks: sessions.reduce((n, s) => n + s.unlocks, 0), focusPercent: 90, rating: null, streak: 1 });

test('suggestion uses a class with a clear unlock pattern and checks the next night', () => {
  const suggestion = pickSuggestion([night([session('History', 3), session('Math', 2)])]);
  assert.ok(suggestion);
  assert.equal(sentenceFor(suggestion), 'Leave your phone in another room during History. It had 3 of your 5 unlocks.');
  assert.deepEqual(checkSuggestion(suggestion, night([session('History', 1)])), { tried: true, before: 3, after: 1 });
  assert.equal(pickSuggestion([night([session('History', 3)])]), null);
});

test('start earlier compares the first session to the baseline', () => {
  const suggestion = pickSuggestion([night([session('Math', 0, 20), session('English', 0, 21)])]);
  assert.ok(suggestion);
  assert.equal(suggestion.kind, 'start-earlier');
  assert.equal(checkSuggestion(suggestion, night([session('Math', 0, 19)])).tried, true);
});
