import { useEffect, useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { skyAt } from '@/data/sky';
import { DRIFT, FADE } from '@/theme/motion';
import { palette } from '@/theme/tokens';

import { mixHex, seeded } from './sky';

// Two skylines from the generator in mockups/results/flight.html, repeated side by side so they can slide forever.
const WORLD = 2600;
const BASE = 294;
const LEVELS = 4;

type Window = [across: number, down: number, on: number, off: number];
type Building = { x: number; w: number; h: number; windows: Window[] };
type Layer = { buildings: Building[]; tower?: Building; speed: number; alpha: number };

const rect = (x: number, y: number, w: number, h: number) =>
  `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`;

function generate(near: boolean): Building[] {
  const random = seeded(near ? 97 : 23);
  const out: Building[] = [];
  let x = -40;
  while (x < WORLD) {
    const w = (near ? 34 : 24) + random() * (near ? 46 : 34);
    const h = (near ? 46 : 110) + Math.pow(random(), 2) * (near ? 120 : 150);
    const windows: Window[] = [];
    for (let a = 7; a < w - 8; a += 9) {
      for (let b = 12; b < h - 6; b += 13) {
        if (random() < 0.5) windows.push([a, b, 960 + random() * 260, 1290 + random() * 260]);
      }
    }
    out.push({ x, w, h, windows });
    random(); // Unused, but it keeps every later building where it was.
    x += w + (random() > 0.8 ? 10 : 0);
  }
  return out;
}

function outline({ buildings, tower }: Layer, copies: number): string {
  let d = '';
  for (let copy = 0; copy < copies; copy++) {
    const shift = copy * WORLD;
    for (const b of buildings) d += rect(b.x + shift, BASE - b.h, b.w + 0.6, b.h);
    if (tower) {
      const c = tower.x + shift + tower.w * 0.5;
      const y = BASE - tower.h;
      d += rect(c - 7, y - 19, 14, 12);
      d += `M${(c - 8).toFixed(1)} ${(y - 19).toFixed(1)}L${c.toFixed(1)} ${(y - 26).toFixed(1)}L${(c + 8).toFixed(1)} ${(y - 19).toFixed(1)}z`;
      d += rect(c - 6, y - 8, 1.6, 8) + rect(c + 4.4, y - 8, 1.6, 8);
    }
  }
  return d;
}

const LAYERS: Layer[] = [false, true].map((near) => {
  const buildings = generate(near);
  // One water tower in the whole city, on a tall far roof, so even a wide window shows only a few.
  const tower = near
    ? undefined
    : buildings.filter((b) => b.x > 500 && b.x < 1000).reduce((tallest, b) => (b.h > tallest.h ? b : tallest));
  return { buildings, tower, speed: near ? 1 : 0.35, alpha: near ? 0.85 : 0.42 };
});

/** Windows are lit for a while after their switch-on time, and go dark again at their switch-off time. */
function litWindows(buildings: Building[], minute: number, copies: number): string[] {
  const out: string[] = Array.from({ length: LEVELS }, () => '');
  const time = minute < 480 ? minute + 1440 : minute;
  for (let copy = 0; copy < copies; copy++) {
    const shift = copy * WORLD;
    for (const b of buildings) {
      for (const [a, c, on, off] of b.windows) {
        const k = Math.min(1, (time - on) / 25) * Math.min(1, (off - time) / 40);
        if (k <= 0) continue;
        const level = Math.min(LEVELS - 1, Math.floor(k * LEVELS));
        out[level] += rect(b.x + shift + a, BASE - b.h + c, 3.4, 5);
      }
    }
  }
  return out;
}

type Props = {
  minute: number;
  /** How far the world has slid, in points. The near layer follows it in full, the far one at about a third. */
  offset: SharedValue<number>;
  width: number;
  height: number;
};

/** The city as two sliding skylines with lit windows. Decorative; screens put their own words over it. */
export function City({ minute, offset, width, height }: Props) {
  const reduce = useReducedMotion();
  const day = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const sky = useMemo(() => skyAt(day), [day]);
  const night = useSharedValue(sky.night);
  const scale = height / BASE;

  useEffect(() => {
    cancelAnimation(night);
    night.set(withTiming(sky.night, reduce ? FADE : DRIFT));
  }, [sky.night, reduce, night]);

  const glow = useAnimatedStyle(() => ({ opacity: night.get() }));
  const colors = [mixHex(sky.bottom, palette.dark.background, 0.62), palette.dark.background];

  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.root, { width, height }]}>
      {LAYERS.map((layer, i) => (
        <Skyline
          key={i}
          layer={layer}
          minute={day}
          scale={scale}
          width={width}
          offset={offset}
          color={colors[i]}
          glow={glow}
        />
      ))}
    </View>
  );
}

type SkylineProps = {
  layer: Layer;
  minute: number;
  scale: number;
  width: number;
  offset: SharedValue<number>;
  color: string;
  glow: AnimatedStyle<ViewStyle>;
};

function Skyline({ layer, minute, scale, width, offset, color, glow }: SkylineProps) {
  const one = WORLD * scale;
  // Enough copies to cover the width after sliding by the length of one, so an edge never shows.
  const copies = Math.max(2, Math.ceil(width / one) + 1);
  const span = one * copies;
  const viewBox = `0 0 ${WORLD * copies} ${BASE}`;
  const silhouette = useMemo(() => outline(layer, copies), [layer, copies]);
  const windows = useMemo(() => litWindows(layer.buildings, minute, copies), [layer, minute, copies]);
  const slide = useAnimatedStyle(() => {
    const moved = offset.get() * layer.speed;
    return { transform: [{ translateX: -(((moved % one) + one) % one) }] };
  });

  return (
    <Animated.View style={[styles.layer, { width: span }, slide]}>
      <Svg width={span} height={BASE * scale} viewBox={viewBox}>
        <Path d={silhouette} fill={color} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, glow]} pointerEvents="none">
        <Svg width={span} height={BASE * scale} viewBox={viewBox}>
          {windows.map((d, level) =>
            d ? (
              <Path
                key={level}
                d={d}
                fill={palette.dark.primary}
                fillOpacity={layer.alpha * ((level + 0.5) / LEVELS)}
              />
            ) : null,
          )}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  layer: { position: 'absolute', left: 0, bottom: 0, height: '100%' },
});
