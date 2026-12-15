import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { DEMO_TODAY, defaultEstimates, initialBlocks, proposals as demoProposals } from './demo';
import type { Estimates } from './intelligence';
import {
  demoData,
  keepCached,
  proposeBlocks,
  type DemoState,
  type LoadStatus,
  type Snapshot,
  type SourceStatus,
} from './snapshot';
import { openingMessages, type Message } from './chat';
import { initialSubmission, type Submission } from './submission';
import type { Announcement, Assignment, Proposal, StudyBlock } from './types';

/** The one demo assignment that is turned in through Talon itself. */
export const NATIVE_ID = 'lab-report';

const GATEWAY = process.env.EXPO_PUBLIC_TALON_GATEWAY ?? 'http://127.0.0.1:8787';
const STORAGE_KEY = 'talon/v1';
// Longer than the gateway's own limit, so its per-source result arrives first.
const GATEWAY_TIMEOUT_MS = 120_000;

export type Mode = 'demo' | 'live';

/** What is written to the device. */
type Saved = {
  onboarded: boolean;
  mode: Mode;
  demoBlocks: StudyBlock[];
  liveBlocks: StudyBlock[];
  estimates: Estimates;
  submission: Submission;
  /** The last good read, so a failed refresh still has something to show. */
  cache: Snapshot | null;
  /** Ids of announcements and returned work already looked at. */
  seen: string[];
};

const fresh: Saved = {
  onboarded: false,
  mode: 'demo',
  demoBlocks: initialBlocks,
  liveBlocks: [],
  estimates: defaultEstimates,
  submission: initialSubmission,
  cache: null,
  seen: [],
};

type Store = {
  onboarded: boolean;
  mode: Mode;
  today: string;
  status: LoadStatus;
  sources: SourceStatus[];
  assignments: Assignment[];
  announcements: Announcement[];
  refresh: () => Promise<void>;
  useDemo: () => void;
  connect: () => void;
  disconnect: () => void;
  resetDemo: () => void;
  seen: string[];
  markSeen: (ids: string[]) => void;
  /** Chat threads by class, kept until the app closes. */
  chats: Record<string, Message[]>;
  setChat: (course: string, messages: Message[]) => void;
  /** Counts demo resets, so fields holding their own text can start over. */
  resets: number;
  blocks: StudyBlock[];
  addBlock: (block: Omit<StudyBlock, 'id'>) => void;
  estimates: Estimates;
  setEstimate: (assignmentId: string, minutes: number) => void;
  proposals: Proposal[];
  submission: Submission;
  setSubmission: (update: (current: Submission) => Submission) => void;
  /** Demo switch: pretend the connection is down when turning work in. */
  offline: boolean;
  setOffline: (offline: boolean) => void;
  demoState: DemoState;
  setDemoState: (state: DemoState) => void;
};

const StoreContext = createContext<Store | null>(null);

const localToday = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

async function fetchSnapshot(): Promise<Snapshot> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);
  try {
    const response = await fetch(`${GATEWAY}/api/snapshot`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Gateway answered ${response.status}`);
    return (await response.json()) as Snapshot;
  } finally {
    clearTimeout(timer);
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [failed, setFailed] = useState(false);
  const [demoState, setDemoState] = useState<DemoState>('normal');
  const [offline, setOffline] = useState(false);
  const [resets, setResets] = useState(0);
  const [chats, setChats] = useState<Record<string, Message[]>>({ Physics: openingMessages });
  const setChat = useCallback(
    (course: string, messages: Message[]) =>
      setChats((current) => ({ ...current, [course]: messages })),
    [],
  );

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((text) => setSaved(text ? { ...fresh, ...JSON.parse(text) } : fresh))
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

  const load = useCallback(async () => {
    try {
      const next = await fetchSnapshot();
      setFailed(false);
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
    } catch {
      setFailed(true);
    }
  }, [update]);

  const live = saved?.mode === 'live';
  useEffect(() => {
    if (!live) return;
    // The request only sets state after it settles.
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [live, load]);

  if (!saved) return null;

  const { mode, cache, submission, estimates } = saved;
  const demo = demoData(demoState);
  const today = mode === 'demo' ? DEMO_TODAY : localToday();

  let data: Snapshot = demo;
  let status: LoadStatus = demo.status;
  if (mode === 'live') {
    status = cache ? 'ready' : failed ? 'error' : 'loading';
    data = cache ?? { sources: [], assignments: [], announcements: [] };
    // A gateway that can't be reached makes every cached source stale.
    if (failed && cache) {
      data = {
        ...cache,
        sources: cache.sources.map((s) => ({ ...s, ok: false, reason: 'unavailable' })),
      };
    }
  }

  const assignments = data.assignments.map((a) =>
    mode === 'demo' && a.id === NATIVE_ID && submission.state === 'submitted'
      ? { ...a, status: 'submitted' as const }
      : a,
  );
  const blocks = mode === 'demo' ? saved.demoBlocks : saved.liveBlocks;
  const blockKey = mode === 'demo' ? 'demoBlocks' : 'liveBlocks';

  const store: Store = {
    onboarded: saved.onboarded,
    mode,
    today,
    status,
    sources: data.sources,
    assignments,
    announcements: data.announcements,
    refresh: async () => {
      if (mode === 'demo') return setDemoState('normal');
      setFailed(false);
      await load();
    },
    useDemo: () => update(() => ({ onboarded: true, mode: 'demo' })),
    connect: () => {
      setFailed(false);
      update(() => ({ onboarded: true, mode: 'live' }));
      if (mode === 'live') load();
    },
    disconnect: () => {
      setFailed(false);
      // Leaving drops the cached school records from the device.
      update(() => ({ onboarded: false, mode: 'demo', cache: null, liveBlocks: [] }));
    },
    resetDemo: () => {
      setDemoState('normal');
      setOffline(false);
      setResets((count) => count + 1);
      setChats({ Physics: openingMessages });
      update(() => ({
        seen: [],
        demoBlocks: initialBlocks,
        estimates: defaultEstimates,
        submission: initialSubmission,
      }));
    },
    resets,
    seen: saved.seen,
    markSeen,
    chats,
    setChat,
    blocks,
    addBlock: (block) =>
      update((current) => ({
        [blockKey]: [
          ...current[blockKey],
          { ...block, id: `block-${Date.now()}-${current[blockKey].length}` },
        ],
      })),
    estimates,
    setEstimate: (id, minutes) =>
      update((current) => ({ estimates: { ...current.estimates, [id]: minutes } })),
    // The demo keeps the design's slots; real records are scheduled from their deadlines.
    proposals:
      mode === 'demo'
        ? demoState === 'empty'
          ? []
          : demoProposals
        : proposeBlocks(assignments, blocks, today, estimates),
    submission,
    setSubmission: (change) => update((current) => ({ submission: change(current.submission) })),
    offline,
    setOffline,
    demoState,
    setDemoState,
  };

  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider above it.');
  return store;
}
