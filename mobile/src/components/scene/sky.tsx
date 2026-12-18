import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { skyAt, type Sky as SkyColors } from '@/data/sky';
import { DRIFT, FADE } from '@/theme/motion';
import { palette } from '@/theme/tokens';

// The sky is drawn in a 100 by 100 box that stretches to fit, as in mockups/results/flight.html.
const BOX = 100;
const HORIZON = 92;

type Props = {
  /** Minutes after local midnight. */
  minute: number;
  style?: StyleProp<ViewStyle>;
  /** How visible the sun or moon is, 0 to 1. Always shown without it. */
  discs?: SharedValue<number>;
};

/** Blends two hex colors. Anything that is not a hex color comes back unchanged. */
export function mixHex(from: string, to: string, amount: number): string {
  const read = (hex: string) => {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
    if (!match) return null;
    const full = match[1].length === 3 ? match[1].split('').map((c) => c + c).join('') : match[1];
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const a = read(from);
  const b = read(to);
  if (!a || !b) return from;
  const channel = (i: number) => Math.round(a[i] + (b[i] - a[i]) * amount).toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

const sameColors = (a: SkyColors, b: SkyColors) =>
  a.top === b.top && a.middle === b.middle && a.bottom === b.bottom;

/** The mockup's random generator, so the stars land where they do in the design. */
export function seeded(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

// Stars are drawn in points and cropped to fit, so they stay round and small on any screen.
const STAR_WIDTH = 430;
const STAR_HEIGHT = 932;

function starPaths(): [string, string] {
  const random = seeded(41);
  const faint: string[] = [];
  const clear: string[] = [];
  for (let i = 0; i < 130; i++) {
    const x = random() * STAR_WIDTH;
    const y = Math.pow(random(), 1.4) * 0.7 * STAR_HEIGHT;
    const r = 0.4 + random() * 1.1;
    const alpha = 0.35 + random() * 0.65;
    (alpha > 0.675 ? clear : faint).push(
      `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`,
    );
  }
  return [faint.join(''), clear.join('')];
}

const [FAINT_STARS, CLEAR_STARS] = starPaths();

/** The sky behind everything, following the clock. Crossfades when the minute changes. */
export function Sky({ minute, style, discs }: Props) {
  const reduce = useReducedMotion();
  const day = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const next = useMemo(() => skyAt(day), [day]);
  const [current, setCurrent] = useState<SkyColors>(next);
  const [incoming, setIncoming] = useState<SkyColors | null>(null);
  const latest = useRef(next);
  const fade = useSharedValue(0);
  const night = useSharedValue(next.night);

  const settle = useCallback(() => {
    setCurrent(latest.current);
    setIncoming(null);
  }, []);

  useEffect(() => {
    latest.current = next;
    cancelAnimation(night);
    night.set(withTiming(next.night, reduce ? FADE : DRIFT));
    if (!sameColors(next, current)) {
      const timer = setTimeout(() => setIncoming(next), 0);
      return () => clearTimeout(timer);
    }
  }, [next, current, reduce, night]);

  // The new sky rises over the old one; once it covers it, the old one is swapped underneath.
  useEffect(() => {
    if (!incoming) {
      fade.set(0);
      return;
    }
    cancelAnimation(fade);
    fade.set(withTiming(1, reduce ? FADE : DRIFT, (done) => {
      'worklet';
      if (done) runOnJS(settle)();
    }));
  }, [incoming, reduce, fade, settle]);

  const cover = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const dim = useAnimatedStyle(() => ({ opacity: night.get() * 0.45 }));
  const bright = useAnimatedStyle(() => ({ opacity: night.get() * 0.95 }));

  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.fill, style]}>
      <View style={styles.fill}>
        <SkyLayer sky={current} discs={discs} />
      </View>
      <Animated.View style={[styles.fill, cover]}>
        <SkyLayer sky={incoming ?? current} discs={discs} />
      </Animated.View>
      <Animated.View style={[styles.fill, dim]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox={`0 0 ${STAR_WIDTH} ${STAR_HEIGHT}`} preserveAspectRatio="xMidYMin slice">
          <Path d={FAINT_STARS} fill={palette.dark.text} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.fill, bright]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox={`0 0 ${STAR_WIDTH} ${STAR_HEIGHT}`} preserveAspectRatio="xMidYMin slice">
          <Path d={CLEAR_STARS} fill={palette.dark.text} />
        </Svg>
      </Animated.View>
    </View>
  );
}

function SkyLayer({ sky, discs }: { sky: SkyColors; discs?: SharedValue<number> }) {
  const shown = useAnimatedStyle(() => ({ opacity: discs ? discs.get() : 1 }));
  const id = useId().replace(/:/g, '');
  const sunY = sky.sun === null ? null : HORIZON - sky.sun * 68;
  const moonY = sky.moon === null ? null : HORIZON - sky.moon * 84;
  return (
    <View style={styles.fill}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${BOX} ${BOX}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2={HORIZON / BOX}>
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="0.45" stopColor={sky.middle} />
            <Stop offset="1" stopColor={sky.bottom} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={BOX} height={BOX} fill={`url(#${id})`} />
      </Svg>
      <Animated.View style={[styles.fill, shown]}>
      {sunY !== null ? (
        <View style={[styles.disc, { top: `${sunY}%` }]}>
          <Svg width={DISC} height={DISC} viewBox="0 0 100 100">
            <Circle cx={50} cy={50} r={50} fill={palette.dark.primary} fillOpacity={0.96} />
          </Svg>
        </View>
      ) : null}
      {moonY !== null ? (
        <View style={[styles.disc, { top: `${moonY}%`, opacity: sky.night }]}>
          <Svg width={DISC} height={DISC} viewBox="0 0 100 100">
            <Path d="M62 14A38 38 0 1 0 88 62A32 32 0 0 1 62 14Z" fill={palette.dark.text} />
          </Svg>
        </View>
      ) : null}
      </Animated.View>
    </View>
  );
}

const DISC = 64;

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  disc: { position: 'absolute', left: '78%', width: DISC, height: DISC, marginLeft: -DISC / 2, marginTop: -DISC / 2 },
});


type GradientColors = Pick<SkyColors, 'top' | 'middle' | 'bottom'>;

/** A sky gradient without stars or celestial art. */
export function SkyGradient({ sky }: { sky: GradientColors }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${BOX} ${BOX}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2={HORIZON / BOX}>
          <Stop offset="0" stopColor={sky.top} />
          <Stop offset="0.45" stopColor={sky.middle} />
          <Stop offset="1" stopColor={sky.bottom} />
        </LinearGradient>
      </Defs>
      <Rect width={BOX} height={BOX} fill={`url(#${id})`} />
    </Svg>
  );
}

export function SkyStars() {
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${STAR_WIDTH} ${STAR_HEIGHT}`} preserveAspectRatio="xMidYMin slice">
      <Path d={FAINT_STARS} fill={palette.dark.text} opacity={0.45} />
      <Path d={CLEAR_STARS} fill={palette.dark.text} opacity={0.95} />
    </Svg>
  );
}
