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
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '@/data/connection-watcher';
import { FocusProvider } from '@/data/focus-store';
import { StoreProvider } from '@/data/store';
import { palette } from '@/theme/tokens';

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
  const ready = loaded || !!error;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <StatusBar style="light" />
          <StoreProvider>
            <FocusProvider>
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
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: palette.dark.background } });
