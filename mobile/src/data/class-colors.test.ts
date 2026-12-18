import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classColor } from './class-colors.ts';
import { feather } from '../theme/tokens.ts';

const SIX = ['Spanish', 'Chemistry', 'Algebra II', 'Computer Science', 'English', 'World History'];

test('six classes sorted by name take all six colors, each once', () => {
  const picked = SIX.map((course) => classColor(course, SIX));
  assert.deepEqual(new Set(picked).size, 6);
  assert.deepEqual([...SIX].sort().map((course) => classColor(course, SIX)), [...feather]);
  assert.equal(classColor('Algebra II', SIX), feather[0]);
  assert.equal(classColor('World History', SIX), feather[5]);
});

test('a class keeps its color however the list is ordered or repeated', () => {
  const shuffled = ['World History', 'English', 'Chemistry', 'Chemistry', 'Spanish', 'Algebra II', 'Computer Science'];
  for (const course of SIX) assert.equal(classColor(course, shuffled), classColor(course, SIX));
});

test('a seventh class reuses the first color', () => {
  const seven = [...SIX, 'Art'];
  assert.equal(classColor('Art', seven), feather[1]);
  assert.equal(classColor('World History', seven), feather[0]);
});

test('a class missing from the list still gets a stable color from the palette', () => {
  const first = classColor('Physical Education', SIX);
  assert.equal(first, classColor('Physical Education', []));
  assert.ok(feather.includes(first));
  assert.ok(feather.includes(classColor('', [])));
});

test('the palette can be replaced', () => {
  assert.equal(classColor('Spanish', ['Spanish'], ['#111111', '#222222']), '#111111');
  assert.ok(['#111111', '#222222'].includes(classColor('Other', ['Spanish'], ['#111111', '#222222'])));
});
