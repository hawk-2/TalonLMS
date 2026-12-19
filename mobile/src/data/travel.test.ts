import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  blockedMinutes,
  classifyPlace,
  DEFAULT_PLACES,
  minutesFor,
  otherPlaces,
  placeKey,
  planTrips,
  readPlaces,
  schoolEndFor,
  shortName,
  type Places,
} from './travel.ts';

const DATE = '2026-12-15'; // a Tuesday
const SUNDAY = '2026-12-20';

const places = (changes: Partial<Places> = {}): Places => ({ ...DEFAULT_PLACES, schoolEnd: { ...DEFAULT_PLACES.schoolEnd }, saved: {}, ...changes });
const home = places({ home: '12 Oak St', school: 'Lincoln High School' });
const kind = (location: string | null | undefined, saved: Places = home) => classifyPlace(location, saved).kind;
const event = (id: string, start: number, end: number, location?: string | null) => ({ id, start, end, location });
const at = (hour: number, minute = 0) => hour * 60 + minute;
type Planned = ReturnType<typeof planTrips>;
const rows = (planned: Planned | Planned['trips']) => (Array.isArray(planned) ? planned : planned.trips).map((t) => [t.id, t.title, t.start, t.end]);
const plan = (events: ReturnType<typeof event>[], changes: Partial<Places> = {}, schoolEnd: number | null = at(15), date = DATE) =>
  planTrips({ date, events, schoolEnd, places: places(changes) });

test('blocked time is the trip plus a quarter, at least 10 more, rounded up to 5', () => {
  assert.deepEqual([0, 5, 10, 20, 30, 40, 60, 180].map(blockedMinutes), [10, 15, 20, 30, 40, 50, 75, 225]);
  assert.equal(blockedMinutes(-20), 10);
  assert.equal(blockedMinutes(Number.NaN), 10);
});

test('a place is sorted into none, online, home, school or other', () => {
  assert.equal(kind(undefined), 'none');
  assert.equal(kind(''), 'none');
  assert.equal(kind('   '), 'none');
  for (const online of ['Zoom', 'https://zoom.us/j/123', 'Google Meet', 'meet', 'Microsoft Teams', 'Webex: 555 0100', 'Phone: 5550100', 'Online', 'Virtual', 'Remote', 'Video call with coach', 'www.meet.example.com/x']) {
    assert.equal(kind(online), 'online', online);
  }
  assert.equal(kind('12 Oak Street'), 'home');
  assert.equal(kind('12 oak st.'), 'home');
  assert.equal(kind('Apt 2, 12 OAK ST'), 'home');
  assert.equal(kind('Home'), 'home');
  assert.equal(kind('Lincoln High School'), 'school');
  assert.equal(kind('Lincoln High'), 'school');
  assert.equal(kind('Lincoln'), 'school');
  assert.equal(kind('School'), 'school');
  assert.equal(kind('Riverside Gym, 900 Riverside Ave'), 'other');
  assert.equal(kind('Meet at Riverside Gym'), 'other');
  // The same street or a shared word isn't the same place.
  assert.equal(kind('Oak Street'), 'home');
  assert.equal(kind('900 Oak Street'), 'other');
  assert.equal(kind('Lincoln Park'), 'other');
  assert.equal(kind('Lincoln High gym'), 'school');
});

test('a short name does not match on its own letters', () => {
  assert.equal(kind('Oakland Pool', places({ home: 'Jo', school: '' })), 'other');
  assert.equal(kind('22 School Street', places({ home: 'Jo', school: '' })), 'other');
  assert.equal(kind('12 Oak St', places({ home: 'Oak', school: '' })), 'other');
  assert.equal(kind('123 Oakridge', places({ home: '12 Oak St', school: '' })), 'other');
});

test('without a saved name, only the plain word counts', () => {
  const blank = places();
  assert.equal(classifyPlace('Home', blank).kind, 'home');
  assert.equal(classifyPlace('School', blank).kind, 'school');
  assert.equal(classifyPlace('Grandma\'s house', blank).kind, 'other');
  assert.equal(classifyPlace('22 School Street', blank).kind, 'other');
  assert.equal(classifyPlace('At school', blank).kind, 'school');
  assert.equal(classifyPlace('My home', places({ home: '12 Oak St' })).kind, 'home');
});

test('the same place has one key, whatever its spelling', () => {
  assert.equal(placeKey('900 Riverside Ave.'), placeKey('900   RIVERSIDE AVENUE'));
  assert.equal(placeKey('5 N. Main St, Apt 3B'), '5 north main street apartment 3b');
  assert.notEqual(placeKey('Riverside Gym'), placeKey('Riverside Pool'));
  assert.equal(shortName('Riverside Gym, 900 Riverside Ave, Room 2'), 'Riverside Gym');
  assert.equal(shortName(' , 900 Riverside Ave'), ', 900 Riverside Ave');
  assert.equal(shortName('x'.repeat(100)).length, 60);
  assert.equal(shortName('Riverside Gym\n900 Riverside Ave, Springfield'), 'Riverside Gym');
  assert.equal(classifyPlace('Riverside Gym\n900 Riverside Ave', home).key, 'riverside gym');
});

test('minutes come from the student, the commute or the default', () => {
  const saved = places({ school: 'Lincoln High School', commute: 20, other: 15, saved: { 'riverside gym': 45 } });
  assert.equal(minutesFor(classifyPlace('Home', saved), saved), 20);
  assert.equal(minutesFor(classifyPlace('Lincoln High', saved), saved), 20);
  assert.equal(minutesFor(classifyPlace('Riverside Gym', saved), saved), 45);
  assert.equal(minutesFor(classifyPlace('Riverside GYM!!', saved), saved), 45);
  assert.equal(minutesFor(classifyPlace('The Pool', saved), saved), 15);
});

test('school ends on weekdays only, at the saved time or not at all', () => {
  const saved = places({ schoolEnd: { mon: '14:30', tue: null, wed: '15:00', thu: '07:45', fri: '15:00' } });
  assert.equal(schoolEndFor('2026-12-14', saved), at(14, 30)); // Monday
  assert.equal(schoolEndFor(DATE, saved), null);
  assert.equal(schoolEndFor('2026-12-17', saved), at(7, 45));
  assert.equal(schoolEndFor(SUNDAY, saved), null);
  assert.equal(schoolEndFor('2026-12-19', DEFAULT_PLACES), null); // Saturday
  assert.equal(schoolEndFor(DATE, DEFAULT_PLACES), at(15));
});

test('older and broken saved data loads with defaults', () => {
  assert.deepEqual(readPlaces(undefined), DEFAULT_PLACES);
  assert.deepEqual(readPlaces('nope'), DEFAULT_PLACES);
  assert.deepEqual(readPlaces({}), DEFAULT_PLACES);
  assert.deepEqual(
    readPlaces({ home: '  12 Oak St ', school: 4, commute: 47, other: -30, schoolEnd: { mon: '25:00', tue: null, wed: '14:05' }, saved: { gym: 12, bad: 'x', '': 20 } }),
    { ...DEFAULT_PLACES, home: '12 Oak St', commute: 45, other: 0, schoolEnd: { mon: '15:00', tue: null, wed: '14:05', thu: '15:00', fri: '15:00' }, saved: { gym: 10 } },
  );
  assert.equal(readPlaces({ home: 'x'.repeat(200) }).home.length, 120);
});

test('other places are listed once each, without home and school', () => {
  const list = otherPlaces(
    [{ location: 'Riverside Gym, 900 Riverside Ave' }, { location: null }, {}, { location: '12 Oak St' }, { location: 'riverside gym' }, { location: 'Zoom' }, { location: 'Lincoln High' }, { location: 'The Pool' }],
    home,
  );
  assert.deepEqual(list, [{ key: 'riverside gym', name: 'Riverside Gym' }, { key: 'pool', name: 'The Pool' }]);
});

test('after school the student goes straight home', () => {
  assert.deepEqual(rows(plan([])), [['travel-home-school', 'Head home', '15:00', '15:40']]);
  assert.equal(plan([], {}, at(15)).homeBy, at(15, 40));
  assert.equal(plan([], { commute: 0 }).homeBy, at(15, 10));
});

test('there is no school trip on weekends and days off', () => {
  assert.deepEqual(plan([], {}, null, SUNDAY).trips, []);
  assert.equal(plan([], {}, null).homeBy, null);
});

test('trips end when the event starts and go home at the end', () => {
  const { trips, homeBy } = plan([event('gym', at(18), at(20), 'Riverside Gym')], { saved: { 'riverside gym': 20 } });
  assert.deepEqual(rows(trips), [
    ['travel-home-school', 'Head home', '15:00', '15:40'],
    ['travel-gym', 'Go to Riverside Gym', '17:30', '18:00'],
    ['travel-home-gym', 'Head home', '20:00', '20:30'],
  ]);
  assert.equal(homeBy, at(15, 40));
});

test('an event at school soon after school ends needs no trip in between', () => {
  const { trips } = plan([event('rehearsal', at(15, 15), at(16, 30), 'Lincoln High School'), event('gym', at(19), at(20), 'Riverside Gym')], { school: 'Lincoln High School' });
  assert.deepEqual(rows(trips), [
    ['travel-home-rehearsal', 'Head home', '16:30', '17:10'],
    ['travel-gym', 'Go to Riverside Gym', '18:20', '19:00'],
    ['travel-home-gym', 'Head home', '20:00', '20:40'],
  ]);
});

test('a gap too short for a visit home goes straight from one place to the next, using the longer time', () => {
  const { trips } = plan(
    [event('gym', at(16), at(17, 30), 'Riverside Gym'), event('lesson', at(18), at(19), 'Ms. Chen, 44 Elm Ave')],
    { saved: { 'riverside gym': 10, 'ms chen': 40 } },
  );
  assert.deepEqual(rows(trips), [
    ['travel-gym', 'Go to Riverside Gym', '15:20', '16:00'],
    // 50 minutes would be right, but the student isn't free until 17:30.
    ['travel-lesson', 'Go to Ms. Chen', '17:30', '18:00'],
    ['travel-home-lesson', 'Head home', '19:00', '19:50'],
  ]);
});

test('a long enough gap is spent at home', () => {
  const { trips } = plan([event('gym', at(16), at(17), 'Riverside Gym'), event('lesson', at(19, 30), at(20), 'Ms. Chen, 44 Elm Ave')]);
  assert.deepEqual(rows(trips), [
    ['travel-gym', 'Go to Riverside Gym', '15:20', '16:00'],
    ['travel-home-gym', 'Head home', '17:00', '17:40'],
    ['travel-lesson', 'Go to Ms. Chen', '18:50', '19:30'],
    ['travel-home-lesson', 'Head home', '20:00', '20:40'],
  ]);
});

test('events with no place or online ones need no trip and do not move the student', () => {
  const { trips } = plan([event('busy', at(15, 30), at(16)), event('call', at(17), at(17, 30), 'Zoom'), event('gym', at(18), at(19), 'Riverside Gym')]);
  assert.deepEqual(rows(trips), [
    ['travel-home-school', 'Head home', '15:00', '15:40'],
    ['travel-gym', 'Go to Riverside Gym', '17:20', '18:00'],
    ['travel-home-gym', 'Head home', '19:00', '19:40'],
  ]);
});

test('an event at home while already home needs no trip, and one elsewhere goes home from school', () => {
  const { trips } = plan([event('chores', at(16, 10), at(17), '12 Oak Street')], { home: '12 Oak St' });
  assert.deepEqual(rows(trips), [['travel-chores', 'Head home', '15:30', '16:10']]);
  const evening = plan([event('chores', at(16, 10), at(17), '12 Oak Street'), event('gym', at(18), at(19), 'Riverside Gym')], { home: '12 Oak St' });
  assert.deepEqual(rows(evening.trips), [
    ['travel-chores', 'Head home', '15:30', '16:10'],
    ['travel-gym', 'Go to Riverside Gym', '17:20', '18:00'],
    ['travel-home-gym', 'Head home', '19:00', '19:40'],
  ]);
});

test('without school the day starts from home', () => {
  assert.deepEqual(rows(plan([event('gym', at(11), at(12), 'Riverside Gym')], {}, null, SUNDAY)), [
    ['travel-gym', 'Go to Riverside Gym', '10:20', '11:00'],
    ['travel-home-gym', 'Head home', '12:00', '12:40'],
  ]);
});

test('a trip the student cannot make in time is clipped, never negative', () => {
  const { trips } = plan([event('gym', at(15, 20), at(16), 'Riverside Gym'), event('far', at(15, 30), at(17), 'The Pool')]);
  // The pool has started before the student is free, so it's no use going.
  assert.deepEqual(rows(trips), [
    ['travel-gym', 'Go to Riverside Gym', '15:00', '15:20'],
    ['travel-home-gym', 'Head home', '16:00', '16:40'],
  ]);
  // An event that ended during school does not move them.
  assert.deepEqual(rows(plan([event('early', at(14), at(14, 50), 'The Pool'), event('gym', at(18), at(19), 'Riverside Gym')])).map((r) => r[0]), [
    'travel-home-school', 'travel-gym', 'travel-home-gym',
  ]);
  // Leaving school early for an appointment: the way home starts there.
  assert.deepEqual(rows(plan([event('dentist', at(14), at(15, 30), 'Dr. Lee')])), [['travel-home-dentist', 'Head home', '15:30', '16:10']]);
  // No time at all: the student is simply late.
  assert.deepEqual(rows(plan([event('gym', at(15, 5), at(16), 'Riverside Gym')], { saved: { 'riverside gym': 180 } })), [
    ['travel-gym', 'Go to Riverside Gym', '15:00', '15:05'],
    ['travel-home-gym', 'Head home', '16:00', '19:45'],
  ]);
});

test('trips past midnight land on the next date', () => {
  const { trips } = plan([event('late', at(23, 20), at(23, 50), 'The Pool')]);
  assert.deepEqual(trips.slice(2), [
    { id: 'travel-home-late', title: 'Head home', start: '23:50', end: '23:59', date: DATE, kind: 'travel' },
    { id: 'travel-home-late-1', title: 'Head home', start: '00:00', end: '00:30', date: '2026-12-16', kind: 'travel' },
  ]);
  assert.equal(trips[1].date, DATE);
});

test('a trip is cut at midnight into one block per day', () => {
  const { trips } = plan([event('late', at(23, 50), at(23, 55), 'The Pool')]);
  assert.deepEqual(rows(trips).slice(2), [
    ['travel-home-late', 'Head home', '23:55', '23:59'],
    ['travel-home-late-1', 'Head home', '00:00', '00:35'],
  ]);
  assert.equal(trips[3].date, '2026-12-16');
});

test('ids are stable between renders whatever order the events arrive in', () => {
  const events = [event('b', at(17), at(18), 'The Pool'), event('a', at(19), at(20), 'Riverside Gym')];
  const first = rows(plan(events));
  const again = rows(plan([...events].reverse()));
  assert.deepEqual(again, first);
  assert.equal(new Set(first.map((r) => r[0])).size, first.length);
});
