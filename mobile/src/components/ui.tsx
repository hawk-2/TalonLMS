import { Children, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type LayoutChangeEvent, type RefreshControlProps } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';
import { FADE, FIRM } from '@/theme/motion';

import { Land, LandGroup } from './motion/land';
import { Press } from './motion/press';
import { Text } from './text';

/** Room a screen leaves under its last row so the bottom tab bar never covers it. */
export const TAB_SPACE = 64;
const GROUPS = 6;

/** A page. Each direct child lands in turn, and all of them land again when the page regains focus. */
export function Screen({ children, scene, sceneHeight = 0 }: { children: ReactNode; /** A picture across the top, which moves with the page. */ scene?: ReactNode; sceneHeight?: number }) {
  const insets = useSafeAreaInsets();
  const scrolled = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => { scrolled.set(event.contentOffset.y); });
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: -scrolled.get() }] }));
  return (
    <View style={styles.screen}>
    {/* Behind the scrolling part: iOS shades whatever scrolls under the clock, which would lay a dark band over the sky. */}
    {scene ? <Animated.View pointerEvents="none" style={[styles.scene, follow]}>{scene}</Animated.View> : null}
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={styles.screen}
      contentContainerStyle={[
        styles.screenContent,
        { paddingTop: scene ? sceneHeight + space.md : insets.top + space.xxxl, paddingBottom: insets.bottom + TAB_SPACE },
      ]}
      // Keeps fields and their buttons usable while the keyboard is up.
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled">
      <LandGroup>
        {Children.toArray(children).map((child, i) => (
          <Land key={i} order={Math.min(i, GROUPS - 1)}>
            {child}
          </Land>
        ))}
      </LandGroup>
    </Animated.ScrollView>
    </View>
  );
}

/** Solid ground that rises over the scene. Lists and forms sit on it, so no text crosses the sky. */
export function Ground({ children, bottom = 0 }: { children: ReactNode; /** Room for the tab bar. */ bottom?: number }) {
  const colors = useColors();
  return <View style={[styles.ground, { backgroundColor: colors.background, paddingBottom: space.xxl + bottom }]}>{children}</View>;
}

/** A page whose heading stands in the sky, with everything else on solid ground. */
export function Page({ heading, children, refreshControl }: { heading: ReactNode; children: ReactNode; refreshControl?: ReactElement<RefreshControlProps> }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      refreshControl={refreshControl}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + space.xl }]}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled">
      <LandGroup>
        <Land order={0} style={styles.pageHeading}>
          {heading}
        </Land>
        <Ground bottom={insets.bottom + TAB_SPACE}>
          {Children.toArray(children).map((child, i) => (
            <Land key={i} order={Math.min(i + 1, GROUPS - 1)}>
              {child}
            </Land>
          ))}
        </Ground>
      </LandGroup>
    </ScrollView>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {title ? (
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** Marks something not yet looked at. */
export function Dot() {
  const colors = useColors();
  return <View accessibilityLabel="New" style={[styles.dot, { backgroundColor: colors.primary }]} />;
}

export function Chip({ label }: { label: string }) {
  const colors = useColors();
  return (
    <View style={[styles.chip, { backgroundColor: colors.raised }]}>
      <Text variant="meta">{label}</Text>
    </View>
  );
}

export function Divider() {
  const colors = useColors();
  return <View style={{ height: 1, backgroundColor: colors.divider }} />;
}

export function Button({
  label,
  onPress,
  outline,
  disabled,
  full,
}: {
  label: string;
  onPress: () => void;
  outline?: boolean;
  disabled?: boolean;
  /** Stretches across the page. */
  full?: boolean;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      haptic
      style={[
        styles.button,
        full && styles.full,
        { backgroundColor: outline || disabled ? colors.raised : colors.primary },
      ]}>
      <Text variant="label" color={disabled ? 'textMuted' : outline ? 'text' : 'onPrimary'} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

export function TextLink({ label, onPress, onSky }: { label: string; onPress: () => void; /** Uses the plain text color, which is readable on any sky. */ onSky?: boolean }) {
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.link}>
      <Text variant="label" color={onSky ? 'text' : 'primary'} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  );
}

/** A segmented control. The thumb slides to the chosen option. */
export function SubNav<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; dot?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const thumb = useSharedValue(0);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const cell = (width - space.xs) / options.length;

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  useEffect(() => {
    cancelAnimation(thumb);
    thumb.set(reduce ? withTiming(index * cell, FADE) : withSpring(index * cell, FIRM));
  }, [thumb, index, cell, reduce]);

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: thumb.get() }] }));

  return (
    <View
      accessibilityRole="tablist"
      onLayout={onLayout}
      style={[styles.subNav, { backgroundColor: colors.raised }]}>
      {width > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            { width: cell, backgroundColor: colors.surface },
            slide,
          ]}
        />
      ) : null}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Press
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={styles.subNavItem}>
            <Text
              variant="label"
              color={selected ? 'text' : 'textMuted'}
              numberOfLines={1}
              style={selected ? { fontFamily: fonts.semibold } : { fontFamily: fonts.medium }}>
              {option.label}
            </Text>
            {option.dot ? <Dot /> : null}
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scene: { position: 'absolute', top: 0, left: 0, right: 0 },
  screenContent: { paddingHorizontal: space.lg, gap: space.md },
  page: { flexGrow: 1, gap: space.xl },
  pageHeading: { paddingHorizontal: space.lg, gap: space.sm },
  ground: {
    flexGrow: 1,
    paddingHorizontal: space.lg,
    paddingTop: space.xxl,
    gap: space.xxxl,
    borderTopLeftRadius: radius.card + space.sm,
    borderTopRightRadius: radius.card + space.sm,
  },
  card: { borderRadius: radius.card, padding: space.lg, gap: space.sm },
  button: {
    minHeight: 52,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    borderRadius: radius.control,
  },
  full: { alignSelf: 'stretch' },
  disabled: { opacity: 0.5 },
  chip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: space.md, paddingVertical: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  subNav: { flexDirection: 'row', padding: space.xs / 2, borderRadius: radius.control + space.xs / 2 },
  thumb: { position: 'absolute', top: space.xs / 2, bottom: space.xs / 2, left: space.xs / 2, borderRadius: radius.control },
  subNavItem: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingHorizontal: space.xs },
});
