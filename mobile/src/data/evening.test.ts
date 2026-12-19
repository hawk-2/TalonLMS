import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ratingsNeeded,
  finishSession,
  makeMorningReport,
  acceptMorningSuggestion,
  buildPlan,
} from './evening.ts';
import { startSession } from './focus-session.ts';
import { initialPlannerState } from './plan-engine.ts';
import { DEFAULT_PLACES } from './travel.ts';
import type { Assignment } from './types.ts';
const task: Assignment = { id: 'a', title: 'Math', course: 'Math', source: 'Blackbaud', status: 'open' };
test('ratings choose open work and skip attempted work', () => {
  assert.deepEqual(
    ratingsNeeded([task], {}, new Set()).map((a) => a.id),
    ['a'],
  );
  assert.deepEqual(ratingsNeeded([task], {}, new Set(['a'])), []);
});
test('plan and finish use the saved session and its laptop unlocks', () => {
  const now = new Date(2026, 11, 18, 16).getTime();
  const session = startSession(
    { assignmentId: 'a', title: 'Math', course: 'Math', difficulty: 5 },
    now,
    'one',
  );
  const result = finishSession(
    session,
    [session],
    [task],
    [{ id: 'laptop', minutes: 2, startedAt: now }],
    now + 600_000,
    'done',
  );
  assert.equal(result.ended.plannedMinutes, result.summary.t0);
  assert.equal(result.ended.unlocks.length, 1);
  const places = { ...DEFAULT_PLACES, schoolEnd: { mon: null, tue: null, wed: null, thu: null, fri: null } };
  assert.ok(
    buildPlan({
      assignments: [task],
      blocks: [],
      sessions: [],
      planner: initialPlannerState,
      difficulty: {},
      splits: {},
      now,
      calendar: [],
      places,
    }).plan,
  );
});
test('report and acceptance require work and a suggestion', () => {
  const now = new Date(2026, 11, 19, 9).getTime();
  assert.equal(makeMorningReport([], {}, now), null);
  assert.equal(
    acceptMorningSuggestion(
      { reports: {}, overrides: {}, splits: {}, sessions: [], difficulty: {} },
      [task],
      now,
    ),
    null,
  );
});
test('accepting more time changes only the next round once', () => {
  const now = new Date(2026, 11, 19, 9).getTime();
  const suggestion = {
    kind: 'more-time' as const,
    course: 'Math',
    minutes: 10,
    before: 30,
    total: null,
    round: '2026-12-18',
  };
  const state = {
    reports: { '2026-12-18': { win: 'Done', experiment: null, tonight: null, suggestion, tried: null } },
    overrides: {},
    splits: {},
    sessions: [],
    difficulty: {},
  };
  const changed = acceptMorningSuggestion(state, [task], now);
  assert.ok(changed);
  assert.equal(changed.overrides['2026-12-19'].more.Math, 10);
  assert.equal(acceptMorningSuggestion({ ...state, ...changed }, [task], now), null);
});
