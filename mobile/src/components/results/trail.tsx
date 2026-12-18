import { useId, useMemo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { palette } from '@/theme/tokens';

import { sample, smooth, type FlightPath } from './flight-path';

export const WORLD_TRAVEL = 1150;
export const HAWK_SIZE = 132;
export const TRAIL_FADE_END = 0.23;
const TAIL = 40.5 * HAWK_SIZE / 140;
const BANK = 0.2;
const WEB = Platform.OS === 'web';
const colors = palette.dark;
const AnimatedGroup = Animated.createAnimatedComponent(G);

export function flightY(altitude: number, height: number) {
  'worklet';
  return height * (0.73 - altitude * 0.46);
}

function tailX(pitch: number) {
  'worklet';
  return -TAIL * Math.cos(pitch - BANK);
}

function tailY(pitch: number) {
  return -TAIL * Math.sin(pitch - BANK);
}

type Point = { x: number; y: number };

function curve(points: Point[]) {
  const first = points[0];
  const n = (value: number) => value.toFixed(2);
  let d = `M${n(first.x)} ${n(first.y)}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const before = points[Math.max(0, i - 2)];
    const after = points[Math.min(points.length - 1, i + 1)];
    d += `C${n(a.x + (b.x - before.x) / 6)} ${n(a.y + (b.y - before.y) / 6)} `
      + `${n(b.x - (after.x - a.x) / 6)} ${n(b.y - (after.y - a.y) / 6)} ${n(b.x)} ${n(b.y)}`;
  }
  return d;
}

export function Trail({
  path,
  p,
  dawn,
  width,
  height,
  hawkX,
}: {
  path: FlightPath;
  p: SharedValue<number>;
  dawn: SharedValue<number>;
  width: number;
  height: number;
  hawkX: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const edge = hawkX + tailX(0);
  const { d, rings } = useMemo(() => {
    const at = (progress: number) => {
      const pitch = sample(path.pitches, progress);
      return {
        x: hawkX + tailX(pitch) + WORLD_TRAVEL * progress,
        y: flightY(sample(path.altitudes, progress), height) + tailY(pitch),
      };
    };
    const points = path.altitudes.map((_, i) => at(i / (path.altitudes.length - 1)));
    return { d: curve(points), rings: path.unlocks.map(at) };
  }, [path, height, hawkX]);

  // The mask follows the tip of the tail. The path moves independently beneath it.
  const maskShift = useAnimatedStyle(() => ({
    opacity: 1 - smooth(dawn.get() / TRAIL_FADE_END),
    transform: [{ translateX: tailX(sample(path.pitches, p.get())) - tailX(0) }],
  }));
  const slide = useAnimatedProps<{ matrix?: number[]; transform?: { translateX: number }[] }>(() => {
    const progress = p.get();
    const dx = -WORLD_TRAVEL * progress - tailX(sample(path.pitches, progress)) + tailX(0);
    return WEB ? { transform: [{ translateX: dx }] } : { matrix: [1, 0, 0, 1, dx, 0] };
  });

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, maskShift]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`${id}fade`} x1="0%" x2="100%" y1="0%" y2="0%">
            <Stop offset="0" stopColor={colors.text} stopOpacity={0} />
            <Stop offset="0.22" stopColor={colors.text} stopOpacity={0.3} />
            <Stop offset="1" stopColor={colors.text} stopOpacity={1} />
          </LinearGradient>
          <Mask id={id} x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse" maskType="alpha">
            <Rect width={Math.max(0, edge + 1.5)} height={height} fill={`url(#${id}fade)`} />
          </Mask>
        </Defs>
        <G mask={`url(#${id})`}>
          <AnimatedGroup animatedProps={slide}>
            <Path d={d} fill="none" stroke={colors.primary} strokeWidth={3} strokeLinecap="round" />
            {rings.map((ring, i) => (
              <Circle key={i} cx={ring.x} cy={ring.y} r={6} fill="none" stroke={colors.ember} strokeWidth={2} />
            ))}
          </AnimatedGroup>
        </G>
      </Svg>
    </Animated.View>
  );
}
