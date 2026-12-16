export const DAILY_ALLOWANCE = 30;
export function localDate(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// Unlocks the gateway already knows about for the running session: the ones
// posted from the extension and any the phone exposes. Entries without a start
// time count as happening now.
export function sessionUnlocks(session, now = Date.now()) {
  const out = [];
  for (const list of [session?.extensionUnlocks, session?.unlocks]) {
    if (!Array.isArray(list)) continue;
    for (const x of list) {
      if (!x || !Number.isFinite(x.minutes) || x.minutes <= 0) continue;
      out.push({ id: typeof x.id === 'string' ? x.id : undefined, minutes: x.minutes, startedAt: Number.isFinite(x.startedAt) ? x.startedAt : now });
    }
  }
  return out;
}
// Local unlocks plus the session's, counting each id once.
export function mergeUnlocks(local = [], session = null, now = Date.now()) {
  const seen = new Set();
  const merged = [];
  for (const x of [...(local ?? []), ...sessionUnlocks(session, now)]) {
    if (x.id !== undefined) {
      if (seen.has(x.id)) continue;
      seen.add(x.id);
    }
    merged.push(x);
  }
  return merged;
}
export function allowanceLeft(unlocks = [], now = Date.now(), session = null) {
  const today = localDate(now);
  const used = mergeUnlocks(unlocks, session, now).filter(x => Number.isFinite(x.startedAt) && x.startedAt <= now && localDate(x.startedAt) === today && Number.isFinite(x.minutes) && x.minutes > 0).reduce((sum, x) => sum + x.minutes, 0);
  return Math.max(0, DAILY_ALLOWANCE - used);
}
