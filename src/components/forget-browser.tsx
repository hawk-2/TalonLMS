import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { canEmbedSignIn } from '@/components/sign-in-browser';

let WebView: typeof import('react-native-webview').WebView | undefined;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  WebView = require('react-native-webview').WebView;
} catch {
  WebView = undefined;
}

// Google's own sign-out page. Loading it ends the account Talon's browser remembered.
const GOOGLE_SIGN_OUT = 'https://accounts.google.com/Logout';
const MAX_WAIT_MS = 6000;

/**
 * Loads Google's sign-out page in Talon's browser, out of sight, so a signed-out phone doesn't
 * keep the school Google account. It calls `onDone` when the page has loaded or time runs out.
 */
export function ForgetBrowserSession({ onDone }: { onDone: () => void }) {
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  useEffect(() => {
    const timer = setTimeout(finish, canEmbedSignIn ? MAX_WAIT_MS : 0);
    return () => clearTimeout(timer);
    // finish only touches a ref and the callback given once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (Platform.OS === 'web' || !WebView) return null;
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView source={{ uri: GOOGLE_SIGN_OUT }} onLoadEnd={finish} originWhitelist={['https://*']} />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
