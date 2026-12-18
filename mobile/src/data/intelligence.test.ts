import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assignments, defaultEstimates, initialBlocks, proposals } from './demo.ts';
import { durationLabel, planItems, replyFor, shortestBreak, totalMinutes } from './intelligence.ts';

const plan = (blocks = initialBlocks, estimates = defaultEstimates) =>
  planItems(proposals, blocks, estimates, assignments);

test('effort totals and labels match the design', () => {
  assert.equal(totalMinutes(proposals, defaultEstimates), 130);
  assert.equal(durationLabel(130), '2 h 10 min');
  assert.equal(durationLabel(105), '1 h 45 min');
  assert.equal(durationLabel(45), '45 min');
  assert.equal(durationLabel(120), '2 h');
});

test('the plan keeps the saved block and proposes two more', () => {
  assert.deepEqual(
    plan().map((i) => [i.assignmentId, i.status, i.date, i.start, i.end]),
    [
      ['lab-report', 'planned', '2026-12-14', '16:00', '16:45'],
      ['problem-set-6', 'new', '2026-12-14', '17:00', '17:45'],
      ['source-analysis', 'new', '2026-12-15', '16:45', '17:25'],
    ],
  );
});

test('a changed estimate changes the proposed block', () => {
  const longer = { ...defaultEstimates, 'problem-set-6': 60 };
  assert.equal(plan(initialBlocks, longer)[1].end, '18:00');
});

test('a proposal that clashes with a saved block is not offered', () => {
  const busy = [
    ...initialBlocks,
    { id: 'x', title: 'Practice', date: '2026-12-14', start: '17:30', end: '18:30' },
  ];
  const item = plan(busy)[1];
  assert.equal(item.status, 'conflict');
  assert.equal(item.problem, 'Overlaps Practice, 5:30 to 6:30 pm.');
});

test('once saved, proposals show as planned', () => {
  const saved = [
    ...initialBlocks,
    ...plan()
      .filter((i) => i.status === 'new')
      .map((i) => ({ id: i.assignmentId, ...i })),
  ];
  assert.deepEqual(plan(saved).map((i) => i.status), ['planned', 'planned', 'planned']);
});

test('shortest break between blocks on the same day', () => {
  assert.equal(shortestBreak(plan()), 15);
  assert.equal(shortestBreak(plan().slice(0, 1)), null);
});

test('sample questions get their sample reply, anything else is admitted', () => {
  assert.equal(replyFor('How should I explain uncertainty in my energy transfer lab?'), 'study');
  assert.equal(replyFor('can you give me the ANSWER KEY'), 'restricted');
  assert.equal(replyFor('What does the rubric say about uncertainty?'), 'unavailable');
  assert.equal(replyFor('What is the capital of France?'), 'unknown');
});
