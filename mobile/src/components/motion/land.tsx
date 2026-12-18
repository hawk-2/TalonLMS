import { useCallback, createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { FADE, HEAVY, STAGGER } from '@/theme/motion';

const DISTANCE = 56;

export type LandFrom = 'below' | 'left' | 'right';

type Group = { trigger: SharedValue<number> };

/** A screen groups its Land children with LandGroup; a Land outside one plays on its own. */
export const LandKey = createContext<Group | null>(null);

type Props = {
  order: number;
  from?: LandFrom;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Land({ order, from = 'below', children, style }: Props) {
  const group = useContext(LandKey);
  const reduce = useReducedMotion();
  const progress = useSharedValue(0);
  const own = useSharedValue(0);
  const trigger = group ? group.trigger : own;

  useEffect(() => {
    progress.set(withDelay(reduce ? 0 : order * STAGGER, reduce ? withTiming(1, FADE) : withSpring(1, HEAVY)));
    return () => cancelAnimation(progress);
  }, [progress, order, reduce]);

  useAnimatedReaction(
    () => trigger.get(),
    (now, before) => {
      if (before === null || now === before) return;
      cancelAnimation(progress);
      progress.set(0);
      progress.set(
        withDelay(
          reduce ? 0 : order * STAGGER,
          reduce ? withTiming(1, FADE) : withSpring(1, HEAVY),
        ),
      );
    },
    [order, reduce],
  );

  const animated = useAnimatedStyle(() => {
    const p = progress.get();
    const move = reduce ? 0 : (1 - p) * DISTANCE;
    return {
      opacity: p,
      transform: [
        { translateX: from === 'left' ? -move : from === 'right' ? move : 0 },
        { translateY: from === 'below' ? move : 0 },
        { scale: reduce ? 1 : 0.96 + 0.04 * p },
      ],
    };
  });

  return (
    <Animated.View style={[style, animated]} collapsable={false}>
      {children}
    </Animated.View>
  );
}

/** Replays its Land children each time the route gains focus, without remounting them. */
export function LandGroup({ children }: { children: ReactNode }) {
  const trigger = useSharedValue(0);
  const firstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      trigger.set((n) => n + 1);
    }, [trigger]),
  );

  return <LandKey.Provider value={{ trigger }}>{children}</LandKey.Provider>;
}
