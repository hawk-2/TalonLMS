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
} from './logic.ts';

const today = DEMO_TODAY;
const byId = (id: string) => assignments.find((a) => a.id === id)!;

test('due labels', () => {
  assert.equal(dueLabel(byId('lab-report').due, today), 'Today, 11:59 PM');
  assert.equal(dueLabel(byId('source-analysis').due, today), 'Tue, Dec 15');
  assert.equal(dueLabel(undefined, today), 'No due date');
  assert.equal(dueLabel({ date: today }, today), 'Today');
  assert.equal(dueLabel({ date: today, time: '00:00' }, today), 'Today, 12:00 AM');
  assert.equal(dueLabel({ date: today, time: '12:05' }, today), 'Today, 12:05 PM');
});

test('headings and time ranges', () => {
  assert.equal(dateHeading(today), 'Monday, Dec 14');
  assert.equal(timeRange('16:00', '16:45'), '4:00–4:45 PM');
  assert.equal(timeRange('11:30', '12:15'), '11:30 AM–12:15 PM');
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
