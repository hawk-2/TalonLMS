import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { City } from '@/components/scene/city';
import { Hawk } from '@/components/scene/hawk';
import { Text } from '@/components/text';
import type { LeaderboardRow } from '@/data/focus-types';
import type { Night } from '@/data/night';
import { PREVIEW } from '@/data/preview';
import { palette, space } from '@/theme/tokens';

import { Dawn, dawnLayout } from './dawn';
import { DAWN_START, flightPath, sample, smooth, type FlightPath } from './flight-path';
import { FlightSky, useNightLight } from './flight-sky';
import { Scrubber } from './scrubber';
import { flightY, HAWK_SIZE, Trail, TRAIL_FADE_END, WORLD_TRAVEL } from './trail';

const colors = palette.dark;
const NIGHT_MS = 11_500;
const DAWN_MS = 2_800;
const DAWN_EASE = Easing.inOut(Easing.quad);

/** Plays from here to the end: the night at a steady pace, then the slower dawn. */
function play(from: number) {
  'worklet';
  const dawn = withTiming(1, { duration: DAWN_MS * Math.min(1, (1 - from) / (1 - DAWN_START)), easing: DAWN_EASE });
  if (from >= DAWN_START) return dawn;
  return withSequence(
    withTiming(DAWN_START, { duration: NIGHT_MS * (1 - from / DAWN_START), easing: Easing.linear }),
    dawn,
  );
}
const UNLOCK = 'You unlocked your phone';

function clockText(step: number): string {
  const minute = step * 5 % 1440;
  const hour = Math.floor(minute / 60);
  return `${hour % 12 || 12}:${String(minute % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

function useCaption(p: SharedValue<number>, minute: SharedValue<number>, captions: FlightPath['captions'], initialStep: number, reduce: boolean) {
  const [caption, setCaption] = useState({
    step: initialStep,
    status: captions[0]?.text ?? '',
    dawn: reduce,
    complete: reduce,
  });

  useAnimatedReaction(
    () => {
      const progress = p.get();
      const leg = captions.find((item) => progress < item.to) ?? captions[captions.length - 1];
      const unlocked = leg?.unlocks.some((at) => progress >= at - 0.008 && progress < at + 0.018);
      return {
        step: Math.round(minute.get() / 5),
        status: unlocked ? UNLOCK : leg?.text ?? '',
        dawn: progress >= 0.968,
        complete: progress >= 1,
      };
    },
    (next, previous) => {
      if (
        next.step !== previous?.step ||
        next.status !== previous.status ||
        next.dawn !== previous.dawn ||
        next.complete !== previous.complete
      ) {
        scheduleOnRN(setCaption, next);
      }
    },
  );

  return { ...caption, clock: clockText(caption.step) };
}

export function Flight({ night, rows, top }: { night: Night; rows: readonly LeaderboardRow[]; top: number }) {
  const { width, height, fontScale } = useWindowDimensions();
  const sceneHeight = Math.max(1, Math.min(780, height - 128));
  const reduce = useReducedMotion();
  const path = useMemo(() => flightPath(night, PREVIEW), [night]);
  const { minutes, altitudes, pitches, captions } = path;
  const p = useSharedValue(reduce ? 1 : 0);
  const minute = useDerivedValue(() => sample(minutes, p.get()));
  const skyMinute = useDerivedValue(() => reduce ? minutes[minutes.length - 1] : minute.get());
  const nightLight = useNightLight(skyMinute);
  const dawn = useDerivedValue(() => smooth((p.get() - DAWN_START) / (1 - DAWN_START)));
  const formation = useDerivedValue(() => smooth((dawn.get() - TRAIL_FADE_END) / (1 - TRAIL_FADE_END)));
  const offset = useDerivedValue(() => reduce ? 0 : p.get() * WORLD_TRAVEL);
  const caption = useCaption(p, minute, captions, Math.round(minutes[0] / 5), reduce);
  const { birds, me } = dawnLayout(rows, width, sceneHeight, top, fontScale);
  const hawkX = width * 0.43;
  const dawnX = me?.x ?? width * 0.54;
  const dawnY = me?.y ?? sceneHeight * 0.45;

  useEffect(() => {
    if (reduce) {
      p.set(1);
    } else {
      p.set(withDelay(400, play(0)));
    }
    return () => cancelAnimation(p);
  }, [p, reduce]);

  const flap = useDerivedValue(() => {
    const progress = p.get();
    const effort = Math.max(0, Math.min(1, -sample(pitches, progress) * 8));
    return reduce ? 1 : 1 + Math.sin(progress * 136) * (0.035 + 0.25 * effort) * (1 - dawn.get());
  });
  const pitch = useDerivedValue(() => reduce ? 0 : sample(pitches, p.get()) * (1 - formation.get()));
  const hawk = useAnimatedStyle(() => {
    const t = reduce ? 1 : formation.get();
    const y = flightY(sample(altitudes, p.get()), sceneHeight);
    return {
      transform: [
        { translateX: hawkX + (dawnX - hawkX) * t - HAWK_SIZE / 2 },
        { translateY: y + (dawnY - y) * t - HAWK_SIZE / 2 },
        { scale: 1 - 0.23 * t },
      ],
    };
  });
  const eveningHawk = useAnimatedStyle(() => ({ opacity: nightLight.get() * (1 - dawn.get()) }));
  const cityLights = useAnimatedStyle(() => ({ opacity: nightLight.get() }));
  const captionStyle = useAnimatedStyle(() => ({ opacity: 1 - smooth(dawn.get() * 2) }));

  return (
    <View>
      <View style={[styles.scene, { height: sceneHeight }]}>
        <FlightSky
          minute={skyMinute}
          night={nightLight}
          width={width}
          height={sceneHeight}
          start={minutes[0]}
          end={minutes[minutes.length - 1]}
        />
        <View pointerEvents="none" style={styles.city}>
          <City minute={480} offset={offset} width={width} height={sceneHeight * 0.28} />
          <Animated.View style={[StyleSheet.absoluteFill, cityLights]}>
            <City minute={1230} offset={offset} width={width} height={sceneHeight * 0.28} />
          </Animated.View>
        </View>
        {!reduce ? <Trail path={path} p={p} dawn={dawn} width={width} height={sceneHeight} hawkX={hawkX} /> : null}
        <Animated.View pointerEvents="none" style={[styles.hawk, hawk]}>
          <Hawk
            size={HAWK_SIZE}
            color={colors.raised}
            underColor={colors.outline}
            tailColor={colors.ember}
            flap={flap}
            pitch={pitch}
          />
          <Animated.View style={[StyleSheet.absoluteFill, eveningHawk]}>
            <Hawk
              size={HAWK_SIZE}
              color={colors.text}
              underColor={colors.textMuted}
              tailColor={colors.ember}
              flap={flap}
              pitch={pitch}
            />
          </Animated.View>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          aria-hidden={caption.dawn}
          importantForAccessibility={caption.dawn ? 'no-hide-descendants' : 'auto'}
          style={[styles.caption, { top }, captionStyle]}>
          <Text variant="hero" accessibilityRole="header" style={styles.clock}>{caption.clock}</Text>
          <Text variant="item" numberOfLines={2} style={styles.status}>{caption.status}</Text>
        </Animated.View>
        <Dawn
          birds={birds}
          me={me}
          count={rows.length}
          minutes={night.minutes}
          progress={dawn}
          height={sceneHeight}
          top={top}
          visible={caption.dawn}
          reduce={reduce}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip to dawn"
          accessibilityState={{ disabled: caption.complete }}
          disabled={caption.complete}
          onPress={() => {
            cancelAnimation(p);
            p.set(withTiming(1, { duration: 1500, easing: DAWN_EASE }));
          }}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <Scrubber p={p} play={play} width={width} clock={caption.clock} ended={caption.complete} still={reduce} />
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { backgroundColor: colors.background, overflow: 'hidden' },
  // One point low, so rounding can't leave a line of sky under the street.
  city: { position: 'absolute', left: 0, bottom: -1 },
  hawk: { position: 'absolute', left: 0, top: 0 },
  caption: { position: 'absolute', left: space.xl, right: 64, gap: space.xs },
  clock: { fontSize: 34, lineHeight: 44 },
  status: { textShadowColor: colors.background, textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
});
