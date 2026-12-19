import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PlannedBlock } from '../../data/focus-types.ts';
import type { Assignment, StudyBlock } from '../../data/types.ts';
import { buildEvening, deadlinesFor, itemTitle } from './plan-day.ts';

const date = '2026-12-18';
const tomorrow = '2026-12-19';
const assignment: Assignment = {
  id: 'loops', title: 'Loops', course: 'Computer science', source: 'Blackbaud', status: 'open',
};
const byId = new Map([[assignment.id, assignment]]);

function work(start: string, end: string, details: Partial<PlannedBlock> = {}): PlannedBlock {
  return { id: start, title: 'Loops', assignmentId: 'loops', date, start, end, kind: 'work', ...details };
}

test('labels consecutive automatic blocks without passing chunk numbers to Focus as session parts', () => {
  const evening = buildEvening(date, [], [work('21:10', '21:52'), work('21:57', '22:39')], byId, '00:00', {});
  assert.deepEqual(evening.items.map(itemTitle), ['Loops, part 1 of 2', 'Loops, part 2 of 2']);
  assert.ok(evening.items.every((item) => !item.part));
  const shifted = buildEvening(date, [], [work('21:15', '21:57'), work('22:02', '22:44')], byId, '00:00', {});
  assert.deepEqual(shifted.items.map(({ key }) => key), evening.items.map(({ key }) => key));
});

test('keeps automatic and explicit part titles intelligible after pinning', () => {
  const pin: StudyBlock = { id: 'pin', date, start: '19:00', end: '19:42', title: 'Loops, part 2 of 2', assignmentId: 'loops' };
  const auto = buildEvening(date, [pin], [work('21:00', '21:42')], byId, '00:00', {});
  assert.deepEqual(auto.items.map(itemTitle), ['Loops, part 2 of 2', 'Loops, part 1 of 2']);
  const split = buildEvening(date, [pin], [work('21:00', '21:42', { part: { index: 1, count: 2 } })], byId, '00:00', { loops: 2 });
  assert.deepEqual(split.items.map(({ part }) => part?.index), [2, 1]);
});

test('uses bedtime or the last block, and shows next-morning deadlines with their date context', () => {
  const pin = { id: 'late', date: tomorrow, start: '02:00', end: '02:25' };
  const evening = buildEvening(date, [pin], [], byId, '00:30', {});
  assert.deepEqual(evening.window, { start: 900, end: 1585 });
  assert.equal(evening.total, 25);
  assert.deepEqual(buildEvening(tomorrow, [pin], [], byId, '00:30', {}).items, []);
  const deadlines = deadlinesFor([{ ...assignment, due: { date: tomorrow, time: '06:00' } }], date);
  assert.equal(deadlines[0].label, 'Due at 6:00 am the next morning');
});

test('displays a midnight endpoint on its opening date', () => {
  const pin = { id: 'midnight', date, start: '23:30', end: '00:00' };
  const evening = buildEvening(date, [pin], [], byId, '00:00', {});
  assert.deepEqual(evening.items.map(({ start, end }) => [start, end]), [[1410, 1440]]);
  assert.equal(evening.total, 30);
});


test('keeps event and trip identities without treating automatic work as pinned', () => {
  const trip = work('18:00', '18:15', { id: 'travel-home', kind: 'event', title: 'Head home' });
  const event = work('18:15', '19:00', { id: 'calendar-event', kind: 'event', title: 'Practice' });
  const evening = buildEvening(date, [], [trip, event, work('19:00', '19:30')], byId, '00:00', {});
  assert.deepEqual(evening.items.map(({ id }) => id), ['travel-home', 'calendar-event', undefined]);
});
