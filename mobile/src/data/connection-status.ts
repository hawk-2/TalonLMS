import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { createCheckStore, defaultRun, FIRST_CHECK_DELAY_MS, hasProblem, type CheckState } from './connection-schedule.ts';
import { GATEWAY } from './store.tsx';

// A browser blocks these cross-site requests, so a result there would mean nothing.
const enabled = Platform.OS !== 'web';

const store = createCheckStore(defaultRun((input, init) => fetch(input, init), GATEWAY));

let started = false;

/**
 * Starts the background check: once shortly after launch, then again whenever the app comes back
 * to the foreground and the last result is old or a failure. Safe to call more than once.
 */
export function startBackgroundChecks() {
  if (started || !enabled) return;
  started = true;
  setTimeout(() => void store.checkIfStale(), FIRST_CHECK_DELAY_MS);
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void store.checkIfStale();
  });
}

const subscribe = (listener: () => void) => store.subscribe(listener);

/** The latest check result, and a way to run it again. Nothing here is shown unless it failed. */
export function useConnectionStatus() {
  const state: CheckState = useSyncExternalStore(subscribe, store.getState, store.getState);
  // A screen that reads the status also makes sure the check is running.
  useEffect(() => startBackgroundChecks(), []);
  return {
    probes: state.probes,
    running: state.running,
    failed: hasProblem(state.probes),
    recheck: () => store.check(),
  };
}
