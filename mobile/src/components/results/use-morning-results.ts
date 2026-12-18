import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter } from 'expo-router';

import { useFocus } from '@/data/focus-store';
import { summarizeNight } from '@/data/night';
import { lastClosedRound, roundAt } from '@/data/rounds';

const KEY = 'talon/results/shown';

function atWebHome() {
  return Platform.OS !== 'web' || (typeof window !== 'undefined' && window.location.pathname === '/');
}

export function useMorningResults(onboarded: boolean) {
  const { sessions } = useFocus();
  const router = useRouter();
  const pathname = usePathname();
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (!onboarded || pathname === '/results' || !atWebHome()) return;

    let live = true;
    let checking = false;
    const check = async () => {
      if (checking || !atWebHome()) return;
      const now = Date.now();
      if (!roundAt(now)) return;
      const round = lastClosedRound(now);
      if (opened.current === round.id) return;
      if (!summarizeNight(round, sessions, now)) return;

      checking = true;
      try {
        const shown = await AsyncStorage.getItem(KEY);
        if (!live || !atWebHome() || AppState.currentState !== 'active' || shown === round.id || opened.current === round.id) return;
        opened.current = round.id;
        router.push('/results');
        await AsyncStorage.setItem(KEY, round.id);
      } catch {
        // Storage may be unavailable. The open screen still counts for this app run.
      } finally {
        checking = false;
      }
    };

    if (AppState.currentState === 'active') void check();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      live = false;
      listener.remove();
    };
  }, [onboarded, pathname, router, sessions]);
}
