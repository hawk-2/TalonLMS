import { matchesSite, STARTING_SITES, updateVisit } from "./visits.js";

const KEY = "tracking";
const ALARM = "visit-clock";
const KEEP_MS = 6 * 60 * 60_000;
const PREFIX = "talon-visit-";
const HOME = "https://talon-lms.vercel.app";
const TALON_ORIGINS = new Set([HOME, "http://127.0.0.1:4190"]);
const token = (value) => typeof value === "string" && value.length > 0 && value.length <= 200;

let queue = Promise.resolve();
function enqueue(handle = () => {}, unfocused = false) {
  queue = queue
    .then(async () => {
      const saved = await chrome.storage.local.get([KEY, "sites"]);
      const state = saved[KEY] ?? { block: null, talon: null, timing: null, notified: [] };
      const now = Date.now();
      await handle(state);
      const window = unfocused ? null : await chrome.windows.getLastFocused().catch(() => null);
      const [tab] = window?.focused
        ? await chrome.tabs.query({ active: true, windowId: window.id })
        : [];
      if (state.block?.end <= now) state.block = null;
      const listed = !talonUrl(tab?.url) && matchesSite(tab?.url, saved.sites ?? STARTING_SITES);
      state.timing = updateVisit(state.timing, {
        now,
        block: state.block,
        listed,
      });
      // Nobody will answer about a visit from an earlier evening.
      state.timing.visits = state.timing.visits.filter((visit) => now - visit.start < KEEP_MS);
      state.notified = state.notified.filter((id) =>
        state.timing.visits.some((visit) => visit.id === id),
      );
      await chrome.storage.local.set({ [KEY]: state });
      if (tab && !listed) await deliver(state, tab);
    })
    .catch((error) => console.error("Talon could not update the visit.", error));
}

async function send(tabId, message) {
  return chrome.tabs
    .sendMessage(tabId, { source: "talon-extension", ...message }, { frameId: 0 })
    .catch(() => false);
}

async function deliver(state, tab) {
  for (const visit of state.timing.visits) {
    if (await send(tab.id, { type: "visit", visit })) {
      await chrome.notifications.clear(PREFIX + visit.id);
    } else if (tab.status === "complete" && !state.notified.includes(visit.id)) {
      await chrome.notifications.create(PREFIX + visit.id, {
        type: "basic",
        iconUrl: "icons/icon-192.png",
        title: "Talon",
        message: `You were on a break for ${visit.minutes} minutes.`,
      });
      state.notified.push(visit.id);
      await chrome.storage.local.set({ [KEY]: state });
    }
  }
}

function talonUrl(value) {
  try {
    const url = new URL(value);
    return TALON_ORIGINS.has(url.origin) ? url : null;
  } catch {
    return null;
  }
}

function talonOrigin(sender) {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || sender.tab?.id == null)
    return null;
  const url = talonUrl(sender.url);
  if (!url || url.pathname === "/signin" || url.pathname.startsWith("/signin/")) return null;
  return url.origin;
}

chrome.runtime.onMessage.addListener((message, sender) => {
  const origin = talonOrigin(sender);
  if (!origin || message?.source !== "talon-page") return;
  const tabId = sender.tab.id;
  if (message.type === "block") {
    const block = message.block;
    if (
      block !== null &&
      (!token(block?.id) ||
        typeof block.title !== "string" ||
        !Number.isSafeInteger(block.end) ||
        Math.abs(block.end) > 8.64e15)
    )
      return;
    enqueue((state) => {
      if (block || !state.block || state.talon?.tabId === tabId) {
        state.talon = { tabId, origin };
        state.block = block && { id: block.id, title: block.title, end: block.end };
      }
    });
  } else if (message.type === "visit-seen" && token(message.id)) {
    enqueue(async (state) => {
      if (!state.timing) return;
      state.timing.visits = state.timing.visits.filter((visit) => visit.id !== message.id);
      state.notified = state.notified.filter((id) => id !== message.id);
      await chrome.notifications.clear(PREFIX + message.id);
    });
  }
});

chrome.tabs.onActivated.addListener(() => enqueue());
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (tab.active && (change.status || change.url)) enqueue();
});
chrome.windows.onFocusChanged.addListener((id) =>
  enqueue(undefined, id === chrome.windows.WINDOW_ID_NONE),
);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.sites) enqueue();
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) enqueue();
});
chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith(PREFIX)) return;
  enqueue(async (state) => {
    if (!state.timing?.visits.some((visit) => PREFIX + visit.id === id)) return;
    const talon = state.talon;
    const hello = { type: "hello", version: chrome.runtime.getManifest().version };
    const tabs = await chrome.tabs.query({});
    const preferred = tabs.find((tab) => tab.id === talon?.tabId);
    const candidates = preferred ? [preferred, ...tabs.filter((tab) => tab !== preferred)] : tabs;
    for (const tab of candidates) {
      if (!(await send(tab.id, hello))) continue;
      const opened = await chrome.tabs.update(tab.id, { active: true }).catch(() => null);
      if (!opened) continue;
      await chrome.windows.update(opened.windowId, { focused: true });
      await chrome.notifications.clear(id);
      return;
    }
    await chrome.tabs.create({ url: talon?.origin ?? HOME });
    await chrome.notifications.clear(id);
  });
});

async function ensureAlarm() {
  if (!(await chrome.alarms.get(ALARM)))
    await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
}
chrome.runtime.onStartup.addListener(() => enqueue(ensureAlarm));
chrome.runtime.onInstalled.addListener(() => enqueue(ensureAlarm));
enqueue(ensureAlarm);
