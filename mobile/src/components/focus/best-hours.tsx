import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Card } from '@/components/ui';
import { bestHours, describeHours, hourProfile, MIN_SESSIONS } from '@/data/focus-hours';
import { useFocus } from '@/data/focus-store';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const BAR_AREA = 96;
const MIN_BAR = 4;

const hourLabel = (hour: number) => String(hour % 12 || 12);

/** One bar per hour from 3 pm to 11 pm. The two best hours are filled in the accent colour. */
export function BestHours() {
  const colors = useColors();
  const { sessions } = useFocus();
  const profile = useMemo(() => hourProfile(sessions), [sessions]);
  const top = useMemo(() => bestHours(profile), [profile]);

  if (!profile.ready) {
    return (
      <Card title="Your best focus hours">
        <Text color="textMuted">
          Finish a few sessions and Talon will learn when you focus best.
          {profile.sessionCount > 0 ? ` ${profile.sessionCount} of ${MIN_SESSIONS} so far.` : ''}
        </Text>
      </Card>
    );
  }

  const seen = profile.hours.filter((h) => h.minutes > 0);
  const low = Math.min(...seen.map((h) => h.quality));
  const high = Math.max(...seen.map((h) => h.quality));
  // Bars compare hours with each other, so the lowest hour keeps a short bar rather than none.
  const height = (quality: number) =>
    high - low < 1e-9 ? BAR_AREA * 0.6 : BAR_AREA * (0.2 + (0.8 * (quality - low)) / (high - low));
  const summary = `Your best hours are ${describeHours(top)}.`;

  return (
    <Card title="Your best focus hours">
      <View accessible accessibilityLabel={summary} style={styles.chart}>
        {profile.hours.map((h) => {
          const best = top.includes(h.hour);
          const empty = h.minutes <= 0;
          return (
            <View key={h.hour} style={styles.column}>
              <View style={styles.well}>
                <View
                  style={{
                    height: empty ? MIN_BAR : height(h.quality),
                    borderRadius: radius.card / 4,
                    backgroundColor: best ? colors.primary : colors.divider,
                    opacity: empty ? 0.6 : 1,
                  }}
                />
              </View>
              <Text variant="meta" color={best ? 'primary' : 'textMuted'}>
                {hourLabel(h.hour)}
              </Text>
            </View>
          );
        })}
      </View>
      <Text variant="meta" color="textMuted">
        Hours are pm. Bars compare your hours with each other.
      </Text>
      <Text>Talon plans your hardest work for {describeHours(top)}.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', gap: space.xs, alignItems: 'flex-end' },
  column: { flex: 1, alignItems: 'center', gap: space.xs },
  well: { height: BAR_AREA, width: '100%', justifyContent: 'flex-end' },
});
