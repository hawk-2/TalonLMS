import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { thud } from '@/components/haptics';
import { SkyGradient } from '@/components/scene/sky';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { minuteOf, nextRound, roundAt } from '@/data/rounds';
import { skyAt, SUNSET_MINUTE } from '@/data/sky';
import { palette, space } from '@/theme/tokens';

export function Ready({ now, onTonight }: { now: number; onTonight: () => void }) {
  const { bottom } = useSafeAreaInsets();
  const open = roundAt(now) !== null;
  const opening = minuteOf(nextRound(now).opensAt);
  const hour = Math.floor(opening / 60);
  const opensAt = `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`;
  const sunset = skyAt(SUNSET_MINUTE);

  return (
    <View style={styles.band}>
      <View
        pointerEvents="none"
        accessible={false}
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}>
        <SkyGradient sky={{ top: palette.dark.background, middle: sunset.top, bottom: sunset.bottom }} />
      </View>
      <View style={[styles.content, { paddingBottom: bottom + space.xxl }]}>
        {!open ? <Text variant="label" color="background">Opens at {opensAt}</Text> : null}
        <Button
          label={open ? 'Start tonight’s round' : 'See tonight’s plan'}
          onPress={() => {
            thud();
            onTonight();
          }}
          full
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { overflow: 'hidden', minHeight: 250, justifyContent: 'flex-end' },
  content: { alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: space.xl, gap: space.md },
});
