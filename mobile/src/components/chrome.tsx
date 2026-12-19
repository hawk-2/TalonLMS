import type { BottomTabBarProps } from 'expo-router/js-tabs';
import Bird from 'lucide-react-native/icons/bird';
import CalendarRange from 'lucide-react-native/icons/calendar-range';
import Library from 'lucide-react-native/icons/library';
import MoonStar from 'lucide-react-native/icons/moon-star';
import Settings2 from 'lucide-react-native/icons/settings-2';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Press } from './motion/press';
import { Text } from './text';
import { FADE, FIRM } from '@/theme/motion';
import { fonts, palette } from '@/theme/tokens';

/** Pages have no header bar now: the sky is their backdrop. Kept so current screens compile. */
export function Header() {
  return null;
}

/** In tab bar order. The tab layout also reads it to slide the world by tab. */
export const TABS = [
  { name: 'index', label: 'Tonight', Icon: MoonStar },
  { name: 'planner', label: 'Plan', Icon: CalendarRange },
  { name: 'leaderboard', label: 'Flock', Icon: Bird },
  { name: 'classroom', label: 'Classes', Icon: Library },
  { name: 'settings', label: 'Settings', Icon: Settings2 },
] as const;

const SHIFT_PER_TAB = 18;

export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const thumb = useSharedValue(0);
  const opacity = useSharedValue(1);
  const cell = width / TABS.length;
  const index = Math.max(
    0,
    TABS.findIndex(({ name }) => state.routes[state.index]?.name === name),
  );

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  useEffect(() => {
    cancelAnimation(thumb);
    if (reduce) {
      thumb.set(index * cell);
      opacity.set(0);
      opacity.set(withTiming(1, FADE));
    } else {
      opacity.set(1);
      thumb.set(withSpring(index * cell, FIRM));
    }
  }, [thumb, opacity, index, cell, reduce]);

  const slide = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: thumb.get() }] }));

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.dock, { paddingBottom: insets.bottom }]} >
      <View onLayout={onLayout} style={styles.items}>
      {width > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.thumb, { width: cell }, slide]}
        ><View style={styles.indicator} /></Animated.View>
      ) : null}
      {TABS.map(({ name, label, Icon }, i) => {
        const selected = i === index;
        const route = state.routes.find((r) => r.name === name);
        const color = selected ? palette.dark.primary : palette.dark.textMuted;
        // Every icon is the same kind of component; naming one lets the list be a constant.
        const Draw: typeof MoonStar = Icon;
        return (
          <Press
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            haptic
            onPress={() => route && navigateToTab(route.key)}
            style={styles.tab}>
            <Draw size={22} color={color} />
            <Text
              color={selected ? 'primary' : 'textMuted'}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={styles.tabLabel}>
              {label}
            </Text>
          </Press>
        );
      })}
      </View>
    </View>
  );
}

/** How far the world slides for a tab. */
export const tabShift = (name: string | undefined) =>
  Math.max(0, TABS.findIndex((tab) => tab.name === name)) * SHIFT_PER_TAB;

const styles = StyleSheet.create({
  dock: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: palette.dark.surface, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.dark.divider, alignItems: 'center',
  },
  items: { flexDirection: 'row', height: 64, width: '100%', maxWidth: 520 },
  thumb: { position: 'absolute', top: 0, left: 0, height: 4, alignItems: 'center' },
  indicator: { width: 28, height: 4, backgroundColor: palette.dark.primary },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontFamily: fonts.semibold, fontSize: 11.5, lineHeight: 15 },
});
