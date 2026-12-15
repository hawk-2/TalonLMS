import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addPin,
  announcementPin,
  assignmentPin,
  contextLabel,
  filePin,
  initialContext,
  MAX_FILE_CHARS,
  MAX_PINS,
  notePin,
  removePin,
  selectedCourses,
  sourcesFor,
  toggleCourse,
  allClasses,
} from './chat-context.ts';
import type { Announcement, Assignment } from './types.ts';

const classes = ['Physics', 'History', 'Algebra II'];
const today = '2026-12-14';
const mk = (id: string, title: string, course: string, extra: Partial<Assignment> = {}): Assignment => ({
  id, title, course, source: 'Blackbaud', status: 'open', ...extra,
});

test('the chat starts on all classes', () => {
  assert.deepEqual(selectedCourses(initialContext, classes), classes);
  assert.equal(contextLabel(initialContext, classes), 'All classes');
});

test('choosing a class narrows it, and choosing every class is all classes again', () => {
  let c = toggleCourse(initialContext, 'Physics', classes);
  assert.deepEqual([c.all, selectedCourses(c, classes)], [false, ['History', 'Algebra II']]);
  c = toggleCourse(c, 'History', classes);
  assert.deepEqual(selectedCourses(c, classes), ['Algebra II']);
  assert.equal(contextLabel(c, classes), 'Algebra II');
  c = toggleCourse(c, 'Physics', classes);
  assert.equal(contextLabel(c, classes), '2 classes');
  c = toggleCourse(c, 'History', classes);
  assert.equal(c.all, true);
  assert.equal(contextLabel(c, classes), 'All classes');
});

test('every class can be switched off, and all classes brings them back', () => {
  let c = initialContext;
  for (const name of classes) c = toggleCourse(c, name, classes);
  assert.deepEqual(selectedCourses(c, classes), []);
  assert.equal(contextLabel(c, classes), 'No classes');
  assert.equal(allClasses(c).all, true);
});

test('classes that no longer exist are ignored', () => {
  const c = { ...initialContext, all: false, courses: ['Physics', 'Gone'] };
  assert.deepEqual(selectedCourses(c, classes), ['Physics']);
});

test('pins are added once, removed by id, and capped', () => {
  const pin = notePin('remember goggles', 'a');
  let c = addPin(initialContext, pin);
  c = addPin(c, pin);
  assert.equal(c.pins.length, 1);
  assert.equal(removePin(c, pin.id).pins.length, 0);
  for (let i = 0; i < 9; i += 1) c = addPin(c, notePin(`n${i}`, `n${i}`));
  assert.equal(c.pins.length, MAX_PINS);
  assert.equal(c.pins.at(-1)?.body, 'n8', 'the newest pins are kept');
});

test('files are clipped to the limit and say so', () => {
  assert.equal(filePin('a.txt', 'short', '1').clipped, false);
  const long = filePin('b.txt', 'x'.repeat(MAX_FILE_CHARS + 50), '2');
  assert.equal(long.clipped, true);
  assert.equal(long.pin.body.length, MAX_FILE_CHARS);
  assert.equal(long.pin.title, 'b.txt');
});

test('pins always go first and records already pinned are not sent twice', () => {
  const lab = mk('lab', 'Energy lab', 'Physics', { due: { date: '2026-12-16' } });
  const all = [lab, mk('essay', 'Energy essay', 'History', { due: { date: '2026-12-15' } })];
  const context = addPin(initialContext, assignmentPin(lab, today));
  const sent = sourcesFor('energy', context, classes, all, [], today);
  assert.equal(sent[0].ref, 'lab');
  assert.equal(sent.filter((s) => s.ref === 'lab').length, 1);
  assert.ok(sent.some((s) => s.ref === 'essay'));
});

test('classes take turns so a busy class cannot crowd out the others', () => {
  const physics = Array.from({ length: 8 }, (_, i) => mk(`p${i}`, `Energy task ${i}`, 'Physics'));
  const history = [mk('h1', 'Energy essay', 'History')];
  const sent = sourcesFor('energy', initialContext, classes, [...physics, ...history], [], today);
  assert.ok(sent.some((s) => s.ref === 'h1'));
  assert.equal(sent.filter((s) => s.course === 'Physics').length, 3);
});

test('only chosen classes are searched, and no classes means only pins', () => {
  const all = [mk('p', 'Energy lab', 'Physics'), mk('h', 'Energy essay', 'History')];
  const history = toggleCourse(toggleCourse(initialContext, 'Physics', classes), 'Algebra II', classes);
  assert.deepEqual(sourcesFor('energy', history, classes, all, [], today).map((s) => s.ref), ['h']);
  let none = initialContext;
  for (const name of classes) none = toggleCourse(none, name, classes);
  assert.deepEqual(sourcesFor('energy', none, classes, all, [], today), []);
  const withNote = addPin(none, notePin('my note', 'n'));
  assert.deepEqual(sourcesFor('energy', withNote, classes, all, [], today).map((s) => s.body), ['my note']);
});

test('the total stays within what the service accepts', () => {
  const many = classes.flatMap((c) => Array.from({ length: 6 }, (_, i) => mk(`${c}${i}`, `Energy ${i}`, c)));
  let context = initialContext;
  for (let i = 0; i < 6; i += 1) context = addPin(context, notePin(`n${i}`, `n${i}`));
  assert.ok(sourcesFor('energy', context, classes, many, [], today).length <= 10);
});

test('announcements pin with their class and no assignment', () => {
  const n: Announcement = { id: 'n1', course: 'Physics', text: 'Bring goggles.' };
  const pin = announcementPin(n);
  assert.deepEqual([pin.kind, pin.course, pin.body, pin.ref], ['announcement', 'Physics', 'Bring goggles.', undefined]);
});
