import { useEffect, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { tap } from '@/components/haptics';
import { FADE, FIRM } from '@/theme/motion';
import { palette, radius } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
};

/** A Pressable that sinks a little while pressed. */
export function Press({
  children,
  style,
  haptic,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: Props) {
  const reduce = useReducedMotion();
  const held = useSharedValue(0);

  // A press that ends because the control became disabled has no onPressOut.
  useEffect(() => {
    if (disabled) held.set(0);
  }, [disabled, held]);

  const animated = useAnimatedStyle(() => {
    const h = reduce ? 0 : held.get();
    return { transform: [{ translateY: 2 * h }, { scale: 1 - 0.03 * h }] };
  });
  const shade = useAnimatedStyle(() => ({ opacity: 0.14 * held.get() }));

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      style={[style, animated]}
      onPressIn={(event) => {
        cancelAnimation(held);
        held.set(reduce ? withTiming(1, FADE) : withSpring(1, FIRM));
        if (haptic) tap();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        cancelAnimation(held);
        held.set(withSpring(0, FIRM));
        onPressOut?.(event);
      }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade, shade]} />
      {children}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: palette.dark.background, borderRadius: radius.control },
});
