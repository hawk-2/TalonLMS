import assert from 'node:assert/strict';
import { test } from 'node:test';

import { eveningItems } from './items.ts';

const at = (text: string) => new Date(text).getTime();
const block = (id: string, date: string, start: string, end: string) => ({ id, date, start, end, title: id });

test('work after midnight comes after the evening, not before it', () => {
  const own = [block('late', '2026-12-18', '00:30', '01:00'), block('early', '2026-12-17', '21:00', '21:30')];
  const items = eveningItems(null, own, [], at('2026-12-17T20:00:00'), at('2026-12-18T08:00:00'));
  assert.deepEqual(items.map((i) => i.key), ['early', 'late']);
});

test('finished blocks and the next evening are left out', () => {
  const own = [
    block('done', '2026-12-17', '20:00', '20:30'),
    block('now', '2026-12-17', '23:30', '00:00'),
    block('tomorrow', '2026-12-18', '18:30', '19:00'),
  ];
  const items = eveningItems(null, own, [], at('2026-12-17T23:45:00'), at('2026-12-18T08:00:00'));
  assert.deepEqual(items.map((i) => i.key), ['now']);
});
