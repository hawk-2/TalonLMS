import { runConnectionCheck, type Probe } from './connection-check.ts';

/** A good result is trusted this long before the next foreground check. */
export const RECHECK_AFTER_MS = 10 * 60 * 1000;
/** Even a failed result isn't rerun faster than this, so flicking between apps doesn't hammer it. */
export const RECHECK_MIN_GAP_MS = 30 * 1000;
/** Wait this long after launch so the first screen and its data load first. */
export const FIRST_CHECK_DELAY_MS = 4000;

export type CheckState = {
  /** The latest finished run, or null before the first one. */
  probes: Probe[] | null;
  running: boolean;
  finishedAt: number | null;
};

/** True when the latest run found something it couldn't reach. */
export function hasProblem(probes: Probe[] | null): boolean {
  return probes !== null && probes.some((probe) => !probe.ok);
}

/** Whether coming back to the app (or starting it) should run the check again. */
export function needsRecheck(state: CheckState, now: number): boolean {
  if (state.running) return false;
  if (state.finishedAt === null || state.probes === null) return true;
  const age = now - state.finishedAt;
  if (age < RECHECK_MIN_GAP_MS) return false;
  return hasProblem(state.probes) || age > RECHECK_AFTER_MS;
}

/** The latest result, shared by every screen that shows or reacts to it. */
export function createCheckStore(run: () => Promise<Probe[]>, now: () => number = Date.now) {
  let state: CheckState = { probes: null, running: false, finishedAt: null };
  const listeners = new Set<() => void>();
  const set = (next: CheckState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Runs the check unless one is already going. The old result stays up until the new one lands. */
    async check(): Promise<void> {
      if (state.running) return;
      set({ ...state, running: true });
      let probes: Probe[];
      try {
        probes = await run();
      } catch {
        probes = [{ id: 'service', label: 'Talon service', ok: false, ms: 0, detail: 'could not connect' }];
      }
      set({ probes, running: false, finishedAt: now() });
    },
    /** Runs the check only when `needsRecheck` says the last result is stale or failed. */
    async checkIfStale(): Promise<void> {
      if (needsRecheck(state, now())) await this.check();
    },
  };
}

export type CheckStore = ReturnType<typeof createCheckStore>;
export const defaultRun = (fetchFn: Parameters<typeof runConnectionCheck>[0], gateway: string) => () =>
  runConnectionCheck(fetchFn, gateway);
