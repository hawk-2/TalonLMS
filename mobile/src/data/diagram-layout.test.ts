import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutDiagram, LINE_HEIGHT, wrapLabel, type GraphEdge, type Layout } from './diagram-layout.ts';

const nodes = (...ids: string[]) => ids.map((id) => ({ id, label: `Node ${id}` }));
const edge = (from: string, to: string): GraphEdge => ({ from, to });
const at = (l: Layout, id: string) => l.nodes.find((n) => n.id === id)!;

/** No box overlaps another, and every box and line point is inside the drawing. */
function assertFits(l: Layout) {
  for (const a of l.nodes) {
    assert.ok(a.x >= 0 && a.x + a.w <= l.width && a.y >= 0 && a.y + a.h <= l.height, `${a.id} is outside`);
    for (const b of l.nodes) {
      if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} overlaps ${b.id}`);
    }
  }
  for (const [x, y] of l.edges.flatMap((e) => e.points)) {
    assert.ok(x >= 0 && x <= l.width && y >= 0 && y <= l.height, `point ${x},${y} is outside`);
  }
}

test('labels wrap, split long words and end with an ellipsis', () => {
  assert.deepEqual(wrapLabel('energy transfer lab', 8), ['energy', 'transfer', 'lab']);
  assert.deepEqual(wrapLabel('photosynthesis', 8), ['photosyn', 'thesis']);
  assert.deepEqual(wrapLabel('one two three four five', 5, 2), ['one', 'two…']);
  assert.deepEqual(wrapLabel('', 8), []);
});

test('a chain reads downward with straight lines', () => {
  const l = layoutDiagram(nodes('a', 'b', 'c'), [edge('a', 'b'), edge('b', 'c')], 320);
  assert.ok(at(l, 'a').y < at(l, 'b').y && at(l, 'b').y < at(l, 'c').y);
  assert.ok(l.edges.every((e) => e.points.length === 2));
  assertFits(l);
});

test('a cycle still lays out, with the closing edge in the gutter', () => {
  const l = layoutDiagram(nodes('a', 'b', 'c'), [edge('a', 'b'), edge('b', 'c'), edge('c', 'a')], 320);
  assert.equal(l.nodes.length, 3);
  const back = l.edges.find((e) => e.from === 'c')!;
  assert.ok(back.points.some(([x]) => x > Math.max(...l.nodes.map((n) => n.x + n.w))));
  assertFits(l);
});

test('a wide level wraps into rows that fit a narrow phone', () => {
  const ids = ['r', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const l = layoutDiagram(nodes(...ids), ids.slice(1).map((id) => edge('r', id)), 280);
  assert.equal(l.nodes.length, 10);
  assertFits(l);
});

test('a label under the last row is not cut off', () => {
  const l = layoutDiagram(nodes('a', 'b', 'c'), [edge('a', 'b'), edge('b', 'c'), { from: 'c', to: 'a', label: 'again' }], 320);
  const back = l.edges.find((e) => e.label)!;
  assert.ok(back.labelAt[1] + LINE_HEIGHT / 2 <= l.height);
});

test('bad edges and no room are ignored', () => {
  assert.equal(layoutDiagram(nodes('a', 'b'), [edge('a', 'z'), edge('b', 'b')], 320).edges.length, 0);
  assert.equal(layoutDiagram(nodes('a', 'b'), [], 0).height, 0);
});
