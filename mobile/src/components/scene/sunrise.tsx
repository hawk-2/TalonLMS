import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { City } from './city';
import { SoaringHawk } from './hawk';
import { Sky } from './sky';

/** The city at sunrise with the hawk over it, across the top of the first-run pages. */
export function Sunrise() {
  const colors = useColors();
  const { width, height } = useWindowDimensions();
  const offset = useSharedValue(0);
  return (
    <View
      style={[styles.sky, { height: Math.min(height * 0.4, 360) }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden>
      <Sky minute={450} />
      <View style={styles.city}><City minute={450} offset={offset} width={width} height={110} /></View>
      <View style={[styles.street, { backgroundColor: colors.background }]} />
      <SoaringHawk size={150} style={styles.hawk} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Reaches the edges of the phone, past the page's own margins.
  sky: { overflow: 'hidden', marginHorizontal: -space.lg, marginTop: -space.xxxl },
  // The front row of buildings stands on this, so the scene runs into the page with no seam.
  street: { position: 'absolute', left: 0, right: 0, bottom: 0, height: space.xl },
  city: { position: 'absolute', left: 0, bottom: 0 },
  hawk: { position: 'absolute', top: '18%', alignSelf: 'center' },
});
