import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { COLUMNS, formation } from '@/components/flock/formation';
import { Hawk } from '@/components/scene/hawk';
import { Text } from '@/components/text';
import type { LeaderboardRow } from '@/data/focus-types';
import { ordinal } from '@/data/logic';
import { durationText } from '@/data/night';
import { palette, space } from '@/theme/tokens';

import { smooth, unit } from './flight-path';

type Perch = { row: LeaderboardRow; x: number; y: number };

const colors = palette.dark;

export function dawnLayout(rows: readonly LeaderboardRow[], width: number, height: number, top: number, fontScale: number) {
  const sorted = [...rows].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.rank - b.rank);
  const index = sorted.findIndex((row) => row.isMe && row.rank > 0);
  if (index < 0) return { birds: [], me: undefined };

  const mine = sorted[index];
  const nearby = index <= 1 ? sorted.slice(0, 4)
    : index >= sorted.length - 2 ? sorted.slice(-4) : sorted.slice(index - 1, index + 3);
  const shown = rows.length <= 8 ? sorted : sorted.filter((row, i) => i < 4 || nearby.includes(row));
  // A bird and its two lines of label, so nobody's name lands on the bird below.
  const size = 64 + 36 * Math.min(1.6, fontScale);
  const ceiling = top + Math.min(134 + 20 * fontScale, height * 0.34);
  const room = Math.max(size, height * 0.7 - ceiling);
  const lowest = (sorted.findLast((row) => row.rating !== null)?.rating ?? 1) - 1;
  const spots = formation(shown.map((row) => row.rating ?? lowest), room, size);
  const birds = shown.map((row, i): Perch => ({
    row,
    x: (width * (spots[i].column + 0.5)) / COLUMNS,
    y: ceiling + spots[i].top,
  }));
  return { birds, me: birds.find((bird) => bird.row === mine) };
}

export function Dawn({
  birds,
  me,
  count,
  minutes,
  progress,
  height,
  top,
  visible,
  reduce,
}: {
  birds: Perch[];
  me: Perch | undefined;
  count: number;
  minutes: number;
  progress: SharedValue<number>;
  height: number;
  top: number;
  visible: boolean;
  reduce: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const reveal = useAnimatedStyle(() => {
    const t = smooth((progress.get() - 0.45) / 0.55);
    return { opacity: t, transform: [{ translateY: reduce ? 0 : 32 * (1 - t) }] };
  });

  const worked = durationText(minutes);
  const rank = me ? ordinal(me.row.rank) : '';
  const rankSize = Math.min(84, height * 0.17, (width - 84) / (rank.length * 0.76 * Math.min(fontScale, 1.3)));

  return (
    <View pointerEvents="none" aria-hidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'} style={StyleSheet.absoluteFill}>
      {birds.map((bird, i) => (
        <FlockBird key={i} bird={bird} progress={progress} width={width} reduce={reduce} />
      ))}
      <Animated.View style={[styles.result, { top }, reveal]}>
        <Text
          variant="clock"
          color="background"
          accessibilityRole="header"
          style={[styles.headline, me ? { fontSize: rankSize, lineHeight: rankSize * 1.14 } : styles.time]}>
          {me ? rank : worked}
        </Text>
        <Text variant="label" color="background" style={styles.headline}>
          {me ? `of ${count}, after ${worked} of work` : 'of work last night'}
        </Text>
      </Animated.View>
    </View>
  );
}

function FlockBird({
  bird,
  progress,
  width,
  reduce,
}: {
  bird: Perch;
  progress: SharedValue<number>;
  width: number;
  reduce: boolean;
}) {
  const { row, x, y } = bird;
  const flap = useSharedValue(1);
  const pitch = useSharedValue(-0.04);
  const motion = useAnimatedStyle(() => {
    const t = unit(progress.get());
    return {
      // The student's name waits until the hawk has landed over it.
      opacity: row.isMe ? unit((t - 0.75) / 0.25) : t,
      transform: [{ translateX: reduce || row.isMe ? 0 : width * 0.75 * (1 - t) }],
    };
  });
  const columnWidth = width / COLUMNS;
  const name = row.isMe ? 'You' : row.name;
  const rating = row.rating?.toLocaleString('en-US');
  const label = rating ? `${name} ${rating}` : name;

  return (
    <Animated.View style={[styles.bird, { left: x - columnWidth / 2, top: y, width: columnWidth }, motion]}>
      {!row.isMe ? (
        <Hawk
          size={54}
          style={styles.flockHawk}
          color={colors.raised}
          underColor={colors.outline}
          tailColor={colors.raised}
          flap={flap}
          pitch={pitch}
        />
      ) : null}
      <View accessible accessibilityLabel={label} style={{ marginTop: row.isMe ? 40 : 22 }}>
        <Text color="background" variant={row.isMe ? 'label' : 'meta'} numberOfLines={1} style={styles.center}>{name}</Text>
        {rating ? <Text color="background" variant={row.isMe ? 'label' : 'meta'} numberOfLines={1} style={styles.center}>{rating}</Text> : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bird: { position: 'absolute', alignItems: 'center' },
  flockHawk: { position: 'absolute', top: -27 },
  result: { position: 'absolute', left: space.xl, right: space.xl, alignItems: 'flex-start' },
  headline: { textAlign: 'left' },
  center: { textAlign: 'center' },
  time: { fontSize: 30, lineHeight: 42 },
});
