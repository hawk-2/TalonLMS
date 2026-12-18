import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formation } from './formation.ts';

const ROOM = 250;
const SIZE = 104;

const boards: Record<string, number[]> = {
  spread: [1131, 1084, 1052, 1017, 968, 941, 902, 861],
  tied: [900, 900, 900, 900, 900, 900, 900, 900],
  runaway: [1400, 610, 600, 590, 585, 580, 575, 570],
  pair: [1000, 400],
  alone: [1000],
};

for (const [name, ratings] of Object.entries(boards)) {
  test(`${name}: a lower rating never flies higher, and every bird stays in the sky`, () => {
    const spots = formation(ratings, ROOM, SIZE);
    assert.equal(spots.length, ratings.length);
    assert.equal(spots[0].top, 0);
    spots.forEach((spot, i) => {
      assert.ok(spot.top >= 0 && spot.top <= ROOM);
      if (i) assert.ok(spot.top >= spots[i - 1].top);
    });
  });

  test(`${name}: birds in the same column barely touch`, () => {
    const spots = formation(ratings, ROOM, SIZE);
    for (const a of spots) {
      for (const b of spots) {
        if (a === b || a.column !== b.column) continue;
        assert.ok(Math.abs(a.top - b.top) >= SIZE * 0.8, `${a.top} and ${b.top}`);
      }
    }
  });
}

test('an empty board has no birds', () => {
  assert.deepEqual(formation([], ROOM, SIZE), []);
});
