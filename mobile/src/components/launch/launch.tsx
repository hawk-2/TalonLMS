import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

import { City } from '@/components/scene/city';
import { Sky } from '@/components/scene/sky';
import { DRIFT, FADE, HEAVY } from '@/theme/motion';
import { palette } from '@/theme/tokens';

export function Launch({ ready, onLayout, onFinish }: { ready: boolean; onLayout: () => void; onFinish: () => void }) {
  const [slow, setSlow] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [minute] = useState(() => { const now = new Date(); return now.getHours() * 60 + now.getMinutes(); });
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const offset = useSharedValue(0);
  const mark = useSharedValue(0);
  const takeoff = useSharedValue(0);
  const scene = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !imageReady) return;
    if (reduce) {
      opacity.set(withTiming(0, FADE));
    } else {
      mark.set(withSpring(12, HEAVY));
      takeoff.set(withDelay(300, withTiming(-112, { ...DRIFT, duration: 550 })));
      scene.set(withTiming(1, { ...DRIFT, duration: 800 }));
      opacity.set(withDelay(800, withTiming(0, { ...DRIFT, duration: 400 })));
    }
    const timer = setTimeout(onFinish, reduce ? 150 : 1200);
    return () => clearTimeout(timer);
  }, [ready, imageReady, reduce, mark, takeoff, scene, opacity, onFinish]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: mark.get() + takeoff.get() }] }));
  const dawn = useAnimatedStyle(() => ({ opacity: scene.get() }));
  // The city climbs while the sky stays put. Moving both would bare the top edge of the screen.
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - scene.get()) * 80 }] }));

  return (
    <Animated.View pointerEvents={ready ? 'none' : 'auto'} accessibilityElementsHidden={ready} importantForAccessibility={ready ? 'no-hide-descendants' : 'auto'} style={[styles.cover, fade]}>
      {!reduce && ready ? <Animated.View style={[styles.cover, dawn]}><Sky minute={minute} /><Animated.View style={[styles.city, rise]}><City minute={minute} offset={offset} width={width} height={Math.min(height * 0.35, 300)} /></Animated.View></Animated.View> : null}
      <Animated.View style={lift}>
        <Image onLoadEnd={() => { setImageReady(true); onLayout(); }} source={require('../../../assets/images/splash-icon.png')} style={styles.mark} />
      </Animated.View>
      {slow && !ready ? <Text accessibilityLiveRegion="polite" style={styles.message}>Still opening Talon.</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, backgroundColor: palette.dark.background, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 200, height: 200 },
  city: { position: 'absolute', bottom: 0 },
  message: { position: 'absolute', top: '65%', color: palette.dark.textMuted, fontSize: 16 },
});
