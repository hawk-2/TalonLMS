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
import { AppState } from 'react-native';

import { AccountError, isLocalGateway, loadSnapshot, type Account } from './account';
import type { Estimates } from './intelligence';
import { keepCached, proposeBlocks, withProgress, type AssignmentCapabilities, type LoadStatus, type Snapshot, type SourceStatus } from './snapshot';
import { withoutBlock } from './planner';
import { openingMessages, type Message } from './chat';
import { clearChatHistory } from './chat-history-storage';
import { initialContext, type ChatContext } from './chat-context';
import type { LiveMessage } from './chat-live';
import { loadAccount, saveAccount } from './secure';
import type { Announcement, Assignment, AssignmentProgress, Material, Proposal, StudyBlock } from './types';

export const GATEWAY = process.env.EXPO_PUBLIC_TALON_GATEWAY ?? 'http://127.0.0.1:8787';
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
    estimates: legacy || typeof old.estimates !== 'object' ? {} : (old.estimates as Estimates),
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
  capabilities: AssignmentCapabilities;
  assignments: Assignment[];
  announcements: Announcement[];
  /** What teachers shared with each class. Empty until the gateway sends any. */
  materials: Material[];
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
  /** Chat threads by class, kept until the app closes. */
  chats: Record<string, Message[]>;
  setChat: (course: string, messages: Message[]) => void;
  /** Real conversations with the study helper, by class, kept until the app closes. */
  liveChats: Record<string, LiveMessage[]>;
  /** Which classes Smart Chat draws on, and what is pinned to the conversation. */
  chatContext: ChatContext;
  setChatContext: (context: ChatContext) => void;
  updateLiveChat: (course: string, change: (messages: LiveMessage[]) => LiveMessage[]) => void;
  blocks: StudyBlock[];
  addBlock: (block: Omit<StudyBlock, 'id'>) => void;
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
  const [saved, setSaved] = useState<Saved | null>(null);
  const [refreshError, setRefreshError] = useState('');
  const failed = refreshError !== '';
  const [account, setAccountState] = useState<Account>({ teamCode: BUILT_IN_TEAM_CODE });
  const accountRef = useRef(account);
  const setAccount = useCallback((next: Account) => {
    accountRef.current = next;
    setAccountState(next);
    saveAccount(next).catch(() => {});
  }, []);
  const [chats, setChats] = useState<Record<string, Message[]>>({ Physics: openingMessages });
  const [chatContext, setChatContext] = useState<ChatContext>(initialContext);
  const [liveChats, setLiveChats] = useState<Record<string, LiveMessage[]>>({});
  const updateLiveChat = useCallback(
    (course: string, change: (messages: LiveMessage[]) => LiveMessage[]) =>
      setLiveChats((current) => ({ ...current, [course]: change(current[course] ?? []) })),
    [],
  );
  const setChat = useCallback(
    (course: string, messages: Message[]) =>
      setChats((current) => ({ ...current, [course]: messages })),
    [],
  );

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(STORAGE_KEY), loadAccount()])
      .then(([text, stored]) => {
        const next = { ...stored, teamCode: BUILT_IN_TEAM_CODE || stored.teamCode };
        accountRef.current = next;
        setAccountState(next);
        // A code saved by an older version, or mistyped, is replaced by the one shipped here.
        if (next.teamCode !== stored.teamCode) saveAccount(next).catch(() => {});
        setSaved(restore(text));
      })
      // Unreadable storage must not keep the app from opening.
      .catch(() => setSaved(fresh));
  }, []);

  useEffect(() => {
    if (saved) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  }, [saved]);

  const update = useCallback(
    (change: (current: Saved) => Partial<Saved>) =>
      setSaved((current) => (current ? { ...current, ...change(current) } : current)),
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

  const load = useCallback(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);
    try {
      const next = await loadSnapshot(fetch, GATEWAY, accountRef.current, setAccount, controller.signal);
      setRefreshError('');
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
      // Anything that isn't the service's own answer means the request never got one.
      setRefreshError(caught instanceof AccountError ? caught.message : 'Talon could not reach its service.');
    } finally {
      clearTimeout(timer);
    }
  }, [update, setAccount]);

  // A read starts when the phone signs in, and again on each launch that is already signed in.
  const signedIn = Boolean(account.blackbaud);
  useEffect(() => {
    if (!signedIn) return;
    // The request only sets state after it settles.
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [signedIn, load]);

  // One dropped request shouldn't leave "could not refresh" up until the next launch, so coming
  // back to the app tries again.
  const stale = failed || Boolean(saved?.cache?.sources.some((source) => !source.ok));
  useEffect(() => {
    if (!signedIn || !stale) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => subscription.remove();
  }, [signedIn, stale, load]);

  if (!saved) return null;

  const { cache, estimates } = saved;
  const status: LoadStatus = cache ? 'ready' : failed ? 'error' : 'loading';
  let data: Snapshot = cache ?? { sources: [], assignments: [], announcements: [] };
  // A gateway that can't be reached makes every cached source stale.
  if (failed && cache) {
    data = { ...cache, sources: cache.sources.map((s) => ({ ...s, ok: false, reason: 'unavailable' })) };
  }

  const today = localToday();
  const assignments = data.assignments;
  const blocks = saved.liveBlocks;

  const store: Store = {
    onboarded: signedIn,
    mode: 'live',
    today,
    status,
    sources: data.sources,
    refreshError,
    capabilities: data.sources.find((s) => s.id === 'corvus')?.capabilities ?? {},
    assignments,
    announcements: data.announcements,
    materials: data.materials ?? [],
    refresh: async () => {
      setRefreshError('');
      await load();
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
    lastUsername: saved.usernames[0] ?? '',
    rememberUsername,
    forgetUsername,
    disconnect: () => {
      setRefreshError('');
      // Signing out drops the Blackbaud sign-in and the cached school records from the device.
      // The team code and the remembered usernames stay.
      setAccount({ teamCode: accountRef.current.teamCode });
      setLiveChats({});
      setChatContext(initialContext);
      void clearChatHistory();
      update(() => ({ cache: null, liveBlocks: [], seen: [] }));
    },
    resetAll: async () => {
      setRefreshError('');
      setLiveChats({});
      setChatContext(initialContext);
      await clearChatHistory();
      await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
      // Only a code that ships with the app survives; a typed one is dropped.
      setAccount({ teamCode: BUILT_IN_TEAM_CODE });
      setSaved(fresh);
    },
    seen: saved.seen,
    markSeen,
    chats,
    setChat,
    liveChats,
    updateLiveChat,
    chatContext,
    setChatContext,
    blocks,
    addBlock: (block) =>
      update((current) => ({
        liveBlocks: [
          ...current.liveBlocks,
          { ...block, id: `block-${Date.now()}-${current.liveBlocks.length}` },
        ],
      })),
    removeBlock: (id) =>
      update((current) => ({ liveBlocks: withoutBlock(current.liveBlocks, id) })),
    estimates,
    setEstimate: (id, minutes) =>
      update((current) => ({ estimates: { ...current.estimates, [id]: minutes } })),
    proposals: proposeBlocks(assignments, blocks, today, estimates),
  };

  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider above it.');
  return store;
}
