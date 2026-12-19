import assert from 'node:assert/strict';
import { test } from 'node:test';

import { summarizeNight } from './night.ts';
import { previewCalendar, previewPlanEvent, previewReply, previewSessions, PREVIEW_PLACES } from './preview.ts';
import { lastClosedRound } from './rounds.ts';
import { planTrips } from './travel.ts';

test('the preview has a place to get to on school nights, and the trips can be worked out', () => {
  const monday = new Date(2026, 11, 21).getTime();
  const event = previewCalendar(monday);
  assert.equal(event.length, 1);
  const { trips } = planTrips({
    date: '2026-12-21',
    schoolEnd: 15 * 60,
    places: PREVIEW_PLACES,
    events: [{ id: event[0].id, start: 17 * 60, end: 18 * 60, location: event[0].location }],
  });
  assert.deepEqual(trips.map((trip) => [trip.title, trip.start, trip.end]), [
    ['Head home', '15:00', '15:30'],
    ['Go to Riverside Gym', '16:35', '17:00'],
    ['Head home', '18:00', '18:25'],
  ]);
  assert.deepEqual(previewCalendar(new Date(2026, 11, 19).getTime()), []);
  assert.deepEqual(previewCalendar(new Date(2026, 11, 20).getTime()), []);
});

test('the last closed preview round has the mockup sessions across the day', () => {
  for (const day of [17, 21]) {
    for (const [hour, minute] of [[13, 0], [16, 0], [21, 0], [0, 30]]) {
      const now = new Date(2026, 11, day, hour, minute).getTime();
      const night = summarizeNight(lastClosedRound(now), previewSessions(now), now);
      assert.ok(night);
      assert.deepEqual([night.minutes, night.streak], [176, 6]);
      assert.deepEqual(night.sessions.map((session) => [session.course, session.title, session.minutes, session.plannedMinutes, session.unlocks]), [
        ['Chemistry', 'Problem set 9', 42, 45, 1],
        ['World History', 'Source analysis', 45, 35, 3],
        ['Algebra II', 'Chapter 6 problems', 55, 60, 0],
        ['Spanish', 'Short essay', 34, 30, 1],
      ]);
    }
  }
});

test('the preview board and plan use the mockup and a plausible break', async () => {
  const board = await previewReply('GET', '/v1/leaderboard?group=g&date=d', null) as { rows: { name: string; rating: number; minutesWorked: number; isMe?: boolean }[] };
  assert.deepEqual(board.rows.map(({ name, rating, minutesWorked }) => [name, rating, minutesWorked]), [
    ['Maya', 1131, 201], ['Alex', 1084, 176], ['Theo', 1052, 148], ['Priya', 1017, 162],
    ['Jonah', 968, 95], ['Elena', 941, 120], ['Sam', 902, 88], ['Kofi', 861, 64],
  ]);
  assert.equal(board.rows[1].isMe, true);
  assert.deepEqual(previewPlanEvent('dinner for an hour', { date: '2026-12-17', now: '18:00' }).event,
    { type: 'break', minutes: 60, label: 'Dinner' });
});
