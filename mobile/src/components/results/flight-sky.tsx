import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { SkyGradient, SkyStars } from '@/components/scene/sky';
import { MINUTES_PER_DAY, SKY_STOPS, SUNRISE_MINUTE, SUNSET_MINUTE } from '@/data/sky';
import { palette } from '@/theme/tokens';

import { unit } from './flight-path';

type Stop = (typeof SKY_STOPS)[number];

const STOPS = [0, MINUTES_PER_DAY].flatMap((offset) =>
  SKY_STOPS.map((stop) => ({ ...stop, minute: stop.minute + offset })),
);
const DAY_LENGTH = SUNSET_MINUTE - SUNRISE_MINUTE;
const DARK_LENGTH = MINUTES_PER_DAY - DAY_LENGTH;
const colors = palette.dark;

function localMinute(value: number) {
  'worklet';
  return value % MINUTES_PER_DAY;
}

export function useNightLight(minute: SharedValue<number>) {
  return useDerivedValue(() => {
    const m = localMinute(minute.get());
    const afterSunset = (m - SUNSET_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    return afterSunset < DARK_LENGTH ? unit(Math.min(afterSunset, DARK_LENGTH - afterSunset) / 90) : 0;
  });
}

function GradientLayer({
  stop,
  previous,
  next,
  minute,
}: {
  stop: Stop;
  previous?: Stop;
  next?: Stop;
  minute: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const now = minute.get();
    if (next && now >= next.minute) return { opacity: 0 };
    return { opacity: previous ? unit((now - previous.minute) / (stop.minute - previous.minute)) : 1 };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <SkyGradient sky={stop.sky} />
    </Animated.View>
  );
}

export function FlightSky({
  minute,
  night,
  width,
  height,
  start,
  end,
}: {
  minute: SharedValue<number>;
  night: SharedValue<number>;
  width: number;
  height: number;
  start: number;
  end: number;
}) {
  const firstStop = Math.max(0, STOPS.findLastIndex((stop) => stop.minute <= start));
  const lastStop = STOPS.findIndex((stop) => stop.minute >= end);
  const stops = STOPS.slice(firstStop, lastStop < 0 ? undefined : lastStop + 1);
  const stars = useAnimatedStyle(() => ({ opacity: night.get() }));
  const sun = useAnimatedStyle(() => {
    const m = localMinute(minute.get());
    const t = unit((m - SUNRISE_MINUTE) / DAY_LENGTH);
    return {
      opacity: unit(Math.min(m - SUNRISE_MINUTE, SUNSET_MINUTE - m) / 14),
      transform: [
        { translateX: width * (0.47 + t * 0.32) },
        { translateY: height * (0.92 - Math.sin(t * Math.PI) * 0.84) },
      ],
    };
  });
  const moon = useAnimatedStyle(() => {
    const afterSunset = (localMinute(minute.get()) - SUNSET_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const t = unit(afterSunset / DARK_LENGTH);
    return {
      opacity: night.get(),
      transform: [
        { translateX: width * (0.8 - t * 0.56) },
        { translateY: height * (0.92 - Math.sin(t * Math.PI) * 0.69) },
      ],
    };
  });

  return (
    <View
      pointerEvents="none"
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      {stops.map((stop, i) => (
        <GradientLayer
          key={stop.minute}
          stop={stop}
          previous={stops[i - 1]}
          next={stops[i + 1]}
          minute={minute}
        />
      ))}
      <Animated.View style={[StyleSheet.absoluteFill, stars]}>
        <SkyStars />
      </Animated.View>
      <Animated.View style={[styles.sun, sun]}>
        <Svg width={76} height={76} viewBox="0 0 76 76">
          <Circle cx={38} cy={38} r={38} fill={colors.primary} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.moon, moon]}>
        <Svg width={56} height={56} viewBox="0 0 100 100">
          <Path d="M62 14A38 38 0 1 0 88 62A32 32 0 0 1 62 14Z" fill={colors.text} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sun: { position: 'absolute', top: -38, left: -38 },
  moon: { position: 'absolute', top: -28, left: -28 },
});
