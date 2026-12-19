// One folder per weight: the package root would ship every weight of both families.
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { KronaOne_400Regular } from '@expo-google-fonts/krona-one/400Regular';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '@/data/connection-watcher';
import { AutomaticUpdates } from '@/components/automatic-updates';
import { FocusProvider } from '@/data/focus-store';
import { StoreProvider } from '@/data/store';
import { palette } from '@/theme/tokens';
import { Launch } from '@/components/launch/launch';

SplashScreen.preventAutoHideAsync();

// Panels and the sky show through, so every route background is clear.
const theme = {
  ...DarkTheme,
  fonts: { ...DarkTheme.fonts, regular: { ...DarkTheme.fonts.regular, fontFamily: 'Figtree_400Regular' } },
  colors: {
    ...DarkTheme.colors,
    primary: palette.dark.primary,
    background: 'transparent',
    card: 'transparent',
    border: palette.dark.divider,
    text: palette.dark.text,
  },
};

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    KronaOne_400Regular,
  });
  // A font failure falls back to the system face; it must not leave the splash screen up.
  const [dataReady, setDataReady] = useState(false);
  const [finished, setFinished] = useState(false);
  const fontsReady = loaded || !!error;
  const ready = fontsReady && dataReady;
  const onReady = useCallback(() => setDataReady(true), []);
  const onFinish = useCallback(() => setFinished(true), []);
  const hideSplash = useCallback(() => { void SplashScreen.hideAsync(); }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        {/* Text drawn before its font loads keeps the system face on iPhone, so pages wait for the fonts. */}
        {fontsReady ? (
        <ThemeProvider value={error ? { ...theme, fonts: DarkTheme.fonts } : theme}>
          <StatusBar style="light" />
          <StoreProvider>
            <FocusProvider>
              <DataReady onReady={onReady} />
              <AutomaticUpdates />
              <Stack
                screenOptions={{
                  headerShown: false,
                  animation: 'none',
                  contentStyle: { backgroundColor: 'transparent' },
                }}>
                <Stack.Screen
                  name="results"
                  options={{ presentation: 'fullScreenModal', animation: 'fade' }}
                />
                <Stack.Screen
                  name="focus"
                  options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
                <Stack.Screen
                  name="survey"
                  options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
              </Stack>
            </FocusProvider>
          </StoreProvider>
        </ThemeProvider>
        ) : null}
        {!finished ? <Launch ready={ready} onLayout={hideSplash} onFinish={onFinish} /> : null}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function DataReady({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady(); }, [onReady]);
  return null;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: palette.dark.background } });
