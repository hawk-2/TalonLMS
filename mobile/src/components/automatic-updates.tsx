import * as Updates from 'expo-updates';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocus } from '@/data/focus-store';

/** Mount under FocusProvider to check for updates when the app returns. */
export function AutomaticUpdates() {
  const { current } = useFocus();
  const focus = useRef(current);
  const awayAt = useRef<number | null>(null);
  const checkedAt = useRef(0);
  const checking = useRef(false);
  const { isUpdatePending } = Updates.useUpdates();
  const pending = useRef(isUpdatePending);
  useEffect(() => { focus.current = current; pending.current = isUpdatePending; }, [current, isUpdatePending]);
  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { if (awayAt.current === null) awayAt.current = Date.now(); return; }
      const now = Date.now();
      const away = awayAt.current === null ? 0 : now - awayAt.current;
      awayAt.current = null;
      if (pending.current && away >= 300_000 && !focus.current) { void Updates.reloadAsync().catch(() => {}); return; }
      if (checking.current || now - checkedAt.current < 900_000 || pending.current) return;
      checkedAt.current = now;
      checking.current = true;
      void (async () => { try { const update = await Updates.checkForUpdateAsync(); if (update.isAvailable) await Updates.fetchUpdateAsync(); } catch {} finally { checking.current = false; } })();
    });
    return () => subscription.remove();
  }, []);
  return null;
}
