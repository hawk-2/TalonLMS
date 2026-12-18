import { StyleSheet, View } from 'react-native';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';

import { featherShape } from '@/components/scene/feather-shape';
import { Text } from '@/components/text';
import { parseDate } from '@/data/logic';
import type { Night } from '@/data/night';
import { fonts, palette, space } from '@/theme/tokens';

import { nightBands } from './night-feather';

const colors = palette.dark;
const COUNT = 7;

type WingProps = { nights: Night[]; streak: number; courses?: readonly string[] };

export function Wing({ nights, streak, courses = [] }: WingProps) {
  const shown = Math.min(streak, COUNT, nights.length);
  return (
    <View style={styles.wing}>
      <Text variant="title" accessibilityRole="header">
        {streak} {streak === 1 ? 'night' : 'nights'} in a row
      </Text>
      <View accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" style={styles.art}>
        <Svg width="100%" height={220} viewBox="-14 -14 354 250">
          {Array.from({ length: COUNT }, (_, i) => {
            // Oldest on the left, so the wing fills toward the right.
            const night = i < shown ? nights[shown - 1 - i] : undefined;
            const angle = -166 + i * 19;
            const length = 160 + 58 * Math.sin(Math.PI * (i + 1) / (COUNT + 1));
            const transform = `translate(185 228) rotate(${angle}) scale(${length / 188} 1.55) translate(-2 -26)`;

            if (!night) {
              return (
                <Path
                  key={i}
                  transform={transform}
                  d="M2 26Q96 14 190 24"
                  fill="none"
                  stroke={colors.textMuted}
                  strokeWidth={1.4}
                  strokeDasharray="1 6"
                  strokeLinecap="round"
                />
              );
            }
            const shape = featherShape({
              width: 200,
              height: 44,
              bands: nightBands(night, courses.length ? courses : night.sessions.map(({ course }) => course)),
              detail: 0.32,
              seed: i + 3,
              down: false,
              shaftColor: colors.text,
              downColor: colors.textMuted,
            });
            return (
              <G key={night.round.id}>
                <G transform={transform}>
                {shape.parts.map((part, j) => (
                  <Path key={j} d={part.d} fill="none" stroke={part.color} strokeWidth={shape.barbWidth} strokeLinecap="round" />
                ))}
                <Path d={shape.shaft} fill="none" stroke={colors.text} strokeWidth={1} strokeLinecap="round" />
                </G>
                <SvgText
                  x={185 + Math.cos(angle * Math.PI / 180) * (length + 14)}
                  y={232 + Math.sin(angle * Math.PI / 180) * (length + 14)}
                  fill={colors.textMuted}
                  fontFamily={fonts.medium}
                  fontSize={13}
                  textAnchor="middle">
                  {parseDate(night.round.id).toLocaleDateString('en-US', { weekday: 'narrow' })}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wing: { gap: space.lg },
  art: { width: '100%', alignItems: 'center' },
});
