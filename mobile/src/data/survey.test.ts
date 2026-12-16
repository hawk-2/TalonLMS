import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  completeAnswers,
  dequeueSurvey,
  emptyDraft,
  enqueueSurvey,
  isAnswered,
  pickCycle,
  readPending,
  surveyDue,
  yesterdayOf,
  type PendingSurvey,
} from './survey.ts';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const ended = (startedAt: number) => ({ startedAt, endedAt: startedAt + 60_000 });
const now = at(2026, 12, 16, 9);

const answers = {
  sessions: '1',
  estimate: 'bit-long',
  fair: 'ok',
  honesty: 'always',
  push: 3,
  timing: '',
  confusing: '',
  change: '',
} as const;
const item = (cycle: string): PendingSurvey => ({ cycle, displayName: 'Ada', answers });
const none = { surveysAnswered: [] as string[], surveyPending: [] as PendingSurvey[] };

test('the cycle is the latest earlier day with an ended session', () => {
  const sessions = [ended(at(2026, 12, 13)), ended(at(2026, 12, 14)), ended(at(2026, 12, 12))];
  assert.deepEqual(pickCycle(sessions, now), { cycle: '2026-12-14', hasSessions: true });
});

test("today's sessions and running sessions don't count", () => {
  const sessions = [ended(at(2026, 12, 16, 8)), { startedAt: at(2026, 12, 15) }];
  assert.deepEqual(pickCycle(sessions, now), { cycle: '2026-12-15', hasSessions: false });
});

test('with no sessions the cycle is yesterday, across month and year ends', () => {
  assert.deepEqual(pickCycle([], now), { cycle: '2026-12-15', hasSessions: false });
  assert.equal(yesterdayOf(at(2027, 1, 1, 0)), '2026-12-31');
  assert.equal(yesterdayOf(at(2026, 3, 1, 0)), '2026-02-28');
});

test('a session counts on the day it started', () => {
  const late = at(2026, 12, 14, 23);
  assert.equal(pickCycle([{ startedAt: late, endedAt: late + 2 * 3_600_000 }], now).cycle, '2026-12-14');
});

test('the prompt shows only for a cycle with sessions that is not answered', () => {
  const sessions = [ended(at(2026, 12, 15))];
  assert.equal(surveyDue({ sessions, ...none }, now), '2026-12-15');
  assert.equal(surveyDue({ sessions: [], ...none }, now), null);
  assert.equal(surveyDue({ sessions, surveysAnswered: ['2026-12-15'], surveyPending: [] }, now), null);
  assert.equal(surveyDue({ sessions, ...none, surveyPending: [item('2026-12-15')] }, now), null);
  // An older answered day doesn't hide a newer cycle.
  assert.equal(surveyDue({ sessions, surveysAnswered: ['2026-12-14'], surveyPending: [] }, now), '2026-12-15');
});

test('a queued survey counts as answered, and stays answered once sent', () => {
  const queued = enqueueSurvey(none, item('2026-12-15'));
  assert.deepEqual(queued.surveysAnswered, ['2026-12-15']);
  assert.equal(queued.surveyPending.length, 1);
  assert.ok(isAnswered(queued, '2026-12-15'));
  const sent = { ...queued, surveyPending: dequeueSurvey(queued.surveyPending, queued.surveyPending[0]) };
  assert.equal(sent.surveyPending.length, 0);
  assert.ok(isAnswered(sent, '2026-12-15'));
  assert.ok(!isAnswered(sent, '2026-12-14'));
});

test('queueing a cycle again replaces the earlier survey', () => {
  const first = enqueueSurvey(none, item('2026-12-15'));
  const second = enqueueSurvey(first, { ...item('2026-12-15'), displayName: 'Grace' });
  assert.equal(second.surveyPending.length, 1);
  assert.equal(second.surveyPending[0].displayName, 'Grace');
  assert.deepEqual(second.surveysAnswered, ['2026-12-15']);
});

test('sending needs every choice question; text is optional, trimmed and cut at 1000', () => {
  assert.equal(completeAnswers(emptyDraft), null);
  assert.equal(completeAnswers({ ...emptyDraft, sessions: '1', estimate: 'bit-short', honesty: 'mostly' }), null);
  const done = completeAnswers({
    ...emptyDraft,
    sessions: '4+',
    estimate: 'about-right',
    honesty: 'rarely',
    push: 5,
    fair: `  ${'x'.repeat(1500)}  `,
    change: ' later ',
  });
  assert.ok(done);
  assert.equal(done.fair.length, 1000);
  assert.equal(done.change, 'later');
  assert.equal(done.timing, '');
  assert.equal(done.push, 5);
});

test('a saved queue drops malformed entries', () => {
  assert.deepEqual(readPending(null), []);
  const good = item('2026-12-15');
  const bad = [
    { ...good, cycle: 'yesterday' },
    { ...good, answers: { ...answers, push: 9 } },
    { ...good, answers: { ...answers, sessions: '7' } },
    { ...good, displayName: 4 },
    null,
  ];
  assert.deepEqual(readPending([good, ...bad]), [good]);
});
