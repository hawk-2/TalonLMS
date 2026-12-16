import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cardFacts, readBlocks } from './blocks.ts';

test('keeps usable blocks and drops the rest', () => {
  const blocks = readBlocks([
    { type: 'text', text: 'Start with the lab.' },
    { type: 'text' },
    { type: 'video', url: 'x' },
    null,
    'steps',
    { type: 'steps', items: [{ title: 'Read' }, { detail: 'no title' }] },
    { type: 'table', columns: ['A', 'B'], rows: [['1', '2'], ['short']] },
    { type: 'callout', tone: 'loud', text: 'Check the date.' },
  ]);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['text', 'steps', 'table', 'callout'],
  );
  assert.equal(blocks[1].type === 'steps' && blocks[1].items.length, 1);
  assert.deepEqual(blocks[2].type === 'table' && blocks[2].rows, [['1', '2']]);
  assert.equal(blocks[3].type === 'callout' && blocks[3].tone, 'note');
  assert.deepEqual(readBlocks('nonsense'), []);
});

test('card facts read like the rest of the app', () => {
  const card = { id: 'A1', title: 'Lab', course: 'Physics' };
  assert.equal(cardFacts({ ...card, due: '2026-12-15 23:59', status: 'open', points: 20 }, '2026-12-15'), 'Due Today, 11:59 PM · 20 pts');
  assert.equal(cardFacts({ ...card, status: 'submitted' }, '2026-12-15'), 'No due date · Submitted');
  assert.equal(cardFacts({ ...card, due: 'soon' }, '2026-12-15'), 'No due date');
});
