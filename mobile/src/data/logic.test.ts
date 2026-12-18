import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assignments, DEMO_TODAY, initialBlocks } from './demo.ts';
import {
  courses,
  dateHeading,
  dueLabel,
  filterAssignments,
  isUrgent,
  needsStudyBlock,
  newAnnouncements,
  newReturned,
  sortByDue,
  timeRange,
  todaySummary,
  weekBounds,
  workSummary,
} from './logic.ts';

const today = DEMO_TODAY;
const byId = (id: string) => assignments.find((a) => a.id === id)!;

test('due labels', () => {
  assert.equal(dueLabel(byId('lab-report').due, today), 'Today, 11:59 pm');
  assert.equal(dueLabel(byId('source-analysis').due, today), 'Tue, Dec 15');
  assert.equal(dueLabel(undefined, today), 'No due date');
  assert.equal(dueLabel({ date: today }, today), 'Today');
  assert.equal(dueLabel({ date: today, time: '00:00' }, today), 'Today, 12:00 am');
  assert.equal(dueLabel({ date: today, time: '12:05' }, today), 'Today, 12:05 pm');
});

test('headings and time ranges', () => {
  assert.equal(dateHeading(today), 'Monday, Dec 14');
  assert.equal(timeRange('16:00', '16:45'), '4:00 to 4:45 pm');
  assert.equal(timeRange('11:30', '12:15'), '11:30 am to 12:15 pm');
});

test('only open work due today or earlier is urgent', () => {
  assert.equal(isUrgent(byId('lab-report'), today), true);
  assert.equal(isUrgent(byId('source-analysis'), today), false);
  assert.equal(isUrgent({ ...byId('lab-report'), status: 'returned' }, today), false);
});

test('undated work sorts last', () => {
  const sorted = sortByDue([byId('vectors'), byId('act-ii'), byId('lab-report')]);
  assert.deepEqual(sorted.map((a) => a.id), ['lab-report', 'act-ii', 'vectors']);
});

test('filters', () => {
  assert.equal(filterAssignments(assignments, 'all', today).length, 6);
  assert.equal(filterAssignments(assignments, 'upcoming', today).length, 5);
  assert.deepEqual(
    filterAssignments(assignments, 'returned', today).map((a) => a.id),
    ['vectors'],
  );
});

test('course counts match the design', () => {
  assert.deepEqual(
    courses(assignments).map((c) => [c.name, c.sources.join(' + '), c.count]),
    [
      ['Physics', 'Talon native LMS + Google Classroom', 2],
      ['Algebra II', 'Blackbaud', 1],
      ['World History', 'Google Classroom', 2],
      ['English', 'Blackbaud', 1],
    ],
  );
});

test('today summary and missing study blocks', () => {
  assert.equal(todaySummary(assignments, today), 'Two assignments due tonight');
  assert.equal(todaySummary([byId('lab-report')], today), 'One assignment due tonight');
  assert.equal(todaySummary([], today), 'Nothing due tonight');
  assert.deepEqual(
    needsStudyBlock(assignments, initialBlocks, today).map((a) => a.course),
    ['Algebra II'],
  );
});

test('unseen announcements come newest first', () => {
  const list = [
    { id: 'old', course: 'C', text: 'o', postedAt: '2026-12-01T10:00:00Z' },
    { id: 'undated', course: 'C', text: 'u' },
    { id: 'new', course: 'C', text: 'n', postedAt: '2026-12-13T10:00:00Z' },
  ];
  assert.deepEqual(newAnnouncements(list, []).map((a) => a.id), ['new', 'old', 'undated']);
  assert.deepEqual(newAnnouncements(list, ['new']).map((a) => a.id), ['old', 'undated']);
});

test('returned work is new until it has been seen', () => {
  assert.deepEqual(newReturned(assignments, []).map((a) => a.id), ['vectors']);
  assert.deepEqual(newReturned(assignments, ['vectors']), []);
});

test('the week runs Monday to Sunday', () => {
  assert.deepEqual(weekBounds('2026-12-14'), { first: '2026-12-14', last: '2026-12-20' });
  assert.deepEqual(weekBounds('2026-12-20'), { first: '2026-12-14', last: '2026-12-20' });
  assert.deepEqual(weekBounds('2026-12-17'), { first: '2026-12-14', last: '2026-12-20' });
  // Across a month and a year.
  assert.deepEqual(weekBounds('2027-01-01'), { first: '2026-12-28', last: '2027-01-03' });
});

test('the work summary counts open work due this week and everything handed in', () => {
  const item = (id: string, status: 'open' | 'submitted' | 'returned', date?: string) => ({
    ...byId('lab-report'),
    id,
    status,
    due: date ? { date } : undefined,
  });
  const list = [
    item('mon', 'open', '2026-12-14'),
    item('sun', 'open', '2026-12-20'),
    item('next-mon', 'open', '2026-12-21'),
    item('last-sun', 'open', '2026-12-13'),
    item('undated', 'open'),
    item('done', 'submitted', '2026-12-15'),
    item('back', 'returned', '2026-11-02'),
  ];
  assert.deepEqual(workSummary(list, today), { dueThisWeek: 2, finished: 2 });
  assert.deepEqual(workSummary([], today), { dueThisWeek: 0, finished: 0 });
});
