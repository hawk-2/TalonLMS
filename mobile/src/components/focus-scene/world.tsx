import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { City } from '@/components/scene/city';
import { Hawk } from '@/components/scene/hawk';
import { Sky } from '@/components/scene/sky';
import { veilFor } from '@/data/sky';
import { DRIFT, DROP, HEAVY } from '@/theme/motion';
import { palette } from '@/theme/tokens';

export type FocusMode = 'focus' | 'paused' | 'unlocked' | 'done';

const CITY_SPEED = 26; // points per second
const FAR = 1_000_000; // the skyline wraps on its own, so one long run never repeats a seam
const BEAT = { duration: 260, easing: Easing.inOut(Easing.quad) };
const GLIDE = { duration: 2300, easing: Easing.inOut(Easing.quad) };

const minuteNow = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

type Props = {
  /** The top of the hawk, in points from the top of the screen. */
  height: SharedValue<number>;
  dim: SharedValue<number>;
  mode: FocusMode;
  hawkSize: number;
};

/** The student's hawk over the city. It climbs with focused time, drops on an unlock and rests on a pause. */
export function World({ height, dim, mode, hawkSize }: Props) {
  const { width, height: screenHeight } = useWindowDimensions();
  const [minute, setMinute] = useState(minuteNow);
  const reduce = useReducedMotion();
  const offset = useSharedValue(0);
  const flap = useSharedValue(1);
  const pitch = useSharedValue(0);
  const bob = useSharedValue(0);
  const hidden = useSharedValue(0);

  useEffect(() => {
    const timer = setInterval(() => setMinute(minuteNow()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    cancelAnimation(offset);
    const from = offset.get();
    if (reduce) return;
    if (mode === 'paused') offset.set(withTiming(from + CITY_SPEED * 0.8, { duration: 1600, easing: Easing.out(Easing.quad) }));
    else offset.set(withTiming(from + FAR, { duration: (FAR / CITY_SPEED) * 1000, easing: Easing.linear }));
    return () => cancelAnimation(offset);
  }, [mode, reduce, offset]);

  useEffect(() => {
    [flap, pitch, bob].forEach((value) => cancelAnimation(value));
    if (reduce) {
      flap.set(1);
      pitch.set(0);
      bob.set(0);
      return;
    }
    if (mode === 'paused') {
      flap.set(withTiming(0.82, DRIFT));
      pitch.set(withSequence(withTiming(-0.22, { duration: 420 }), withSpring(0.04, HEAVY)));
      bob.set(withTiming(0, DRIFT));
      return;
    }
    if (mode === 'unlocked') {
      // Head down for the drop, then level.
      flap.set(withSequence(withTiming(0.8, { duration: 140 }), withSpring(1, DROP)));
      pitch.set(withSequence(withTiming(0.5, { duration: 220 }), withSpring(0.06, HEAVY)));
      bob.set(withRepeat(withSequence(withTiming(4, GLIDE), withTiming(-4, GLIDE)), -1));
      return;
    }
    if (mode === 'done') {
      const beat = withSequence(withTiming(0.8, BEAT), withTiming(1.06, BEAT));
      flap.set(withRepeat(beat, 6));
      pitch.set(withTiming(-0.4, { duration: 900 }));
      return;
    }
    // Three strong beats that lift the bird, then a long glide that breathes.
    const beat = () => withSequence(withTiming(0.8, BEAT), withTiming(1.06, BEAT));
    const breath = () => withSequence(withTiming(0.96, GLIDE), withTiming(1.02, GLIDE));
    flap.set(withRepeat(withSequence(beat(), beat(), beat(), breath()), -1));
    const lift = { duration: BEAT.duration * 6, easing: Easing.inOut(Easing.quad) };
    const settle = { duration: GLIDE.duration * 2, easing: Easing.inOut(Easing.quad) };
    pitch.set(withRepeat(withSequence(withTiming(-0.16, lift), withTiming(0.03, settle)), -1));
    bob.set(withRepeat(withSequence(withTiming(-9, lift), withTiming(9, settle)), -1));
    return () => [flap, pitch, bob].forEach((value) => cancelAnimation(value));
  }, [mode, reduce, flap, pitch, bob]);

  const bird = useAnimatedStyle(() => ({ transform: [{ translateY: height.get() + bob.get() }] }));
  const veil = useAnimatedStyle(() => ({ opacity: dim.get() }));
  const cityHeight = Math.round(screenHeight / 3);

  return (
    <View
      pointerEvents="none"
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={styles.world}>
      {/* No moon or sun here: the clock stands where they would be. */}
      <Sky minute={minute} discs={hidden} style={StyleSheet.absoluteFill} />
      <View style={[styles.city, { height: cityHeight, width }]}>
        <City minute={minute} offset={offset} width={width} height={cityHeight} />
      </View>
      <View style={[StyleSheet.absoluteFill, styles.veil, { opacity: veilFor(minute) }]} />
      <Animated.View style={[styles.bird, { left: (width - hawkSize) / 2 }, bird]}>
        <Hawk
          size={hawkSize}
          color={palette.dark.text}
          underColor={palette.dark.textMuted}
          tailColor={palette.dark.ember}
          flap={flap}
          pitch={pitch}
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, veil]} />
    </View>
  );
}

const styles = StyleSheet.create({
  world: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  city: { position: 'absolute', bottom: 0 },
  bird: { position: 'absolute', top: 0 },
  veil: { backgroundColor: palette.dark.background },
});
