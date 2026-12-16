import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allowedRequest, localDue, optional, topicGaps, toSnapshot } from './map.mjs';

const ref = (id) => ({ resource_id: id });
const meta = (id) => ({ ref: ref(id) });
const at = (iso) => ({ seconds: String(Date.parse(iso) / 1000), nanos: 0 });
const text = (body, format = 'TEXT_FORMAT_PLAIN') => ({ blocks: [{ text: { body, format } }] });

const raw = {
  student: 'me',
  sections: [{ metadata: meta('s1'), title: 'Physics' }],
  assignments: [
    { metadata: meta('a1'), section: ref('s1'), title: 'Lab', due_at: at('2026-12-15T04:59:00Z'), instructions: text('Do it.') },
    { metadata: meta('a2'), section: ref('s1'), title: 'Done', due_at: at('2026-12-16T12:00:00Z') },
    { metadata: meta('a3'), section: ref('s1'), title: 'Back' },
  ],
  studentAssignments: [
    { assignment: ref('a2'), progress: 'PROGRESS_STATUS_COMPLETED' },
    { assignment: ref('a3'), progress: 'PROGRESS_STATUS_COMPLETED' },
  ],
  submissions: [{ assignment: ref('a3'), status: 'SUBMISSION_STATUS_RETURNED' }],
  announcements: [{ metadata: meta('n1'), section: ref('s1'), title: 'Note', content: text('Bring goggles.') }],
};

test('maps records into app assignments, in the local timezone', () => {
  const snap = toSnapshot(raw, { id: 'merlin', name: 'Google Classroom' }, 'America/New_York');
  assert.deepEqual(snap.assignments.map((a) => [a.id, a.course, a.status]), [
    ['merlin:a1', 'Physics', 'open'],
    ['merlin:a2', 'Physics', 'submitted'],
    ['merlin:a3', 'Physics', 'returned'],
  ]);
  assert.deepEqual(snap.assignments[0].due, { date: '2026-12-14', time: '23:59' });
  assert.equal(snap.assignments[0].instructions, 'Do it.');
  assert.equal(snap.assignments[2].due, undefined);
  assert.deepEqual(snap.announcements, [{ id: 'merlin:n1', course: 'Physics', text: 'Note: Bring goggles.' }]);
});

test('a missing timestamp gives no due date', () => {
  assert.equal(localDue(null, 'UTC'), undefined);
  assert.deepEqual(localDue(at('2026-01-05T00:00:00Z'), 'UTC'), { date: '2026-01-05', time: '00:00' });
});

test('only local hosts and the local web app may call the gateway', () => {
  assert.equal(allowedRequest({ host: '127.0.0.1:8787' }), true);
  assert.equal(allowedRequest({ host: 'localhost:8787', origin: 'http://localhost:8081' }), true);
  assert.equal(allowedRequest({ host: 'evil.example:8787' }), false);
  assert.equal(allowedRequest({ host: 'localhost:8787', origin: 'https://evil.example' }), false);
});

test('HTML instructions are shown as plain text', () => {
  const html = text('<p>Read <b>pages 1&ndash;2</b> &amp; answer.</p><p>Then submit.</p>', 'TEXT_FORMAT_HTML');
  const snap = toSnapshot(
    { ...raw, assignments: [{ ...raw.assignments[0], instructions: html }] },
    { id: 'corvus', name: 'Blackbaud' },
    'UTC',
  );
  assert.equal(snap.assignments[0].instructions, 'Read pages 1–2 & answer.\nThen submit.');
});

test('a list the provider does not offer is empty, and real failures still fail', async () => {
  const fail = (code) => () => Promise.reject(Object.assign(new Error('x'), { code }));
  // 12 is UNIMPLEMENTED: the live Blackbaud profile answers submissions this way.
  assert.deepEqual(await optional(fail(12)), []);
  await assert.rejects(optional(fail(16)));
  assert.deepEqual(await optional(async () => [1]), [1]);
});

test('assignments link to their page on the platform', () => {
  const at = (source, assignment) =>
    toSnapshot({ ...raw, assignments: [assignment] }, source, 'UTC').assignments[0].url;
  const merlin = { id: 'merlin', name: 'Google Classroom' };
  const corvus = { id: 'corvus', name: 'Blackbaud' };
  const base = raw.assignments[0];
  const withMeta = (extra) => ({ ...base, metadata: { ref: { resource_id: 'a1', ...extra.ref }, ...extra.meta } });

  assert.equal(
    at(merlin, withMeta({ meta: { web_url: 'https://classroom.google.com/c/1/a/2' } })),
    'https://classroom.google.com/c/1/a/2',
  );
  // Corvus sends no link, so a real school falls back to its Assignment Center.
  assert.equal(
    at(corvus, withMeta({ ref: { instance_id: 'hunterschools' } })),
    'https://hunterschools.myschoolapp.com/app/student#studentmyday/assignment-center',
  );
  assert.equal(at(corvus, withMeta({ ref: { instance_id: 'corvus-fixture' } })), undefined);
  assert.equal(at(merlin, withMeta({ meta: { web_url: 'javascript:alert(1)' } })), undefined);
});

test('announcements carry when they were posted', () => {
  const snap = toSnapshot(
    { ...raw, announcements: [{ ...raw.announcements[0], published_at: { seconds: '1797206400' } }] },
    { id: 'merlin', name: 'Google Classroom' },
    'UTC',
  );
  assert.equal(snap.announcements[0].postedAt, new Date(1797206400 * 1000).toISOString());
});

const html = (body) => text(body, 'TEXT_FORMAT_HTML');
const corvus = { id: 'corvus', name: 'Blackbaud' };
const unit = {
  ...raw,
  topics: [
    { metadata: meta('t1'), section: ref('s1'), title: 'Motion' },
    { metadata: meta('t2'), section: ref('s2'), title: 'Elsewhere' },
  ],
  assignments: [
    { ...raw.assignments[0], topic: ref('t1') },
    { ...raw.assignments[1], topic: ref('t9') },
    raw.assignments[2],
  ],
  materials: [
    { metadata: meta('m1'), section: ref('s1'), topic: ref('t1'), title: 'Velocity notes', content: html('<p>Speed is <b>distance</b> over time.</p>') },
    { metadata: meta('m2'), section: ref('s1'), title: 'Worksheet', content: { blocks: [{ file: { filename: 'motion.pdf' } }] } },
    { metadata: meta('m3'), section: ref('s1'), title: 'Reference', content: { blocks: [{ link: { url: 'https://example.invalid/r', title: 'Reference' } }] } },
    { metadata: meta('m4'), section: ref('s1'), title: 'Hidden draft', published: false },
    { metadata: meta('m5'), section: ref('s1'), title: '' },
  ],
};

test('an assignment carries the title of its topic, and a missing topic adds nothing', () => {
  const snap = toSnapshot(unit, corvus, 'UTC');
  assert.equal(snap.assignments[0].topic, 'Motion');
  // Motion is the only topic of its class, so assignments the provider left unfiled go under it.
  assert.equal(snap.assignments[1].topic, 'Motion');
  assert.equal(snap.assignments[2].topic, 'Motion');
  // A topic id only means something inside its own class.
  const other = (topic) => toSnapshot({ ...unit, assignments: [{ ...unit.assignments[0], section: ref('s2'), topic: ref(topic) }] }, corvus, 'UTC');
  assert.equal(other('t2').assignments[0].topic, 'Elsewhere');
  // t1 belongs to s1, so s2 ignores it and falls back to its only topic.
  assert.equal(other('t1').assignments[0].topic, 'Elsewhere');
});

const twoTopics = {
  ...unit,
  topics: [...unit.topics, { metadata: meta('t3'), section: ref('s1'), title: 'Energy' }],
};

test('with several topics, an unfiled assignment takes a remembered match that names one of them', () => {
  const asked = [];
  const matched = (classId, id) => (asked.push([classId, id]), { a1: 'Energy', a2: 'Nowhere', a3: null }[id]);
  const { assignments } = toSnapshot(twoTopics, corvus, 'UTC', matched);
  // a1 has its own topic, so it is never looked up and the match is not used.
  assert.equal(assignments[0].topic, 'Motion');
  assert.ok(!asked.some(([, id]) => id === 'a1'));
  // A title that is not one of the class's topics, or no match, adds nothing.
  assert.ok(!('topic' in assignments[1]));
  assert.ok(!('topic' in assignments[2]));
  const found = toSnapshot({ ...twoTopics, assignments: [raw.assignments[2]] }, corvus, 'UTC', () => 'Energy');
  assert.equal(found.assignments[0].topic, 'Energy');
  assert.ok(!('topic' in toSnapshot(twoTopics, corvus, 'UTC').assignments[2]), 'no matcher, no topic');
});

test('topicGaps lists open, unfiled assignments of classes with two or more topics', () => {
  const open = { metadata: meta('a4'), section: ref('s1'), title: 'Quiz' };
  const gaps = topicGaps({ ...twoTopics, assignments: [...twoTopics.assignments, open] });
  // a1 is filed, a2 is handed in, a3 is returned, so only a4 is left.
  assert.deepEqual(gaps, [{ classId: 's1', topics: ['Motion', 'Energy'], assignments: [{ id: 'a4', title: 'Quiz' }] }]);
  assert.deepEqual(topicGaps({ ...unit, assignments: [open] }), [], 'one topic needs no matching');
  assert.deepEqual(topicGaps({ ...raw, topics: [], assignments: [open] }), [], 'no topics, nothing to match');
  // An unlisted topic reference counts as unfiled.
  const stale = { ...open, topic: ref('t9') };
  assert.equal(topicGaps({ ...twoTopics, assignments: [stale] })[0].assignments.length, 1);
});

test('materials become plain text records with their topic', () => {
  const { materials } = toSnapshot(unit, corvus, 'UTC');
  assert.deepEqual(materials, [
    { id: 'corvus:m1', course: 'Physics', title: 'Velocity notes', topic: 'Motion', text: 'Speed is distance over time.' },
    { id: 'corvus:m2', course: 'Physics', title: 'Worksheet', text: 'Files: motion.pdf' },
    { id: 'corvus:m3', course: 'Physics', title: 'Reference' },
  ]);
  const long = toSnapshot({ ...unit, materials: [{ ...unit.materials[0], content: text('word '.repeat(1000)) }] }, corvus, 'UTC');
  assert.ok(long.materials[0].text.length <= 1500);
  assert.match(long.materials[0].text, /…$/);
});

const points = (earned, maximum) => ({ points: { earned, ...(maximum === undefined ? {} : { maximum }) } });
const graded = (extra) => ({ metadata: meta('g'), student: ref('me'), assignment: ref('a1'), status: 'GRADE_STATUS_PUBLISHED', ...extra });

test('grades and handed-in work from other students, or with no signed-in student, are left out', () => {
  const theirs = graded({ student: ref('someone-else'), value: { points: { earned: 9, maximum: 10 } }, feedback: text('Not yours') });
  const work = { assignment: ref('a1'), author: ref('someone-else'), status: 'SUBMISSION_STATUS_SUBMITTED', content: text('Their essay') };
  const other = toSnapshot({ ...raw, student: 'me', grades: [theirs], submissions: [work] }, corvus, 'UTC').assignments[0];
  assert.ok(!('grade' in other));
  assert.ok(!('submittedText' in other));
  const mine = graded({ value: { points: { earned: 1, maximum: 2 } } });
  const unknown = toSnapshot({ ...raw, student: undefined, grades: [mine] }, corvus, 'UTC').assignments[0];
  assert.ok(!('grade' in unknown));
});

test('a grade gives a short label and the teacher comment as plain text', () => {
  const grade = (g) => toSnapshot({ ...raw, grades: [g] }, corvus, 'UTC').assignments[0].grade;
  assert.deepEqual(grade(graded({ value: points(12, 10), feedback: html('<p>Extra credit included.</p>') })), { display: '12/10', feedback: 'Extra credit included.' });
  assert.deepEqual(grade(graded({ value: points(8.5) })), { display: '8.5 points' });
  assert.deepEqual(grade(graded({ value: { percentage: 91.256 } })), { display: '91.26%' });
  assert.deepEqual(grade(graded({ value: { textual: 'B+' } })), { display: 'B+' });
  assert.deepEqual(grade(graded({ value: { passed: false } })), { display: 'Not passed' });
  assert.deepEqual(grade(graded({ display_value: 'A-', value: points(9, 10) })), { display: 'A-' });
  assert.deepEqual(grade(graded({ status: 'GRADE_STATUS_EXEMPT' })), { display: 'Exempt' });
  // Feedback only, as Corvus sends a comment with no points.
  assert.deepEqual(grade(graded({ status: undefined, feedback: text('Good start.') })), { feedback: 'Good start.' });
  assert.equal(grade(graded({ value: {} })), undefined);
});

test('a grade the teacher has not released never reaches the app', () => {
  for (const status of ['GRADE_STATUS_PENDING', 'GRADE_STATUS_DRAFT', 'GRADE_STATUS_WITHHELD']) {
    const snap = toSnapshot({ ...raw, grades: [graded({ status, value: points(1, 2), feedback: text('Secret') })] }, corvus, 'UTC');
    assert.ok(!('grade' in snap.assignments[0]), status);
  }
});

test('the newest grade for an assignment wins, and feedback is bounded', () => {
  const old = graded({ value: points(5, 10), graded_at: at('2026-11-01T00:00:00Z') });
  const fresh = graded({ value: points(9, 10), graded_at: at('2026-12-01T00:00:00Z'), feedback: text('x'.repeat(5000)) });
  const { grade } = toSnapshot({ ...raw, grades: [fresh, old] }, corvus, 'UTC').assignments[0];
  assert.equal(grade.display, '9/10');
  assert.ok(grade.feedback.length <= 1000);
});

test('the latest handed-in submission becomes plain text, drafts and empty ones are skipped', () => {
  const sub = (status, when, body) => ({ assignment: ref('a1'), author: ref('me'), status, submitted_at: at(when), content: html(body) });
  const snap = toSnapshot(
    {
      ...raw,
      submissions: [
        sub('SUBMISSION_STATUS_SUBMITTED', '2026-12-01T00:00:00Z', '<p>First try.</p>'),
        sub('SUBMISSION_STATUS_SUBMITTED', '2026-12-05T00:00:00Z', '<p>Second <i>try</i> &amp; fix.</p>'),
        sub('SUBMISSION_STATUS_DRAFT', '2026-12-09T00:00:00Z', '<p>Unfinished.</p>'),
        { assignment: ref('a2'), status: 'SUBMISSION_STATUS_SUBMITTED' },
        { assignment: ref('a3'), author: ref('me'), status: 'SUBMISSION_STATUS_RETURNED', content: text('y'.repeat(4000)) },
      ],
    },
    corvus,
    'UTC',
  );
  assert.equal(snap.assignments[0].submittedText, 'Second try & fix.');
  assert.ok(!('submittedText' in snap.assignments[1]));
  assert.ok(snap.assignments[2].submittedText.length <= 1500);
  // Returned work still counts as returned.
  assert.equal(snap.assignments[2].status, 'returned');
});

test('a provider with no topics, materials or grades gives the same snapshot as before', () => {
  const snap = toSnapshot(raw, corvus, 'UTC');
  assert.deepEqual(snap.materials, []);
  for (const a of snap.assignments) {
    assert.ok(!('topic' in a) && !('grade' in a) && !('submittedText' in a));
  }
});

test('optional can also treat another status as an empty list', async () => {
  const fail = (code) => () => Promise.reject(Object.assign(new Error('x'), { code }));
  assert.deepEqual(await optional(fail(7), [7]), []);
  await assert.rejects(optional(fail(7)));
  await assert.rejects(optional(fail(14), [7]));
});
