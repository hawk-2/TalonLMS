import { DEFAULT_DOMAINS, buildRules } from './lib/domains.js';
import { allowanceLeft } from './lib/allowance.js';
import { makeUnlock, enqueue, flushQueue, postUnlock } from './lib/unlocks.js';

const POLL = 'poll';
const RESUME = 'resume';
const STALE = 'stale';
const STALE_MS = 5 * 60 * 1000;
let queue = Promise.resolve();
function serial(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(error => console.error('Talon Focus:', error));
  return next;
}
async function setRules(enabled, domains) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map(rule => rule.id),
    addRules: enabled ? buildRules(domains, chrome.runtime.getURL('blocked.html')) : []
  });
}
async function reconcile(state, now = Date.now()) {
  const fresh = Number.isFinite(state.lastSuccess) && now - state.lastSuccess <= STALE_MS;
  const running = Boolean(state.session && !state.session.endedAt);
  const unlocked = Number.isFinite(state.unlockUntil) && state.unlockUntil > now;
  await setRules(fresh && running && !unlocked, state.domains ?? DEFAULT_DOMAINS);
  if (unlocked) await chrome.alarms.create(RESUME, { when: state.unlockUntil });
  else await chrome.alarms.clear(RESUME);
}
async function poll() {
  const state = await chrome.storage.local.get(['gateway', 'teamCode', 'studentId', 'domains', 'session', 'lastSuccess', 'unlockUntil']);
  const now = Date.now();
  // Remove stale rules before waiting for a potentially slow gateway request.
  await reconcile(state, now);
  if (!state.gateway || !state.teamCode || !state.studentId) {
    await chrome.storage.local.set({ connected: false, session: null, lastSuccess: null, unlockUntil: null });
    await setRules(false, []);
    return;
  }
  try {
    const response = await fetch(`${state.gateway}/v1/focus/current`, {
      headers: { Authorization: `Bearer ${state.teamCode}`, 'X-Talon-Student': state.studentId },
      signal: AbortSignal.timeout(10000), cache: 'no-store'
    });
    if (!response.ok) throw new Error(`Gateway returned ${response.status}`);
    const data = await response.json();
    if (!Object.hasOwn(data, 'session') || (data.session !== null && (typeof data.session !== 'object' || typeof data.session.title !== 'string'))) throw new Error('Invalid gateway response');
    const session = data.session && !data.session.endedAt ? data.session : null;
    const update = { connected: true, session, lastSuccess: Date.now() };
    if (!session || (state.session && state.session.id !== session.id)) update.unlockUntil = null;
    await chrome.storage.local.set(update);
    await chrome.alarms.create(STALE, { when: update.lastSuccess + STALE_MS + 1 });
    await reconcile({ ...state, ...update });
  } catch (error) {
    await chrome.storage.local.set({ connected: false });
    await reconcile(state, Date.now());
    return;
  }
  await flushUnlocks();
}
// Report queued laptop unlocks to the gateway. Runs after each successful poll,
// so a failed post is retried on the next alarm until it is 24 h old.
async function flushUnlocks() {
  const state = await chrome.storage.local.get(['gateway', 'teamCode', 'studentId', 'unlockQueue', 'session']);
  if (!state.unlockQueue?.length || !state.gateway || !state.teamCode || !state.studentId) return;
  const known = [state.session?.extensionUnlocks, state.session?.unlocks].flatMap(list => Array.isArray(list) ? list.map(x => x?.id) : []);
  const remaining = await flushQueue(state.unlockQueue, entry => postUnlock(fetch, state, entry), Date.now(), known);
  await chrome.storage.local.set({ unlockQueue: remaining });
}
async function unlock(minutes) {
  if (![5, 10, 15].includes(minutes)) throw new Error('Invalid unlock length.');
  const state = await chrome.storage.local.get(['session', 'lastSuccess', 'unlockUntil', 'unlocks', 'unlockQueue', 'domains']);
  const now = Date.now();
  if (!state.session || state.session.endedAt || !state.lastSuccess || now - state.lastSuccess > STALE_MS) throw new Error('No active focus session.');
  if (state.unlockUntil > now) throw new Error('A break is already active.');
  if (allowanceLeft(state.unlocks, now, state.session) < minutes) throw new Error('Not enough allowance left.');
  const entry = makeUnlock(state.session.id, minutes, now);
  const unlocks = [...(state.unlocks ?? []), entry];
  const unlockQueue = enqueue(state.unlockQueue, entry);
  const unlockUntil = now + minutes * 60000;
  await chrome.storage.local.set({ unlocks, unlockQueue, unlockUntil });
  await reconcile({ ...state, unlockUntil }, now);
  void serial(flushUnlocks);
}
async function initialize() {
  await chrome.alarms.create(POLL, { periodInMinutes: 0.5 });
  await poll();
}
chrome.runtime.onInstalled.addListener(() => { void serial(initialize); });
chrome.runtime.onStartup.addListener(() => { void serial(initialize); });
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === STALE) void serial(async () => {
    const state = await chrome.storage.local.get(['session', 'lastSuccess', 'unlockUntil', 'domains']);
    await reconcile(state);
  });
  else if (alarm.name === POLL || alarm.name === RESUME) void serial(poll);
});
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!['refresh', 'unlock', 'settingsChanged'].includes(message?.type)) return;
  serial(async () => {
    if (message.type === 'settingsChanged') {
      await chrome.storage.local.set({ connected: false, session: null, lastSuccess: null, unlockUntil: null, unlockQueue: [] });
      await setRules(false, []);
    }
    if (message.type === 'unlock') await unlock(message.minutes);
    else await poll();
    return { ok: true };
  }).then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
  return true;
});
