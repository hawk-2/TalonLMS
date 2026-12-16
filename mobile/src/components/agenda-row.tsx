import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { minutesBetween, timeLabel } from '@/data/logic';
import type { AgendaEntry } from '@/data/planner';
import { useStore } from '@/data/store';
import { fonts, space } from '@/theme/tokens';

import { Text } from './text';
import { TextLink } from './ui';

export function AgendaRow({ entry }: { entry: AgendaEntry }) {
  const { removeBlock } = useStore();
  const block = entry.kind === 'block';
  const confirmRemove = () =>
    Alert.alert('Remove study block?', `${entry.title} will be taken off your schedule.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeBlock(entry.key) },
    ]);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole={entry.assignmentId ? 'link' : undefined}
        disabled={!entry.assignmentId}
        onPress={() =>
          router.push({ pathname: '/classroom/[id]', params: { id: entry.assignmentId! } })
        }
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Text variant="meta" color="textMuted" style={styles.time}>
          {entry.time ? timeLabel(entry.time) : 'Time unknown'}
        </Text>
        <View style={styles.text}>
          <Text variant="label" color={block && entry.assignmentId ? 'primary' : 'text'}>
            {entry.title}
          </Text>
          <Text variant="meta" color="textMuted">
            {block
              ? `${minutesBetween(entry.time!, entry.end!)} min study block`
              : 'Assignment deadline'}
          </Text>
        </View>
      </Pressable>
      {block ? <TextLink label="Remove" onPress={confirmRemove} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  main: { flex: 1, flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  pressed: { opacity: 0.6 },
  time: { width: 92, fontFamily: fonts.medium },
  text: { flex: 1, gap: space.xs },
});
