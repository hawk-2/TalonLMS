import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initialContext, type ChatContext } from './chat-context.ts';
import { chatFocus } from './chat-workspace.ts';
import type { Assignment } from './types.ts';

const courses = ['Advanced Mathematics', 'English', 'Chemistry'];
const work = (id: string, title: string, course: string): Assignment => ({ id, title, course, source: 'Blackbaud', status: 'open' });
const assignments = [work('a', 'Patterns worksheet', 'Advanced Mathematics'), work('b', 'Gatsby essay', 'English'), work('c', 'Titration lab', 'Chemistry')];

test('one chosen class is the focus', () => {
  const context: ChatContext = { all: false, courses: ['English'], pins: [] };
  assert.equal(chatFocus(context, courses, assignments, 'how do I start the lab'), 'English');
});

test('a pinned assignment sets the focus', () => {
  const context: ChatContext = { ...initialContext, pins: [{ id: 'p', kind: 'assignment', title: 'Titration lab', course: 'Chemistry', body: '', ref: 'c' }] };
  assert.equal(chatFocus(context, courses, assignments, 'help'), 'Chemistry');
});

test('the question picks the class of the matching assignment', () => {
  assert.equal(chatFocus(initialContext, courses, assignments, 'Can you explain the patterns worksheet?'), 'Advanced Mathematics');
});

test('no match or a tie across classes gives no focus', () => {
  assert.equal(chatFocus(initialContext, courses, assignments, 'what is due tomorrow'), '');
  const tied = [work('d', 'Unit review', 'English'), work('e', 'Unit review', 'Chemistry')];
  assert.equal(chatFocus(initialContext, courses, tied, 'unit review help'), '');
});

test('classes the person did not choose are never the focus', () => {
  const context: ChatContext = { all: false, courses: ['English', 'Chemistry'], pins: [] };
  assert.equal(chatFocus(context, courses, assignments, 'patterns worksheet'), '');
});
