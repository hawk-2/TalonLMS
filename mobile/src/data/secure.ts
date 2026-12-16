import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { Account } from './account';

const KEYS = {
  teamCode: 'talon.teamCode',
  session: 'talon.bb.session',
  renewal: 'talon.bb.renewal',
  instance: 'talon.bb.instance',
} as const;

// The sign-in lives in the iOS keychain or Android keystore, away from the app's ordinary
// storage. The browser preview has no keychain, so it uses local storage there.
const secure =
  Platform.OS === 'web'
    ? {
        get: (key: string) => AsyncStorage.getItem(key),
        set: (key: string, value: string) => AsyncStorage.setItem(key, value),
        remove: (key: string) => AsyncStorage.removeItem(key),
      }
    : {
        get: (key: string) => SecureStore.getItemAsync(key),
        set: (key: string, value: string) =>
          SecureStore.setItemAsync(key, value, {
            keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
          }),
        remove: (key: string) => SecureStore.deleteItemAsync(key),
      };

/**
 * Reads the saved sign-in. A keychain that can't be read right now (the phone is still
 * locked after a restart, or just woke) is tried a few times, then reported by throwing.
 * It is never treated as "signed out": the caller must not write over what it couldn't read.
 */
export async function loadAccount(): Promise<Account> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    try {
      const [teamCode, session, renewal, instance] = await Promise.all([
        secure.get(KEYS.teamCode),
        secure.get(KEYS.session),
        secure.get(KEYS.renewal),
        secure.get(KEYS.instance),
      ]);
      return {
        teamCode: teamCode ?? '',
        ...(session && renewal && instance ? { blackbaud: { session, renewal, instance } } : {}),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('The keychain could not be read.');
}

export async function saveAccount(account: Account): Promise<void> {
  const { teamCode, blackbaud } = account;
  await (teamCode ? secure.set(KEYS.teamCode, teamCode) : secure.remove(KEYS.teamCode));
  if (blackbaud) {
    // The renewal first: it is the one value that can't be asked for again. If the app is
    // killed between writes, the next launch has the newest renewal and renews the session.
    await secure.set(KEYS.renewal, blackbaud.renewal);
    await secure.set(KEYS.session, blackbaud.session);
    await secure.set(KEYS.instance, blackbaud.instance);
  } else {
    await Promise.all([KEYS.session, KEYS.renewal, KEYS.instance].map((key) => secure.remove(key)));
  }
}

const DEVICE_KEY = 'talon.device';

/** A random id for this install. It only lets the service rate-limit per phone; it isn't secret. */
export async function getDeviceId(): Promise<string> {
  try {
    const existing = await secure.get(DEVICE_KEY);
    if (existing && /^[A-Za-z0-9-]{8,64}$/.test(existing)) return existing;
  } catch {
    // Fall through and make a new one.
  }
  const id = Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  await secure.set(DEVICE_KEY, id).catch(() => {});
  return id;
}
