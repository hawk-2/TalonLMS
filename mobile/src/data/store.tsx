import { PREVIEW, PREVIEW_STATE, previewSaved } from './preview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';

// Preview mode moves the clock on the web, so it loads before anything reads the time.
import { HiddenSignInBrowser, canEmbedSignIn } from '@/components/sign-in-browser';

import {
  AccountError,
  finishSignIn,
  isLocalGateway,
  loadSnapshot,
  saveStudentLocalData,
  startSignIn,
  type Account,
} from './account';
import type { Estimates } from './intelligence';
import { keepCached, proposeBlocks, withProgress, type AssignmentCapabilities, type LoadStatus, type Snapshot, type SourceStatus } from './snapshot';
import { withoutBlock } from './planner';
import { clearOldChats } from './old-chats';
import {
  latestSync,
  mayTrySilentSignIn,
  nextRefreshDelay,
  signInNeeded as needsPerson,
  SILENT_SIGN_IN_MS,
  singleFlight,
  worthRetrying,
} from './refresh';
import { loadAccount, saveAccount } from './secure';
import type { Announcement, Assignment, AssignmentProgress, Material, Proposal, StudyBlock } from './types';

const CONFIGURED_GATEWAY = process.env.EXPO_PUBLIC_TALON_GATEWAY ?? 'http://127.0.0.1:8787';
/**
 * "same-origin" is for the hosted web build: the site forwards the service's paths to it, so the
 * browser calls its own address and needs no cross-origin permission from the service.
 */
export const GATEWAY =
  CONFIGURED_GATEWAY === 'same-origin' && typeof window !== 'undefined' && window.location
    ? window.location.origin
    : CONFIGURED_GATEWAY;
/**
 * The team code ships inside the app and arrives with each update, so nobody types it. It
 * wins over a saved code, so changing it means setting the new value on the service and
 * publishing an update. Anyone with the app can read it: it gates the team's service only.
 */
export const BUILT_IN_TEAM_CODE = process.env.EXPO_PUBLIC_TALON_TEAM_CODE ?? '';
const STORAGE_KEY = 'talon/v1';
// Longer than the gateway's own limit, so its per-source result arrives first.
const GATEWAY_TIMEOUT_MS = 120_000;
const MAX_USERNAMES = 5;

/** Kept so screens written when demo mode existed keep compiling. It is always live. */
export type Mode = 'live';

/** What is written to the device. */
type Saved = {
  liveBlocks: StudyBlock[];
  estimates: Estimates;
  /** The last good read, so a failed refresh still has something to show. */
  cache: Snapshot | null;
  /** Ids of announcements and returned work already looked at. */
  seen: string[];
  /** Blackbaud usernames used on this phone, most recent first, so one can be picked again. */
  usernames: string[];
};

const fresh: Saved = { liveBlocks: [], estimates: {}, cache: null, seen: [], usernames: [] };

/** Reads what an earlier version saved, dropping the demo-era fields. */
function restore(text: string | null): Saved {
  if (!text) return fresh;
  const old = JSON.parse(text) as Record<string, unknown>;
  const legacy = 'mode' in old;
  return {
    liveBlocks: Array.isArray(old.liveBlocks) ? (old.liveBlocks as StudyBlock[]) : [],
    // The demo's sample estimates mean nothing for real classes.
    estimates: legacy || !old.estimates || typeof old.estimates !== 'object' || Array.isArray(old.estimates) ? {} : (old.estimates as Estimates),
    cache: (old.cache as Snapshot | null | undefined) ?? null,
    seen: Array.isArray(old.seen) ? (old.seen as string[]) : [],
    usernames: Array.isArray(old.usernames)
      ? (old.usernames as unknown[]).filter((u): u is string => typeof u === 'string').slice(0, MAX_USERNAMES)
      : [],
  };
}

type Store = {
  /** Signed in to Blackbaud on this phone. Without it, the app shows the startup menu. */
  onboarded: boolean;
  mode: Mode;
  today: string;
  status: LoadStatus;
  sources: SourceStatus[];
  /** Why the last read failed before any source answered. Empty when it worked. */
  refreshError: string;
  /**
   * The saved Blackbaud sign-in no longer works and Talon could not renew it by itself. True
   * only after the background sign-in failed (or can't run), so a screen can offer "Sign in
   * again". The student stays in the app with the records already saved.
   */
  signInNeeded: boolean;
  /** When any source last read successfully, as an ISO time. */
  lastSyncedAt?: string;
  capabilities: AssignmentCapabilities;
  assignments: Assignment[];
  announcements: Announcement[];
  /** What teachers shared with each class. Empty until the gateway sends any. */
  materials: Material[];
  /** Every class the student has. Class colors come from this list, so a class looks the same on every page. */
  courses: string[];
  refresh: () => Promise<void>;
  /** Records a progress change Blackbaud has accepted, and the status that follows from it. */
  setProgress: (id: string, progress: AssignmentProgress) => void;
  /** The team code and Blackbaud sign-in, kept in the phone's keychain. */
  account: Account;
  setAccount: (account: Account) => void;
  /** True when the app talks to the team's service rather than this computer. */
  hosted: boolean;
  /** True when the team code came with the app, so nobody needs to type it. */
  teamCodeBuiltIn: boolean;
  /** Usernames used on this phone, most recent first. They survive signing out. */
  usernames: string[];
  lastUsername: string;
  rememberUsername: (username: string) => void;
  forgetUsername: (username: string) => void;
  /** Signs out: drops the Blackbaud sign-in and the cached records, keeps the usernames. */
  disconnect: () => void;
  /** Clears everything Talon saved on this phone, for a phone that is stuck. */
  resetAll: () => Promise<void>;
  seen: string[];
  markSeen: (ids: string[]) => void;
  blocks: StudyBlock[];
  addBlock: (block: Omit<StudyBlock, 'id'>) => string;
  /** Changes a block. A block that isn't there leaves everything as it is. */
  updateBlock: (id: string, change: Partial<Omit<StudyBlock, 'id'>>) => void;
  removeBlock: (id: string) => void;
  estimates: Estimates;
  setEstimate: (assignmentId: string, minutes: number) => void;
  proposals: Proposal[];
};

const StoreContext = createContext<Store | null>(null);

const localToday = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(() => (PREVIEW ? previewSaved(Date.now()) : null));
  const [refreshError, setRefreshError] = useState(
    PREVIEW_STATE === 'error' || PREVIEW_STATE === 'offline' ? 'Talon can’t reach the school server.' : '',
  );
  const failed = refreshError !== '';
  // Preview mode is signed in to nothing: it starts with its records and never asks the service.
  const [account, setAccountState] = useState<Account>({ teamCode: BUILT_IN_TEAM_CODE });
  const accountRef = useRef(account);
  // True when the keychain couldn't be read. Nothing may be written over what wasn't read.
  const keychainUnread = useRef(false);
  // The same flag for rendering: the records stay on screen while the keychain can't be read.
  const [keychainLocked, setKeychainLocked] = useState(false);
  const commitAccount = useCallback((next: Account, force = false): Promise<void> => {
    accountRef.current = next;
    setAccountState(next);
    if (keychainUnread.current && !next.blackbaud && !force) return Promise.resolve();
    if (next.blackbaud) { keychainUnread.current = false; setKeychainLocked(false); }
    return saveAccount(next).catch(() => {});
  }, []);

  // A sign-in that changed (signed in, out, or reset) outdates every read still running.
  const generation = useRef(0);
  const inflight = useRef<AbortController | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [failures, setFailures] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [appState, setAppState] = useState<string>(AppState.currentState ?? 'active');
  const lastLoadAt = useRef(0);
  const [loadCount, setLoadCount] = useState(0);
  const [visible, setVisible] = useState(() => Platform.OS !== 'web' || typeof document === 'undefined' || document.visibilityState === 'visible');

  const [silentUrl, setSilentUrl] = useState<string | null>(null);
  const [silentTried, setSilentTried] = useState(false);
  const [silentRunning, setSilentRunning] = useState(false);
  const silentRun = useRef(0);
  const silentAttempt = useRef<string | null>(null);
  const silentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => void clearOldChats(), []);

  const applyStoredAccount = useCallback((stored: Account) => {
    const next = { ...stored, teamCode: BUILT_IN_TEAM_CODE || stored.teamCode };
    accountRef.current = next;
    setAccountState(next);
    // A code saved by an older version, or mistyped, is replaced by the one shipped here.
    if (next.teamCode !== stored.teamCode) saveAccount(next).catch(() => {});
  }, []);

  useEffect(() => {
    if (PREVIEW) return;
    Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      loadAccount().then(
        (stored) => ({ stored }),
        () => ({ stored: null }),
      ),
    ])
      .then(([text, { stored }]) => {
        if (stored) applyStoredAccount(stored);
        // Unreadable keychain: look signed out, but keep the saved sign-in as it is and try again.
        else { keychainUnread.current = true; setKeychainLocked(true); }
        const restored = restore(text);
        setSaved(stored && !stored.blackbaud ? { ...fresh, usernames: restored.usernames } : restored);
      })
      // Unreadable storage must not keep the app from opening.
      .catch(() => setSaved(fresh));
  }, [applyStoredAccount]);

  useEffect(() => {
    // Preview changes live for this run only.
    if (PREVIEW) return;
    if (saved) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  }, [saved]);

  const update = useCallback(
    (change: (current: Saved) => Partial<Saved>) =>
      setSaved((current) => {
        if (!current) return current;
        const next = change(current);
        return Object.keys(next).length ? { ...current, ...next } : current;
      }),
    [],
  );

  const markSeen = useCallback(
    (ids: string[]) =>
      update((current) => {
        const added = ids.filter((id) => !current.seen.includes(id));
        return added.length ? { seen: [...current.seen, ...added] } : {};
      }),
    [update],
  );

  const rememberUsername = useCallback(
    (username: string) =>
      update((current) => {
        const name = username.trim();
        if (!name) return {};
        const others = current.usernames.filter((u) => u.toLowerCase() !== name.toLowerCase());
        return { usernames: [name, ...others].slice(0, MAX_USERNAMES) };
      }),
    [update],
  );

  const forgetUsername = useCallback(
    (username: string) =>
      update((current) => ({
        usernames: current.usernames.filter((u) => u.toLowerCase() !== username.toLowerCase()),
      })),
    [update],
  );

  const performLoad = useCallback(async () => {
    const mine = generation.current;
    const controller = new AbortController();
    inflight.current = controller;
    const timer = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);
    let expired = false;
    try {
      const next = await loadSnapshot(
        fetch,
        GATEWAY,
        accountRef.current,
        // Saved before it is used again: the renewal it holds can't be asked for twice. A read
        // that was outdated by a sign-out must not bring the old sign-in back.
        (renewed) => (generation.current === mine ? commitAccount(renewed) : undefined),
        controller.signal,
        { onExpired: () => (expired = true) },
      );
      if (generation.current !== mine) return;
      setRefreshError('');
      setNeedsAuth(expired);
      setFailures((count) => (!expired && worthRetrying(next.sources, false) ? count + 1 : 0));
      update((current) => ({
        cache: keepCached(current.cache, next),
        // On the first read, older returned work isn't news.
        seen: current.cache
          ? current.seen
          : [
              ...current.seen,
              ...next.assignments.filter((a) => a.status === 'returned').map((a) => a.id),
            ],
      }));
    } catch (caught) {
      if (generation.current !== mine) return;
      // Anything that isn't the service's own answer means the request never got one.
      setRefreshError(caught instanceof AccountError ? caught.message : 'Talon could not reach its service.');
      // A refused team code won't be fixed by asking again.
      if (!(caught instanceof AccountError && caught.kind === 'bad-code')) setFailures((count) => count + 1);
    } finally {
      clearTimeout(timer);
      if (inflight.current === controller) inflight.current = null;
      if (generation.current === mine) {
        lastLoadAt.current = Date.now();
        setLoadCount((count) => count + 1);
      }
    }
  }, [update, commitAccount]);

  // Reads never overlap: a second call joins the one running.
  const [flight] = useState(() => singleFlight<void>());
  const load = useCallback(() => flight.run(performLoad), [flight, performLoad]);
  const loadAfter = useCallback(() => flight.runAfter(performLoad), [flight, performLoad]);

  /** Drops what belongs to the old sign-in: reads, retries, and the background sign-in. */
  const resetSession = useCallback(() => {
    generation.current += 1;
    inflight.current?.abort();
    inflight.current = null;
    flight.forget();
    silentRun.current += 1;
    clearTimeout(silentTimer.current);
    silentAttempt.current = null;
    setSilentUrl(null);
    setSilentRunning(false);
    setSilentTried(false);
    setNeedsAuth(false);
    setFailures(0);
    lastLoadAt.current = 0;
  }, [flight]);

  const setAccount = useCallback(
    (next: Account) => {
      // Preview never signs in or out.
      if (PREVIEW) return;
      const sameSignIn = accountRef.current.blackbaud?.renewal === next.blackbaud?.renewal;
      void commitAccount(next);
      if (sameSignIn) return;
      resetSession();
      // A new sign-in reads at once, wherever it came from.
      setEpoch((count) => count + 1);
    },
    [commitAccount, resetSession],
  );

  // Reads on sign-in and launch, every 5 min while Talon is open, and on returning after a minute
  // away. A failed read is retried sooner. A sign-in that needs the student isn't retried.
  const signedIn = PREVIEW || Boolean(account.blackbaud);
  const wasActive = useRef(false);
  useEffect(() => {
    const active = appState === 'active' && visible;
    const returning = active && !wasActive.current;
    wasActive.current = active;
    const delay = nextRefreshDelay({ active, signedIn, preview: PREVIEW, needsAuth, failures, lastRead: lastLoadAt.current, now: Date.now(), returning });
    if (delay === null) return;
    const timer = setTimeout(() => void load(), lastLoadAt.current ? delay : 0);
    return () => clearTimeout(timer);
  }, [signedIn, epoch, failures, needsAuth, appState, visible, load, loadCount]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const changed = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppState(state);
      if (state !== 'active') {
        // A read in progress is left to finish: Blackbaud renews the sign-in on every read, and
        // dropping the answer would lose the new one.
        // The hidden sign-in only runs in the foreground. A run that gets cut off starts over
        // the next time the app is open.
        if (silentAttempt.current) {
          silentRun.current += 1;
          clearTimeout(silentTimer.current);
          silentAttempt.current = null;
          setSilentUrl(null);
          setSilentRunning(false);
          setSilentTried(false);
        }
        return;
      }
      if (keychainUnread.current) {
        loadAccount().then(
          (stored) => {
            if (!keychainUnread.current) return;
            { keychainUnread.current = false; setKeychainLocked(false); }
            applyStoredAccount(stored);
          },
          () => {},
        );
      }
    });
    return () => subscription.remove();
  }, [applyStoredAccount]);

  const lastUsername = saved?.usernames[0] ?? '';

  const endSilent = useCallback((run: number) => {
    if (silentRun.current !== run) return;
    clearTimeout(silentTimer.current);
    silentAttempt.current = null;
    setSilentUrl(null);
    setSilentRunning(false);
  }, []);

  /** Runs the normal sign-in start, browser and finish with nobody watching. */
  const startSilent = useCallback(
    async (username: string) => {
      silentRun.current += 1;
      const run = silentRun.current;
      const mine = generation.current;
      setSilentTried(true);
      setSilentRunning(true);
      try {
        const result = await startSignIn(fetch, GATEWAY, accountRef.current.teamCode, username);
        if (silentRun.current !== run || generation.current !== mine) return;
        silentAttempt.current = result.attempt;
        // Without a callback in this long, Blackbaud wants a password or a choice.
        silentTimer.current = setTimeout(() => endSilent(run), SILENT_SIGN_IN_MS);
        setSilentUrl(result.url);
      } catch {
        endSilent(run);
      }
    },
    [endSilent],
  );

  const finishSilent = useCallback(
    async (address: string, username: string) => {
      const run = silentRun.current;
      const mine = generation.current;
      const attempt = silentAttempt.current;
      clearTimeout(silentTimer.current);
      setSilentUrl(null);
      if (!attempt) return endSilent(run);
      try {
        const signedInAs = await finishSignIn(fetch, GATEWAY, accountRef.current.teamCode, attempt, address);
        if (silentRun.current !== run || generation.current !== mine) return;
        await commitAccount({ teamCode: accountRef.current.teamCode, blackbaud: signedInAs });
        rememberUsername(username);
        silentAttempt.current = null;
        setNeedsAuth(false);
        setSilentRunning(false);
        void loadAfter();
      } catch {
        endSilent(run);
      }
    },
    [commitAccount, endSilent, loadAfter, rememberUsername],
  );

  useEffect(() => {
    if (
      !mayTrySilentSignIn({
        needed: needsAuth,
        attempted: silentTried,
        running: silentRunning,
        username: lastUsername,
        appState,
        platform: Platform.OS,
        canEmbed: canEmbedSignIn,
      })
    ) {
      return;
    }
    // The request only sets state after it settles.
    const timer = setTimeout(() => void startSilent(lastUsername), 0);
    return () => clearTimeout(timer);
  }, [needsAuth, silentTried, silentRunning, lastUsername, appState, startSilent]);

  const localBlocks = saved?.liveBlocks;
  const localEstimates = saved?.estimates;
  const localSeen = saved?.seen;
  const lastBackup = useRef('');
  useEffect(() => {
    if (PREVIEW || appState !== 'active' || !account.blackbaud || needsAuth ||
        isLocalGateway(GATEWAY) || !localBlocks || !localEstimates || !localSeen) return;
    if (!lastBackup.current && !localBlocks.length && !Object.keys(localEstimates).length && !localSeen.length) return;
    const data = { liveBlocks: localBlocks, estimates: localEstimates, seen: localSeen };
    const serialized = JSON.stringify(data);
    if (lastBackup.current === serialized) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const deadline = setTimeout(() => controller.abort(), 25_000);
      try {
        if (await saveStudentLocalData(fetch, GATEWAY, account, data, controller.signal) && !controller.signal.aborted) {
          lastBackup.current = serialized;
        }
      } catch {
        // A later edit, foreground transition, or launch can back up the device copy.
      } finally {
        clearTimeout(deadline);
      }
    }, 750);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [account, appState, localBlocks, localEstimates, localSeen, needsAuth]);

  if (!saved) return null;

  const { cache, estimates } = saved;
  const signInNeeded = needsPerson(
    needsAuth,
    { attempted: silentTried, running: silentRunning },
    { username: lastUsername, platform: Platform.OS, canEmbed: canEmbedSignIn },
  );
  // Without saved records there is nothing to show, so a failure or a sign-in that needs the
  // student takes the screen. With them, the records stay up and nothing interrupts.
  const status: LoadStatus = cache ? 'ready' : failed || signInNeeded ? 'error' : 'loading';
  let data: Snapshot = cache ?? { sources: [], assignments: [], announcements: [] };
  // A gateway that can't be reached makes every cached source stale.
  if (failed && cache) {
    data = { ...cache, sources: cache.sources.map((s) => ({ ...s, ok: false, reason: 'unavailable' })) };
  }

  const today = localToday();
  const assignments = data.assignments;
  const blocks = saved.liveBlocks;

  const store: Store = {
    // A keychain that can't be read yet (a phone just unlocked) keeps the saved records on screen
    // instead of the sign-in screen; the next read of the keychain brings the session back.
    onboarded: PREVIEW || signedIn || (keychainLocked && Boolean(cache)),
    mode: 'live',
    today,
    status,
    sources: data.sources,
    refreshError,
    signInNeeded,
    lastSyncedAt: latestSync(data.sources),
    capabilities: data.sources.find((s) => s.id === 'corvus')?.capabilities ?? {},
    assignments,
    announcements: data.announcements,
    materials: data.materials ?? [],
    courses: [...new Set([...assignments, ...data.announcements, ...(data.materials ?? [])].map((item) => item.course))].sort(),
    refresh: async () => {
      if (PREVIEW) return;
      // With records on screen the old ones stay until the new read lands.
      if (!cache) setRefreshError('');
      await loadAfter();
    },
    setProgress: (id, progress) =>
      update((current) =>
        current.cache
          ? { cache: { ...current.cache, assignments: withProgress(current.cache.assignments, id, progress) } }
          : {},
      ),
    account,
    setAccount,
    hosted: !isLocalGateway(GATEWAY),
    teamCodeBuiltIn: Boolean(BUILT_IN_TEAM_CODE),
    usernames: saved.usernames,
    lastUsername,
    rememberUsername,
    forgetUsername,
    disconnect: () => {
      lastBackup.current = '';
      setRefreshError('');
      // Signing out is the one write allowed even when the keychain couldn't be read.
      { keychainUnread.current = false; setKeychainLocked(false); }
      // Signing out drops the Blackbaud sign-in and the cached school records from the device.
      // The team code and the remembered usernames stay.
      setAccount({ teamCode: accountRef.current.teamCode });
      void clearOldChats();
      update(() => ({ cache: null, liveBlocks: [], estimates: {}, seen: [] }));
    },
    resetAll: async () => {
      lastBackup.current = '';
      setRefreshError('');
      { keychainUnread.current = false; setKeychainLocked(false); }
      resetSession();
      await clearOldChats();
      await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
      // Only a code that ships with the app survives; a typed one is dropped.
      setAccount({ teamCode: BUILT_IN_TEAM_CODE });
      setSaved(fresh);
    },
    seen: saved.seen,
    markSeen,
    blocks,
    addBlock: (block) => {
      const id = `block-${Date.now()}-${saved.liveBlocks.length}`;
      update((current) => ({ liveBlocks: [...current.liveBlocks, { ...block, id }] }));
      return id;
    },
    updateBlock: (id, change) =>
      update((current) => ({
        liveBlocks: current.liveBlocks.map((block) => (block.id === id ? { ...block, ...change } : block)),
      })),
    removeBlock: (id) =>
      update((current) => ({ liveBlocks: withoutBlock(current.liveBlocks, id) })),
    estimates,
    setEstimate: (id, minutes) =>
      update((current) => ({ estimates: { ...current.estimates, [id]: minutes } })),
    proposals: proposeBlocks(assignments, blocks, today, estimates),
  };

  return (
    <StoreContext value={store}>
      {children}
      {silentUrl ? (
        <HiddenSignInBrowser
          // A new key for each attempt, so its catch-once flag starts clean.
          key={silentUrl}
          url={silentUrl}
          onCallback={(address) => void finishSilent(address, lastUsername)}
          onBlocked={() => endSilent(silentRun.current)}
        />
      ) : null}
    </StoreContext>
  );
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider above it.');
  return store;
}
