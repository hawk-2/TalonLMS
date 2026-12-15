import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allowedRequest, localDue, optional, toSnapshot } from './map.mjs';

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
