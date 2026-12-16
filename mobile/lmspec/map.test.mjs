import assert from 'node:assert/strict';
import { test } from 'node:test';

import { localDue, optional, toSnapshot } from './map.mjs';

const ref = (id) => ({ resource_id: id });
const meta = (id) => ({ ref: ref(id) });
const at = (iso) => ({ seconds: String(Date.parse(iso) / 1000), nanos: 0 });
const text = (body, format = 'TEXT_FORMAT_PLAIN') => ({ blocks: [{ text: { body, format } }] });

const raw = {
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

const withMe = (extra) => ({ ...raw, student: 'me', ...extra });
const grade = (assignment, fields) => ({ student: ref('me'), assignment: ref(assignment), ...fields });
const corvus = { id: 'corvus', name: 'Blackbaud' };

test('a released grade and its comment reach the assignment', () => {
  const snap = toSnapshot(
    withMe({
      grades: [
        grade('a1', { status: 'GRADE_STATUS_PUBLISHED', value: { points: { earned: 9, maximum: 10 } }, feedback: text('<p>Clear <b>method</b>.</p>', 'TEXT_FORMAT_HTML') }),
        grade('a2', { status: 'GRADE_STATUS_PUBLISHED', display_value: 'A-' }),
        grade('a3', { status: 'GRADE_STATUS_PUBLISHED', value: { points: { maximum: 10 } } }),
      ],
    }),
    corvus,
    'UTC',
  );
  assert.deepEqual(snap.assignments[0].grade, { display: '9/10', feedback: 'Clear method.' });
  assert.deepEqual(snap.assignments[1].grade, { display: 'A-' });
  // Protobuf JSON leaves out an earned score of 0.
  assert.deepEqual(snap.assignments[2].grade, { display: '0/10' });
});

test('grades the teacher has not released are dropped', () => {
  const hidden = ['GRADE_STATUS_PENDING', 'GRADE_STATUS_DRAFT', 'GRADE_STATUS_WITHHELD'].map((status, i) =>
    grade(['a1', 'a2', 'a3'][i], { status, display_value: '99', feedback: text('Secret') }),
  );
  const snap = toSnapshot(withMe({ grades: hidden }), corvus, 'UTC');
  assert.deepEqual(snap.assignments.map((a) => a.grade), [undefined, undefined, undefined]);
});

test('grades and handed-in work go only to the signed-in student', () => {
  const rows = {
    grades: [
      { student: ref('other'), assignment: ref('a1'), status: 'GRADE_STATUS_PUBLISHED', display_value: '50%' },
      grade('a2', { status: 'GRADE_STATUS_PUBLISHED', display_value: '90%' }),
    ],
    submissions: [
      { author: ref('other'), assignment: ref('a1'), status: 'SUBMISSION_STATUS_SUBMITTED', content: text('Their essay') },
      { author: ref('me'), assignment: ref('a2'), status: 'SUBMISSION_STATUS_SUBMITTED', content: text('My essay') },
    ],
  };
  const snap = toSnapshot(withMe(rows), corvus, 'UTC');
  assert.equal(snap.assignments[0].grade, undefined);
  assert.equal(snap.assignments[0].submittedText, undefined);
  assert.equal(snap.assignments[1].grade.display, '90%');
  assert.equal(snap.assignments[1].submittedText, 'My essay');
  // Without a known student nothing personal is sent.
  const unknown = toSnapshot({ ...raw, ...rows }, corvus, 'UTC');
  assert.ok(unknown.assignments.every((a) => !a.grade && !a.submittedText));
});

test('submitted text is the latest handed-in attempt, never a draft, and is bounded', () => {
  const at2 = (iso) => iso;
  const mine = (status, body, submitted_at) => ({ author: ref('me'), assignment: ref('a1'), status, content: text(body), submitted_at });
  const snap = toSnapshot(
    withMe({
      submissions: [
        mine('SUBMISSION_STATUS_SUBMITTED', 'first', at2('2026-12-01T10:00:00Z')),
        mine('SUBMISSION_STATUS_SUBMITTED', 'x'.repeat(2000), at2('2026-12-02T10:00:00Z')),
        mine('SUBMISSION_STATUS_DRAFT', 'unfinished', at2('2026-12-03T10:00:00Z')),
        mine('SUBMISSION_STATUS_WITHDRAWN', 'pulled', at2('2026-12-04T10:00:00Z')),
      ],
    }),
    corvus,
    'UTC',
  );
  const sent = snap.assignments[0].submittedText;
  assert.equal(sent.length, 1500);
  assert.ok(sent.endsWith('…'));
});

test('topics come from the assignment, else the only topic its class has', () => {
  const topic = (id, section, title) => ({ metadata: meta(id), section: ref(section), title });
  const snap = toSnapshot(
    {
      ...raw,
      sections: [...raw.sections, { metadata: meta('s2'), title: 'Maths' }],
      assignments: [
        { ...raw.assignments[0], topic: ref('t2') },
        raw.assignments[1],
        { metadata: meta('b1'), section: ref('s2'), title: 'Sheet' },
      ],
      topics: [topic('t1', 's1', 'Waves'), topic('t2', 's1', 'Energy'), topic('t1', 's2', 'Algebra')],
    },
    corvus,
    'UTC',
  );
  assert.equal(snap.assignments[0].topic, 'Energy');
  // Physics has two topics and this one names none, so nothing is guessed.
  assert.equal(snap.assignments[1].topic, undefined);
  assert.equal(snap.assignments[2].topic, 'Algebra');
});

test('materials carry their class, topic, text and file names, and skip unpublished ones', () => {
  const material = (id, fields) => ({ metadata: meta(id), section: ref('s1'), ...fields });
  const snap = toSnapshot(
    {
      ...raw,
      topics: [{ metadata: meta('t1'), section: ref('s1'), title: 'Energy' }],
      materials: [
        material('m1', {
          title: 'Reading',
          topic: ref('t1'),
          content: { blocks: [{ text: { body: '<p>Chapter 3</p>', format: 'TEXT_FORMAT_HTML' } }, { link: { title: 'Reading' } }, { file: { filename: 'notes.pdf' } }] },
        }),
        material('m2', { title: 'Hidden', published: false }),
        material('m3', {}),
      ],
    },
    corvus,
    'UTC',
  );
  assert.deepEqual(snap.materials, [
    { id: 'corvus:m1', course: 'Physics', title: 'Reading', topic: 'Energy', text: 'Chapter 3\nFiles: notes.pdf' },
  ]);
  assert.deepEqual(toSnapshot(raw, corvus, 'UTC').materials, []);
});

test('material count is capped', () => {
  const many = Array.from({ length: 400 }, (_, i) => ({ metadata: meta('m' + i), section: ref('s1'), title: 'M' + i }));
  assert.equal(toSnapshot({ ...raw, materials: many }, corvus, 'UTC').materials.length, 300);
});

test('protobuf JSON timestamps order grades by release time', () => {
  const snap = toSnapshot(
    withMe({
      grades: [
        grade('a1', { status: 'GRADE_STATUS_PUBLISHED', display_value: 'old', published_at: '2026-12-01T00:00:00Z' }),
        grade('a1', { status: 'GRADE_STATUS_PUBLISHED', display_value: 'new', published_at: '2026-12-05T00:00:00Z' }),
      ],
    }),
    corvus,
    'UTC',
  );
  assert.equal(snap.assignments[0].grade.display, 'new');
});

test('a gradebook the student cannot open is an empty list when the caller allows it', async () => {
  const denied = () => Promise.reject(Object.assign(new Error('x'), { code: 7 }));
  assert.deepEqual(await optional(denied, [7]), []);
  await assert.rejects(optional(denied));
});

test('Blackbaud progress comes from the student assignment, and only for Blackbaud', () => {
  const data = {
    ...raw,
    studentAssignments: [
      { metadata: meta('sa1'), assignment: ref('a1'), progress: 'PROGRESS_STATUS_IN_PROGRESS' },
      { assignment: ref('a2'), progress: 'PROGRESS_STATUS_COMPLETED' },
      { metadata: meta('sa3'), assignment: ref('a3'), progress: 'PROGRESS_STATUS_NOT_STARTED' },
    ],
  };
  const [first, second, third] = toSnapshot(data, corvus, 'UTC').assignments;
  assert.deepEqual([first.progress, first.hasStudentAssignment], ['in-progress', true]);
  // A record with no ref can be read but not changed.
  assert.deepEqual([second.progress, second.hasStudentAssignment, second.status], ['completed', false, 'submitted']);
  assert.equal(third.progress, 'not-started');
  const other = toSnapshot(data, { id: 'merlin', name: 'Google Classroom' }, 'UTC').assignments;
  assert.ok(other.every((a) => !('progress' in a) && !('hasStudentAssignment' in a)));
  // No student assignment, no progress.
  const none = toSnapshot({ ...raw, studentAssignments: [] }, corvus, 'UTC').assignments;
  assert.ok(none.every((a) => !('progress' in a)));
});
