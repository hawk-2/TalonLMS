import { useCallback, useEffect, useRef, type ElementRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { thud, tick } from '@/components/haptics';
import { FIRM } from '@/theme/motion';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from '../text';

// The fill is a timer, so it keeps its length under Reduce Motion.
const HOLD_MS = 800;
const FILL = { duration: HOLD_MS, easing: Easing.linear };

type Props = {
  label: string;
  onComplete: () => void;
  /** Tells a screen reader what holding does. */
  hint?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
};

/** Press and hold to finish. Let go early and it springs back. */
export function HoldButton({ label, onComplete, hint, style, disabled }: Props) {
  const colors = useColors();
  const fill = useSharedValue(0);
  const finished = useRef(false);
  const pressable = useRef<ElementRef<typeof Pressable>>(null);

  const complete = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    thud();
    onComplete();
  }, [onComplete]);

  const quarter = useCallback(() => tick(), []);

  const begin = useCallback(() => {
    finished.current = false;
    cancelAnimation(fill);
    fill.set(withTiming(1, FILL));
  }, [fill]);

  const end = useCallback(() => {
    cancelAnimation(fill);
    fill.set(finished.current ? withDelay(260, withSpring(0, FIRM)) : withSpring(0, FIRM));
  }, [fill]);

  useAnimatedReaction(
    () => Math.floor(fill.get() * 4),
    (now, before) => {
      if (before !== null && now !== before && now > 0 && now < 4) runOnJS(quarter)();
    },
    [quarter],
  );

  useAnimatedReaction(
    () => fill.get() >= 1,
    (full) => {
      if (full) runOnJS(complete)();
    },
    [complete],
  );

  // Enter and the space bar on the web build give no press in and press out, so they are heard directly.
  useEffect(() => {
    if (Platform.OS !== 'web' || disabled) return;
    const element = pressable.current as unknown as HTMLElement | null;
    if (!element) return;
    const down = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      begin();
    };
    const up = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      end();
    };
    element.addEventListener('keydown', down);
    element.addEventListener('keyup', up);
    return () => {
      element.removeEventListener('keydown', down);
      element.removeEventListener('keyup', up);
    };
  }, [begin, end, disabled]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: `${(fill.get() - 1) * 100}%` }],
  }));

  return (
    <Pressable
      ref={pressable}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate' && !disabled) {
          finished.current = true;
          thud();
          onComplete();
        }
      }}
      disabled={disabled}
      onPressIn={begin}
      onPressOut={end}
      style={[styles.button, { backgroundColor: colors.raised, borderColor: disabled ? colors.divider : colors.primary }, style]}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.fill,
          { backgroundColor: colors.primary },
          animated,
        ]}
      />
      <Text variant="item" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    minWidth: 44,
    borderRadius: radius.control,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1.5,
  },
  // A thin wash of sun, so the label stays readable while it fills.
  fill: { opacity: 0.3, borderRadius: radius.control },
});
