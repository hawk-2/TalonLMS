import { StyleSheet, View } from 'react-native';

import { minutesBetween, timeLabel } from '@/data/logic';
import type { PlanItem } from '@/data/intelligence';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from './text';
import { Button } from './ui';

/** A block Talon proposes. The dashed edge sets it apart from saved time. */
export function SuggestedEntry({ item, onAdd }: { item: PlanItem; onAdd: () => void }) {
  const colors = useColors();
  return (
    <View style={[styles.entry, { borderColor: colors.primary }]}>
      <Text variant="meta" color="textMuted" style={styles.time}>
        {timeLabel(item.start)}
      </Text>
      <View style={styles.text}>
        <Text variant="label">{item.title}</Text>
        <Text variant="meta" color="textMuted">
          Suggested • {minutesBetween(item.start, item.end)} min
        </Text>
      </View>
      <Button label="Add" outline onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.card,
    padding: space.sm,
  },
  time: { width: 62, fontFamily: fonts.medium },
  text: { flex: 1, minWidth: 0, gap: space.xs },
});
