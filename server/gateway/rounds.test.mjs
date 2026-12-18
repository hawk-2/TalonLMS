import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundFinal, roundOpenHour } from './rounds.mjs';
import { leaderboard, parseSummary } from './focus.mjs';

test('round hours and the closing edge use the local offset', () => {
  assert.equal(roundOpenHour('2026-12-18'), 15);
  assert.equal(roundOpenHour('2026-12-19'), 9);
  assert.equal(roundOpenHour('2026-12-20'), 9);
  assert.equal(roundFinal('2026-12-18', Date.parse('2026-12-19T12:59:59Z'), 300), false);
  assert.equal(roundFinal('2026-12-18', Date.parse('2026-12-19T13:00:00Z'), 300), true);
});

test('after midnight and late posts count by round, with one suggestion bonus', () => {
  const summary = { id: 'a', assignmentId: 'a', course: 'x', date: '2026-12-19', round: '2026-12-18', difficulty: 5, t0: 60, focusedMinutes: 60, wastedMinutes: 0, unlockCount: 0, unlockMinutes: 0, endReason: 'done', startedAt: 0, endedAt: 3600000 };
  assert.equal(parseSummary(summary).round, '2026-12-18');
  assert.throws(() => parseSummary({ ...summary, round: '2026-12-17' }));
  const data = { students: { s: { posts: [{ group: 'g', summary, displayName: 'M', postedAt: Date.now() }], suggestions: { '2026-12-18': { tried: true } } } } };
  const old = leaderboard(data, { group: 'g', date: '2026-12-19', student: 's' });
  const round = leaderboard(data, { group: 'g', date: '2026-12-18', round: '2026-12-18', student: 's' });
  assert.equal(old.rows[0].rating, 1250);
  assert.equal(old.rows[0].bonus, undefined);
  assert.equal(round.rows[0].rating, 1313);
  assert.equal(round.rows[0].bonus, true);
});
