import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LAYERS, litWindows, mixHex, starPaths } from './scene-shapes.ts';

test('the stars land in the same places every time', () => {
  assert.deepEqual(starPaths(), starPaths());
});

test('windows are dark in the day and lit in the evening', () => {
  const [far] = LAYERS;
  assert.ok(litWindows(far.buildings, 13 * 60, 1).every((path) => !path));
  assert.ok(litWindows(far.buildings, 21 * 60, 1).some(Boolean));
});

test('the city has one water tower, on a far roof', () => {
  const [far, near] = LAYERS;
  assert.ok(far.tower);
  assert.equal(near.tower, undefined);
});

test('a color that is not hex comes back unchanged', () => {
  assert.equal(mixHex('red', '#ffffff', 0.5), 'red');
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
});
