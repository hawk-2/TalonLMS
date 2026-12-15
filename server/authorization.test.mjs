import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import protobuf from 'protobufjs';

import { authorizationHeader, corvusAuthorization } from './authorization.mjs';

// Decode with the real LMSpec definition, so the hand-written encoder can't drift from it.
const root = new protobuf.Root();
root.resolvePath = (_origin, target) => fileURLToPath(new URL(`./proto/${target}`, import.meta.url));
root.loadSync('lmspec/common/v1/authorization.proto');
const Package = root.lookupType('lmspec.common.v1.AuthorizationPackage');

const decode = (header) => {
  assert.match(header, /^LMSpec [A-Za-z0-9_-]+$/, 'unpadded base64url after the prefix');
  return Package.toObject(Package.decode(Buffer.from(header.slice('LMSpec '.length), 'base64url')), {
    defaults: false,
  });
};

test('a Blackbaud session package decodes to the school and the session', () => {
  const header = authorizationHeader({ instanceId: 'hunterschools', blackbaudSession: 'abc123' });
  assert.deepEqual(decode(header), { instanceId: 'hunterschools', blackbaudSession: 'abc123' });
});

test('a fixture subject package decodes to the subject', () => {
  const header = authorizationHeader({ instanceId: 'corvus-fixture', fixtureSubject: 'Ada' });
  assert.deepEqual(decode(header), { instanceId: 'corvus-fixture', fixtureSubject: 'Ada' });
});

test('long and non-ASCII values survive, including lengths that need two length bytes', () => {
  const session = 'é'.repeat(300);
  const header = authorizationHeader({ instanceId: 'écolé', blackbaudSession: session });
  assert.deepEqual(decode(header), { instanceId: 'écolé', blackbaudSession: session });
});

test('a package with no credential, or no school, is refused', () => {
  assert.throws(() => authorizationHeader({ instanceId: 'x' }), /instance ID and one credential/);
  assert.throws(() => authorizationHeader({ blackbaudSession: 'abc' }), /instance ID and one credential/);
});

test('the header stays under the 6144 byte limit and the refusal never quotes the session', () => {
  const secret = 'S3CRET'.repeat(1200);
  assert.throws(
    () => authorizationHeader({ instanceId: 'x', blackbaudSession: secret }),
    (error) => /larger than LMSpec allows/.test(error.message) && !error.message.includes('S3CRET'),
  );
  const ok = authorizationHeader({ instanceId: 'x', blackbaudSession: 'a'.repeat(4000) });
  assert.ok(Buffer.byteLength(ok) <= 6144);
});

const reader = (files) => (path) => {
  if (!(path in files)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  return files[path];
};

test('the saved login supplies both the session and the school', () => {
  const read = reader({ '/h/.corvus/session.json': JSON.stringify({ tt: 'cookie', instance: 'stlukes' }) });
  assert.deepEqual(decode(corvusAuthorization({ env: {}, read, home: '/h' })), {
    instanceId: 'stlukes',
    blackbaudSession: 'cookie',
  });
});

test('CORVUS_INSTANCE_ID overrides the saved school, and CORVUS_SESSION_FILE moves the file', () => {
  const read = reader({ '/x/s.json': JSON.stringify({ tt: 'cookie', instance: 'stlukes' }) });
  const env = { CORVUS_SESSION_FILE: '/x/s.json', CORVUS_INSTANCE_ID: 'other' };
  assert.equal(decode(corvusAuthorization({ env, read, home: '/h' })).instanceId, 'other');
});

test('an older saved login without a school means Hunter, as in Corvus', () => {
  const read = reader({ '/h/.corvus/session.json': JSON.stringify({ tt: 'cookie' }) });
  assert.equal(decode(corvusAuthorization({ env: {}, read, home: '/h' })).instanceId, 'hunterschools');
});

test('CORVUS_HUNTER_SESSION wins over the file and skips reading it', () => {
  const read = () => assert.fail('the file must not be read');
  const header = corvusAuthorization({ env: { CORVUS_HUNTER_SESSION: 'fromenv' }, read, home: '/h' });
  assert.deepEqual(decode(header), { instanceId: 'hunterschools', blackbaudSession: 'fromenv' });
});

test('with no login, a missing file, bad JSON or an empty cookie all mean no header', () => {
  assert.equal(corvusAuthorization({ env: {}, read: reader({}), home: '/h' }), undefined);
  assert.equal(corvusAuthorization({ env: {}, read: reader({ '/h/.corvus/session.json': '{nope' }), home: '/h' }), undefined);
  assert.equal(corvusAuthorization({ env: {}, read: reader({ '/h/.corvus/session.json': '{"tt":""}' }), home: '/h' }), undefined);
});
