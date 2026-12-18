import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { veilFor } from '@/data/sky';

import { City } from './city';
import { Sky } from './sky';
import { FADE, HEAVY } from '@/theme/motion';
import { palette } from '@/theme/tokens';

type BackdropValue = { veil: SharedValue<number>; shift: SharedValue<number>; discs: SharedValue<number> };

const BackdropKey = createContext<BackdropValue | null>(null);

export function BackdropProvider({ children }: { children: ReactNode }) {
  const veil = useSharedValue(0);
  const shift = useSharedValue(0);
  const discs = useSharedValue(1);
  const value = useMemo(() => ({ veil, shift, discs }), [veil, shift, discs]);
  return <BackdropKey.Provider value={value}>{children}</BackdropKey.Provider>;
}

type Setting = {
  /** 0 to 1. How dark the scene is under the screen's content. */
  veil: number;
  /** Points the world slides sideways. A tab sets it from its index. */
  shift: number;
  /** Shows the sun or moon. Off where the page's own content would cross it. */
  discs: boolean;
};

/** A screen calls this to dim the scene behind it and to slide it as a tab changes. */
export function useBackdrop({ veil, shift, discs }: Setting) {
  const reduce = useReducedMotion();
  const backdrop = useContext(BackdropKey);

  useEffect(() => {
    if (!backdrop) return;
    cancelAnimation(backdrop.veil);
    backdrop.veil.set(withTiming(veil, FADE));
    cancelAnimation(backdrop.discs);
    backdrop.discs.set(withTiming(discs ? 1 : 0, FADE));
    cancelAnimation(backdrop.shift);
    backdrop.shift.set(reduce ? withTiming(shift, FADE) : withSpring(shift, HEAVY));
  }, [backdrop, veil, shift, discs, reduce]);
}

const minutesNow = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

/** The sky for the real clock with the city along the bottom. Rendered once, behind the tabs. */
export function Backdrop() {
  const { width, height } = useWindowDimensions();
  const provided = useContext(BackdropKey);
  const ownVeil = useSharedValue(0);
  const ownShift = useSharedValue(0);
  const veil = provided ? provided.veil : ownVeil;
  const shift = provided ? provided.shift : ownShift;
  const [minute, setMinute] = useState(minutesNow);
  const cityHeight = Math.round(height / 3);

  useEffect(() => {
    const timer = setInterval(() => setMinute(minutesNow()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const daylight = veilFor(minute);
  // Under a strong veil the sun turns brown, so a bright day goes without it.
  const ownDiscs = useSharedValue(1);
  const shownDiscs = provided ? provided.discs : ownDiscs;
  const discs = useDerivedValue(() => shownDiscs.get() * Math.max(0, 1 - daylight / 0.35));
  const dim = useAnimatedStyle(() => ({ opacity: Math.max(daylight, veil.get()) }));

  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={styles.root}>
      <View style={StyleSheet.absoluteFill}>
        <Sky minute={minute} discs={discs} style={StyleSheet.absoluteFill} />
      </View>
      <View style={[styles.city, { width, height: cityHeight }]}>
        <City minute={minute} offset={shift} width={width} height={cityHeight} />
      </View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: palette.dark.background }, dim]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: palette.dark.background, overflow: 'hidden' },
  city: { position: 'absolute', bottom: 0, left: 0 },
});
