import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assignments, initialBlocks, proposals } from './demo.ts';
import { demoData, keepCached, proposeBlocks, staleSources, type Snapshot } from './snapshot.ts';
import type { Assignment } from './types.ts';

const work = (id: string, date?: string, time?: string, status: Assignment['status'] = 'open'): Assignment => ({
  id,
  title: id,
  course: 'C',
  source: 'Blackbaud',
  status,
  due: date ? { date, time } : undefined,
});

test('each demo state gives the screen it names', () => {
  assert.equal(demoData('normal').status, 'ready');
  assert.equal(demoData('normal').assignments.length, assignments.length);
  assert.equal(demoData('loading').status, 'loading');
  assert.equal(demoData('error').status, 'error');
  assert.equal(demoData('error').assignments.length, 0);
  assert.equal(demoData('empty').assignments.some((a) => a.status === 'open'), false);
  const stale = demoData('stale');
  assert.equal(stale.assignments.length, assignments.length);
  assert.deepEqual(staleSources(stale.sources).map((s) => s.name), ['Google Classroom']);
});

test('proposes afternoon blocks for dated work, soonest first, with breaks', () => {
  const list = [work('later', '2026-03-05'), work('soon', '2026-03-03', '23:59'), work('next', '2026-03-03')];
  assert.deepEqual(
    proposeBlocks(list, [], '2026-03-02').map((p) => [p.assignmentId, p.date, p.start]),
    [
      ['soon', '2026-03-02', '16:00'],
      ['next', '2026-03-02', '17:00'],
      ['later', '2026-03-02', '18:00'],
    ],
  );
});

test('skips done, undated, overdue, far-off and already planned work', () => {
  const list = [
    work('done', '2026-03-03', undefined, 'submitted'),
    work('undated'),
    work('past', '2026-03-01'),
    work('far', '2026-04-01'),
    work('planned', '2026-03-03'),
    work('yes', '2026-03-04'),
  ];
  const blocks = [{ id: 'b', assignmentId: 'planned', date: '2026-03-02', start: '16:00', end: '17:00' }];
  assert.deepEqual(
    proposeBlocks(list, blocks, '2026-03-02').map((p) => [p.assignmentId, p.start]),
    [['yes', '17:15']],
  );
});

test('moves to the next day when the afternoon is full, never past the deadline', () => {
  const full = [{ id: 'b', title: 'Busy', date: '2026-03-02', start: '15:00', end: '21:00' }];
  assert.equal(proposeBlocks([work('a', '2026-03-03')], full, '2026-03-02')[0].date, '2026-03-03');
  assert.deepEqual(proposeBlocks([work('a', '2026-03-02')], full, '2026-03-02'), []);
});

test('the demo keeps its own suggested slots', () => {
  assert.equal(proposals.length, 3);
  assert.equal(initialBlocks.length, 3);
});

test('a failed source keeps the work already cached for it', () => {
  const item = (id: string) => ({ ...work(id), id });
  const before: Snapshot = {
    sources: [{ id: 'merlin', name: 'Google Classroom', ok: true, syncedAt: 'earlier' }],
    assignments: [item('merlin:1'), item('corvus:1')],
    announcements: [{ id: 'merlin:n', course: 'C', text: 't' }],
  };
  // The gateway restarted, so it has nothing for the source that is down.
  const after: Snapshot = {
    sources: [
      { id: 'merlin', name: 'Google Classroom', ok: false, reason: 'unavailable' },
      { id: 'corvus', name: 'Blackbaud', ok: true, syncedAt: 'now' },
    ],
    assignments: [item('corvus:2')],
    announcements: [],
  };
  const merged = keepCached(before, after);
  assert.deepEqual(merged.assignments.map((a) => a.id), ['corvus:2', 'merlin:1']);
  assert.deepEqual(merged.announcements.map((a) => a.id), ['merlin:n']);
  assert.equal(merged.sources[0].syncedAt, 'earlier');
  assert.equal(keepCached(null, after), after);
});
