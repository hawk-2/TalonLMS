// Builds the per-call credential that Corvus now requires: an LMSpec authorization
// package naming the school and carrying the student's Blackbaud session.
// https://github.com/hawk-2/LMSpec/blob/main/docs/authorization.md
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// LMSpec limits the whole header value, prefix included.
const MAX_HEADER_BYTES = 6144;
const HUNTER = 'hunterschools';

/** Our own failures carry a message that is safe to log, because it never quotes a credential. */
export class AuthorizationError extends Error {}

function varint(value) {
  const bytes = [];
  let rest = value;
  while (rest > 0x7f) {
    bytes.push((rest & 0x7f) | 0x80);
    rest >>>= 7;
  }
  bytes.push(rest);
  return Buffer.from(bytes);
}

/** A protobuf string field: tag, length, then the UTF-8 bytes. */
function stringField(number, value) {
  const body = Buffer.from(value, 'utf8');
  return Buffer.concat([varint((number << 3) | 2), varint(body.length), body]);
}

/**
 * `LMSpec <unpadded base64url of lmspec.common.v1.AuthorizationPackage>`.
 * Field 1 is the instance ID, 2 a Blackbaud session, 4 a fixture subject.
 */
export function authorizationHeader({ instanceId, blackbaudSession, fixtureSubject }) {
  const credential = blackbaudSession
    ? stringField(2, blackbaudSession)
    : fixtureSubject
      ? stringField(4, fixtureSubject)
      : undefined;
  if (!instanceId || !credential) {
    throw new AuthorizationError('An authorization package needs an instance ID and one credential.');
  }
  const header = `LMSpec ${Buffer.concat([stringField(1, instanceId), credential]).toString('base64url')}`;
  if (Buffer.byteLength(header) > MAX_HEADER_BYTES) {
    throw new AuthorizationError('The authorization package is larger than LMSpec allows.');
  }
  return header;
}

/**
 * The header for the signed-in Blackbaud student, or undefined when nobody is signed in
 * (the fixture profile needs none). It is read on every refresh, so a new `corvus-login`
 * takes effect without restarting the gateway.
 *
 * Session: CORVUS_HUNTER_SESSION, else the `tt` cookie in the file `corvus-login` writes
 * (CORVUS_SESSION_FILE, default ~/.corvus/session.json). School: CORVUS_INSTANCE_ID, else the
 * school saved with the session, else Hunter, matching Corvus's own defaults.
 */
export function corvusAuthorization({ env = process.env, read = readFileSync, home = homedir() } = {}) {
  let session = env.CORVUS_HUNTER_SESSION || undefined;
  let savedInstance;
  if (!session) {
    const path = env.CORVUS_SESSION_FILE || join(home, '.corvus', 'session.json');
    let saved;
    try {
      saved = JSON.parse(read(path, 'utf8'));
    } catch {
      return undefined;
    }
    session = typeof saved?.tt === 'string' && saved.tt ? saved.tt : undefined;
    savedInstance = typeof saved?.instance === 'string' ? saved.instance : undefined;
  }
  if (!session) return undefined;
  const instanceId = env.CORVUS_INSTANCE_ID || savedInstance || HUNTER;
  return authorizationHeader({ instanceId, blackbaudSession: session });
}
