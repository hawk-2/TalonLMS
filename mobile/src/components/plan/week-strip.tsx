import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Press } from '@/components/motion/press';
import { Text } from '@/components/text';
import { durationText } from '@/data/night';
import { longDate, type weekDays } from '@/data/planner';
import { FADE, HEAVY } from '@/theme/motion';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { decorative } from './timeline-block';

export function WeekStrip({ days, date, totals, onSelect }: {
  days: ReturnType<typeof weekDays>;
  date: string;
  totals: Record<string, number>;
  onSelect: (date: string) => void;
}) {
  const colors = useColors();
  const reduce = useReducedMotion();
  const index = Math.max(0, days.findIndex((day) => day.date === date));
  const [width, setWidth] = useState(0);
  const pill = useSharedValue(index);
  const opacity = useSharedValue(1);
  const cell = width / days.length;
  const busiest = Math.max(1, ...Object.values(totals));

  useEffect(() => {
    pill.set(reduce ? index : withSpring(index, HEAVY));
    if (reduce) {
      opacity.set(0);
      opacity.set(withTiming(1, FADE));
    }
  }, [index, opacity, pill, reduce]);

  const slide = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateX: pill.get() * cell }],
  }));

  return (
    <View accessibilityRole="tablist" style={styles.strip} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View
        {...decorative}
        pointerEvents="none"
        style={[styles.pill, { width: cell, backgroundColor: colors.raised }, slide]}
      />
      {days.map((day) => {
        const selected = day.date === date;
        const minutes = totals[day.date] ?? 0;
        return (
          <Press
            key={day.date}
            accessibilityRole="tab"
            accessibilityLabel={`${longDate(day.date)}, ${durationText(minutes)} planned`}
            accessibilityState={{ selected }}
            style={styles.cell}
            onPress={() => onSelect(day.date)}>
            <View style={styles.day}>
              <Text variant="meta" color="textMuted" maxFontSizeMultiplier={1.3}>{day.letter}</Text>
              <Text variant="label" color={selected ? 'primary' : 'text'} maxFontSizeMultiplier={1.3}>{day.number}</Text>
              <View
                {...decorative}
                style={[styles.bar, { backgroundColor: colors.divider }]}>
                <View style={{ height: '100%', width: `${minutes * 100 / busiest}%`, backgroundColor: colors.primary }} />
              </View>
            </View>
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', marginHorizontal: -space.md },
  cell: { flex: 1 },
  day: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  pill: { height: '100%', position: 'absolute', borderRadius: radius.control },
  bar: { marginTop: space.xs, width: 20, height: 2, overflow: 'hidden' },
});
