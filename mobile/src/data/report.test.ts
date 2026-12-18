import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { reportFacts, fillReport } from './report.ts';
import type { Night } from './night.ts';

test('report replaces class names with labels and fills the answer', () => {
  const night: Night = { round: { id: '2026-12-15', opensAt: 0, closesAt: 1 }, minutes: 30, unlocks: 0, focusPercent: 100, rating: null, streak: 1, sessions: [{ id: '1', title: 'Private assignment', course: 'History', startedAt: 0, endedAt: 1, minutes: 30, plannedMinutes: 35, unlocks: 0, splits: [], score: null }] };
  const { facts, labels } = reportFacts(night, null, null);
  assert.equal(facts.bestClass, '{A}');
  assert.equal(JSON.stringify(facts).includes('History'), false);
  assert.equal(JSON.stringify(facts).includes('Private assignment'), false);
  assert.deepEqual(fillReport({ win: 'Nice work in {A}.', experiment: null, tonight: null }, labels), { win: 'Nice work in History.', experiment: null, tonight: null });
});
