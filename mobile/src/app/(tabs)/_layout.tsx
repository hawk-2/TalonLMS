import { Redirect, useIsFocused, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { TABS, TabBar, tabShift } from '@/components/chrome';
import { Backdrop, BackdropProvider, useBackdrop } from '@/components/scene/backdrop';
import { useMorningResults } from '@/components/results/use-morning-results';
import { useStore } from '@/data/store';

const IS_WEB = Platform.OS === 'web';

/**
 * The pages are see-through. A phone takes the other tabs off the screen by itself, but a browser
 * would draw them under the open one, so there each page hides until it has focus.
 */
function OpenPage({ children }: { children: ReactNode }) {
  const open = useIsFocused();
  return <View style={open ? styles.open : styles.hidden}>{children}</View>;
}

const styles = StyleSheet.create({ open: { flex: 1 }, hidden: { display: 'none' } });

export default function TabsLayout() {
  return (
    <BackdropProvider>
      <Backdrop />
      <TabsInner />
    </BackdropProvider>
  );
}

function TabsInner() {
  const { onboarded } = useStore();
  useMorningResults(onboarded);
  // The first path segment is the tab's own route.
  const segments = useSegments();
  // Each tab is a place in one world: the sky and city slide a little from tab to tab.
  // Tonight is the index route, which has no segment of its own.
  const open = segments.find((segment) => TABS.some((tab) => tab.name === segment));
  useBackdrop({ veil: 0.12, shift: tabShift(open), discs: open === undefined });

  if (!onboarded) return <Redirect href="/connect" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
        tabBarStyle: { position: 'absolute', backgroundColor: 'transparent', elevation: 0 },
      }}
      screenLayout={IS_WEB ? ({ children }) => <OpenPage>{children}</OpenPage> : undefined}
      tabBar={(props) => <TabBar {...props} />}>
      {TABS.map(({ name }) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
