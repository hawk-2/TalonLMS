import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addAttachment,
  checkStatus,
  fileDetail,
  initialSubmission,
  linkProblem,
  removeAttachment,
  submit,
} from './submission.ts';

const draft = initialSubmission;

test('a confirmed submit gets a receipt', () => {
  const done = submit(draft, { online: true });
  assert.equal(done.state, 'submitted');
  assert.equal(done.receipt, 'TAL-DEMO-001');
  assert.equal(done.attachments.length, 1);
});

test('a lost response is unconfirmed, keeps the draft and cannot be resent', () => {
  const lost = submit(draft, { online: false });
  assert.equal(lost.state, 'unconfirmed');
  assert.equal(lost.receipt, undefined);
  assert.deepEqual(lost.attachments, draft.attachments);
  assert.equal(submit(lost, { online: true }), lost);
});

test('checking status returns an unreceived submission to draft', () => {
  const back = checkStatus(submit(draft, { online: false }), { online: true });
  assert.equal(back.state, 'draft');
  assert.equal(back.notice, 'Talon has no submission on record. You can submit again.');
  const stillLost = checkStatus(submit(draft, { online: false }), { online: false });
  assert.equal(stillLost.state, 'unconfirmed');
});

test('an empty draft cannot be submitted', () => {
  const empty = removeAttachment(draft, draft.attachments[0].id);
  assert.equal(submit(empty, { online: true }), empty);
});

test('submitted work is frozen', () => {
  const done = submit(draft, { online: true });
  assert.equal(addAttachment(done, { kind: 'text', name: 'Note', detail: 'x' }), done);
  assert.equal(removeAttachment(done, done.attachments[0].id), done);
});

test('attachments get distinct ids', () => {
  const two = addAttachment(draft, { kind: 'link', name: 'a', detail: 'Link' });
  const three = addAttachment(two, { kind: 'link', name: 'b', detail: 'Link' });
  assert.equal(new Set(three.attachments.map((a) => a.id)).size, 3);
});

test('links must be full web addresses', () => {
  assert.equal(linkProblem('https://example.com/doc'), null);
  for (const bad of ['', 'example.com', 'javascript:alert(1)', 'https://', 'http://a b.com']) {
    assert.notEqual(linkProblem(bad), null, bad);
  }
});

test('file details read like the design', () => {
  assert.equal(fileDetail('energy-transfer.pdf', 862_208), 'PDF • 842 KB');
  assert.equal(fileDetail('photo.jpg', 3_250_000), 'JPG • 3.1 MB');
  assert.equal(fileDetail('notes', undefined), 'File');
});
