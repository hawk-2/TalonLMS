// Queue of laptop unlocks waiting to be reported to the gateway.
export const GIVE_UP_MS = 24 * 60 * 60 * 1000;

export function newUnlockId() {
  return globalThis.crypto.randomUUID();
}
export function makeUnlock(sessionId, minutes, startedAt = Date.now(), id = newUnlockId()) {
  return { id, sessionId, minutes, startedAt };
}
// Body for POST /v1/focus/current/unlocks: whole minutes, 1 to 60.
export function unlockBody(entry) {
  const minutes = Math.min(60, Math.max(1, Math.round(entry.minutes)));
  return { sessionId: entry.sessionId, id: entry.id, minutes, startedAt: Math.round(entry.startedAt) };
}
export function enqueue(queue = [], entry) {
  return queue.some(x => x.id === entry.id) ? queue : [...queue, entry];
}
// Drop entries older than 24 h, repeated ids, and ids the gateway already lists.
export function pruneQueue(queue = [], now = Date.now(), knownIds = []) {
  const known = new Set(knownIds);
  const seen = new Set();
  return queue.filter(x => {
    if (!x || typeof x.id !== 'string' || seen.has(x.id) || known.has(x.id)) return false;
    seen.add(x.id);
    return Number.isFinite(x.startedAt) && now - x.startedAt <= GIVE_UP_MS;
  });
}
// 'done': stored. 'drop': will never succeed (no running session, a different
// session, or a body the gateway rejects). 'retry': try again on the next alarm.
export function classify(status) {
  if (status >= 200 && status < 300) return 'done';
  if (status === 404 || status === 409 || status === 400 || status === 422) return 'drop';
  return 'retry';
}
// send(entry) resolves to an HTTP status or throws on a network failure, which
// stops the pass and keeps everything not yet sent.
export async function flushQueue(queue, send, now = Date.now(), knownIds = []) {
  const pending = pruneQueue(queue, now, knownIds);
  const remaining = [];
  for (let i = 0; i < pending.length; i++) {
    let status;
    try { status = await send(pending[i]); }
    catch { remaining.push(...pending.slice(i)); break; }
    if (classify(status) === 'retry') remaining.push(pending[i]);
  }
  return remaining;
}
export function postUnlock(fetchFn, { gateway, teamCode, studentId }, entry) {
  return fetchFn(`${gateway}/v1/focus/current/unlocks`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${teamCode}`, 'X-Talon-Student': studentId, 'Content-Type': 'application/json' },
    body: JSON.stringify(unlockBody(entry)),
    signal: AbortSignal.timeout(10000), cache: 'no-store'
  }).then(response => response.status);
}
