import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Hawk } from '@/components/scene/hawk';
import { Text } from '@/components/text';
import type { LeaderboardRow } from '@/data/focus-types';
import { DRIFT, FADE, HEAVY } from '@/theme/motion';
import { palette } from '@/theme/tokens';

import { COLUMNS, formation, type Spot } from './formation';

const MAX_BIRDS = 8;
const LABELED_BIRD = 104;
const BEAT = 150;

export function FlockScene({ rows, height, loading }: { rows: LeaderboardRow[]; height: number; loading: boolean }) {
  const ranked = rows.filter((row) => row.rating !== null).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  const mine = ranked.findIndex((row) => row.isMe);
  // A long board shows the leaders, and always the student.
  const shown = mine >= MAX_BIRDS ? [...ranked.slice(0, MAX_BIRDS - 1), ranked[mine]] : ranked.slice(0, MAX_BIRDS);
  const resting = rows.filter((row) => row.rating === null).slice(0, MAX_BIRDS - shown.length);
  const room = Math.max(0, height - LABELED_BIRD);
  // Anyone who hasn't flown yet waits below the last bird.
  const lowest = (shown.at(-1)?.rating ?? 0) - 1;
  const spots = formation([...shown.map((row) => row.rating ?? 0), ...resting.map(() => lowest)], room, LABELED_BIRD);
  return (
    <View style={{ height }}>
      {loading
        ? formation([3, 2, 1], room, LABELED_BIRD).map((spot, i) => <Bird key={i} row={null} spot={spot} delay={i * 60} />)
        : null}
      {shown.map((row, i) => (
        <Bird
          key={`${row.name}-${row.isMe ? 'me' : 'other'}`}
          row={row}
          spot={spots[i]}
          leads={i === 0}
          delay={(shown.length - 1 - i) * 90}
        />
      ))}
      {resting.map((row, i) => (
        <Bird key={`${row.name}-resting`} row={row} spot={spots[shown.length + i]} delay={(shown.length + i) * 90} perched />
      ))}
    </View>
  );
}

type BirdProps = { row: LeaderboardRow | null; spot: Spot; delay: number; leads?: boolean; perched?: boolean };

function Bird({ row, spot, delay, leads = false, perched = false }: BirdProps) {
  const reduce = useReducedMotion();
  const x = useSharedValue(-220);
  const opacity = useSharedValue(0);
  const drift = useSharedValue(0);
  const flap = useSharedValue(1);
  const pitch = useSharedValue(0);
  useEffect(() => {
    x.set(reduce ? 0 : withDelay(delay, withSpring(0, HEAVY)));
    opacity.set(withDelay(reduce ? 0 : delay, withTiming(row ? 1 : 0.3, reduce ? FADE : DRIFT)));
    if (!reduce && !perched) {
      drift.set(withDelay(delay, withRepeat(withSequence(withTiming(3, DRIFT), withTiming(-3, DRIFT)), -1, true)));
      // Three hard beats on the way in, nose up, then a long glide with a beat now and then.
      const beat = () => withSequence(withTiming(0.8, { duration: BEAT }), withTiming(1, { duration: BEAT * 1.4 }));
      const rest = 3600 + (delay % 7) * 420;
      flap.set(withDelay(delay, withSequence(beat(), beat(), beat(), withRepeat(withSequence(withTiming(1, { duration: rest }), beat()), -1))));
      pitch.set(withDelay(delay, withSequence(withTiming(-0.3, { duration: 260 }), withSpring(0, HEAVY))));
    }
    return () => [x, opacity, drift, flap, pitch].forEach((value) => cancelAnimation(value));
  }, [x, opacity, drift, flap, pitch, delay, reduce, row, perched]);
  const motion = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: x.get() }, { translateY: drift.get() }] }));
  const mine = Boolean(row?.isMe);
  const size = perched ? 34 : mine || leads ? 74 : 54;
  return (
    <Animated.View
      style={[styles.bird, { left: `${(spot.column * 100) / COLUMNS}%`, top: spot.top }, motion]}
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants">
      <Hawk
        size={size}
        color={mine || leads ? palette.dark.text : palette.dark.textMuted}
        underColor={mine ? palette.dark.primary : leads ? palette.dark.textMuted : palette.dark.outline}
        tailColor={mine ? palette.dark.ember : palette.dark.divider}
        flap={flap}
        pitch={pitch}
      />
      {row ? (
        <View style={styles.label}>
          <Text variant="meta" numberOfLines={1} style={styles.center}>{row.name}</Text>
          {row.rating !== null ? <Text variant="meta" color={mine ? 'primary' : 'textMuted'}>{Math.round(row.rating).toLocaleString('en-US')}</Text> : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bird: { position: 'absolute', width: '25%', alignItems: 'center' },
  label: { alignItems: 'center', width: '100%' },
  center: { textAlign: 'center', width: '100%' },
});
