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

import { BASE, LAYERS, LEVELS, WORLD, litWindows, mixHex, outline, type Layer } from '@/data/scene-shapes';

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
