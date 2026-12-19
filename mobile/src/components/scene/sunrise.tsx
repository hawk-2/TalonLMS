import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSharedValue } from 'react-native-reanimated';

import { skyAt } from '@/data/sky';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { City } from './city';
import { SoaringHawk } from './hawk';
import { Sky } from './sky';

/** How much of the screen the sunrise takes, for the page that leaves room for it. */
export function useSunriseHeight() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return Math.min(height * 0.4, 360) + insets.top;
}

/** The city at sunrise with the hawk over it, across the top of the first-run pages. */
export function Sunrise() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const offset = useSharedValue(0);
  const height = useSunriseHeight();
  return (
    <View
      style={{ height }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden>
      {/* Pulling the page down on an iPhone shows what sits above it, so the sky carries on up. */}
      <View style={[styles.above, { backgroundColor: skyAt(450).top }]} />
      <View style={styles.sky}>
        <Sky minute={450} />
        <View style={styles.city}><City minute={450} offset={offset} width={width} height={110} /></View>
        <View style={[styles.street, { backgroundColor: colors.background }]} />
        <SoaringHawk size={150} style={styles.hawk} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  above: { position: 'absolute', left: 0, right: 0, top: -600, height: 601 },
  sky: { flex: 1, overflow: 'hidden' },
  // The front row of buildings stands on this, so the scene runs into the page with no seam.
  street: { position: 'absolute', left: 0, right: 0, bottom: 0, height: space.xl },
  city: { position: 'absolute', left: 0, bottom: 0 },
  hawk: { position: 'absolute', top: '18%', alignSelf: 'center' },
});
