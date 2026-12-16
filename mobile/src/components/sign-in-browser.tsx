import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { isBlackbaudCallback, isGoogleBlock } from '@/data/account';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

// The module is native. A build made before it was added, or the browser preview, has none,
// and the sign-in screen says so instead of failing.
let WebView: typeof import('react-native-webview').WebView | undefined;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  WebView = require('react-native-webview').WebView;
} catch {
  WebView = undefined;
}

export const canEmbedSignIn = Platform.OS !== 'web' && WebView !== undefined;

/**
 * The page-watching both sign-in browsers share. It holds Blackbaud's callback address back
 * and hands it on once, and reports Google's refusal. It never reads the page.
 */
export function useCallbackWatch(onCallback: (address: string) => void, onBlocked: () => void) {
  const handled = useRef(false);
  const caught = (address: string) => {
    if (handled.current) return;
    handled.current = true;
    onCallback(address);
  };
  return {
    onShouldStartLoadWithRequest: (request: { url: string }) => {
      if (isBlackbaudCallback(request.url)) {
        caught(request.url);
        return false;
      }
      if (isGoogleBlock(request.url)) onBlocked();
      return request.url.startsWith('https://') || request.url === 'about:blank';
    },
    onNavigationStateChange: (state: { url: string }) => {
      if (isBlackbaudCallback(state.url)) caught(state.url);
      else if (isGoogleBlock(state.url)) onBlocked();
    },
  };
}

/**
 * The same browser with nothing to see, for signing in again without a person. It is mounted
 * only while a silent sign-in runs, and it needs no input: if Blackbaud's callback arrives,
 * `onCallback` runs; if the page stops somewhere that wants a person, `onBlocked` runs
 * on a Google refusal and the owner's timer ends the attempt.
 */
export function HiddenSignInBrowser({
  url,
  onCallback,
  onBlocked,
}: {
  url: string;
  onCallback: (address: string) => void;
  onBlocked: () => void;
}) {
  const watch = useCallbackWatch(onCallback, onBlocked);
  if (!WebView) return null;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.hidden}>
      <WebView source={{ uri: url }} originWhitelist={['https://*']} style={styles.fill} {...watch} />
    </View>
  );
}

/**
 * Blackbaud's sign-in inside Talon, and the only way to sign in. Talon only watches where
 * the page goes: it holds the callback address back, hands it on, and never reads the page
 * or what is typed into it. The browser remembers the school Google account between
 * sign-ins, inside Talon only, so later sign-ins need no typing. A private sign-in keeps
 * nothing, for a different account. Signing out in Settings forgets the remembered account.
 */
export function SignInBrowser({
  url,
  isPrivate = false,
  onCallback,
  onDifferentAccount,
  onCancel,
}: {
  url: string;
  isPrivate?: boolean;
  onCallback: (address: string) => void;
  onDifferentAccount?: () => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const [blocked, setBlocked] = useState(false);
  const watch = useCallbackWatch(onCallback, () => setBlocked(true));
  if (!WebView) return null;

  return (
    <View style={styles.fill}>
      <View style={[styles.bar, { borderBottomColor: colors.divider }]}>
        <Text variant="label">{isPrivate ? 'Private sign-in to Blackbaud' : 'Sign in to Blackbaud'}</Text>
        <View style={styles.actions}>
          {!isPrivate && onDifferentAccount ? (
            <Button label="Use a different account" outline onPress={onDifferentAccount} />
          ) : null}
          <Button label="Cancel" outline onPress={onCancel} />
        </View>
      </View>
      {blocked ? (
        <View style={styles.notice}>
          <Text color="error" accessibilityRole="alert">
            Google refused to run the sign-in inside Talon. Cancel and tell whoever set up Talon.
          </Text>
        </View>
      ) : null}
      <WebView
        source={{ uri: url }}
        style={styles.fill}
        incognito={isPrivate}
        originWhitelist={['https://*']}
        {...watch}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { position: 'absolute', top: 0, left: 0, width: 360, height: 640, opacity: 0 },
  bar: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  notice: { padding: space.md },
});
