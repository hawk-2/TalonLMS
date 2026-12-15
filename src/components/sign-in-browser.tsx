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
  const handled = useRef(false);
  const [blocked, setBlocked] = useState(false);
  if (!WebView) return null;

  const caught = (address: string) => {
    if (handled.current) return;
    handled.current = true;
    onCallback(address);
  };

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
        onShouldStartLoadWithRequest={(request) => {
          if (isBlackbaudCallback(request.url)) {
            caught(request.url);
            return false;
          }
          if (isGoogleBlock(request.url)) setBlocked(true);
          return request.url.startsWith('https://') || request.url === 'about:blank';
        }}
        onNavigationStateChange={(state) => {
          if (isBlackbaudCallback(state.url)) caught(state.url);
          else if (isGoogleBlock(state.url)) setBlocked(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  notice: { padding: space.md },
});
