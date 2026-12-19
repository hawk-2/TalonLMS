import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConnectionCheck } from '@/components/connection-check';
import { canEmbedSignIn, SignInBrowser } from '@/components/sign-in-browser';
import { Sunrise, useSunriseHeight } from '@/components/scene/sunrise';
import { Text } from '@/components/text';
import { Button, Screen } from '@/components/ui';
import { AccountError, finishSignIn, startSignIn } from '@/data/account';
import { GATEWAY, useStore } from '@/data/store';
import { openSignInPopup, showSignIn, waitForCallback } from '@/data/web-sign-in';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

// A browser can't embed Blackbaud's page, so the web build signs in through a popup instead.
const onWeb = Platform.OS === 'web';

/** Signs in the username the startup menu passed along, in Talon's own browser. */
export default function SignInScreen() {
  const store = useStore();
  const colors = useColors();
  const sunrise = useSunriseHeight();
  const insets = useSafeAreaInsets();
  const { username: param, team } = useLocalSearchParams<{ username?: string; team?: string }>();
  const username = (param ?? store.lastUsername).trim();
  const [browserUrl, setBrowserUrl] = useState<string | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set when the service couldn't be reached or didn't answer, so the connection check is worth showing.
  const [unavailable, setUnavailable] = useState(false);
  // On the web nothing starts until the button is pressed, so it isn't working yet.
  const [working, setWorking] = useState(canEmbedSignIn);
  const attempt = useRef<string | null>(null);
  // The built-in or saved code, else the one just typed on the menu. Saved once it works.
  const code = useRef(store.account.teamCode || (team ?? '').trim());
  const finishing = useRef(false);
  const started = useRef(false);
  const stopListening = useRef<(() => void) | null>(null);

  /** Shows the failure. A team code the service refused is forgotten, so it can be retyped. */
  const refused = (caught: unknown) => {
    setUnavailable(caught instanceof AccountError && caught.kind === 'unavailable');
    if (caught instanceof AccountError && caught.kind === 'bad-code') {
      code.current = '';
      if (!store.teamCodeBuiltIn) store.setAccount({ ...store.account, teamCode: '' });
      setError('That team code was not accepted. Go back and enter it again.');
      return;
    }
    setError(caught instanceof AccountError ? caught.message : 'Something went wrong. Try again.');
  };

  const finishWith = async (address: string) => {
    if (!attempt.current || finishing.current) return;
    finishing.current = true;
    setBrowserUrl(null);
    setWorking(true);
    setError(null);
    setUnavailable(false);
    try {
      const signedIn = await finishSignIn(fetch, GATEWAY, code.current, attempt.current, address);
      store.rememberUsername(username);
      store.setAccount({ teamCode: code.current, blackbaud: signedIn });
      router.replace('/');
    } catch (caught) {
      // A used code can't be tried twice, so any refusal means signing in again.
      refused(caught);
      attempt.current = null;
    } finally {
      finishing.current = false;
      setWorking(false);
    }
  };

  const begin = async (popup?: Window) => {
    if (!username) {
      setWorking(false);
      return setError('Choose a username first.');
    }
    setWorking(true);
    setError(null);
    setUnavailable(false);
    try {
      const result = await startSignIn(fetch, GATEWAY, code.current, username);
      if (code.current !== store.account.teamCode) {
        store.setAccount({ ...store.account, teamCode: code.current });
      }
      attempt.current = result.attempt;
      if (popup) {
        stopListening.current?.();
        stopListening.current = waitForCallback(result.attempt, (address) => void finishWith(address));
        showSignIn(popup, result.url, result.attempt);
      } else {
        setBrowserUrl(result.url);
      }
    } catch (caught) {
      popup?.close();
      refused(caught);
    } finally {
      setWorking(false);
    }
  };

  // The menu already chose the username, so the sign-in opens straight away.
  useEffect(() => {
    if (started.current || !canEmbedSignIn) return;
    started.current = true;
    // The request only sets state after it settles.
    const timer = setTimeout(() => void begin(), 0);
    return () => clearTimeout(timer);
    // begin reads values that don't change while this screen is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/connect'));

  // Stops waiting for a popup's callback when the screen closes.
  useEffect(() => () => stopListening.current?.(), []);

  /** Web: opens the popup inside the button press, before any await, so browsers allow it. */
  const beginInPopup = () => {
    const popup = openSignInPopup();
    if (!popup) {
      setWorking(false);
      return setError('Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.');
    }
    void begin(popup);
  };

  if (browserUrl) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        <SignInBrowser
          // A fresh browser for a private sign-in, so nothing from the remembered account carries over.
          key={isPrivate ? 'private' : 'remembered'}
          url={browserUrl}
          isPrivate={isPrivate}
          onDifferentAccount={() => setIsPrivate(true)}
          onCallback={(address) => void finishWith(address)}
          onCancel={() => {
            attempt.current = null;
            setBrowserUrl(null);
            leave();
          }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Screen scene={<Sunrise />} sceneHeight={sunrise}>
        <Text variant="hero" accessibilityRole="header">{working ? 'Signing in' : 'Sign in'}</Text>
        {username ? <Text variant="heading">{username}</Text> : null}
        {onWeb ? (
          <Text>Blackbaud&apos;s sign-in opens in a new window. Finish there and this page continues by itself.</Text>
        ) : canEmbedSignIn ? null : (
          <Text color="error" accessibilityRole="alert">
            This copy of Talon can&apos;t show the sign-in page. Install the latest version.
          </Text>
        )}
        {working && (canEmbedSignIn || onWeb) ? <Text>This can take a moment.</Text> : null}
        {error ? (
          <Text color="error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <ConnectionCheck attempted={unavailable} />
        {!working && canEmbedSignIn ? (
          <View style={styles.actions}>
            <Button label="Try again" full onPress={() => void begin()} />
            <Button label="Choose another username" full outline onPress={leave} />
          </View>
        ) : null}
        {!canEmbedSignIn ? (
          <View style={styles.actions}>
            {onWeb && !working ? <Button label="Open Blackbaud sign-in" full onPress={beginInPopup} /> : null}
            <Button label="Choose another username" full outline onPress={leave} />
          </View>
        ) : null}
        <Text variant="subtitle" color="textMuted">
          Your sign-in stays on this {onWeb ? 'browser' : 'phone'} and goes to the Talon service with each refresh. The
          service does not store it or your classes. Talon does not read or store your Google
          password, and the sign-in page keeps nothing once you finish.
        </Text>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  actions: { gap: space.sm },
});
