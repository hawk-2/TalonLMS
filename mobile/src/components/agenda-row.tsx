import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { minutesBetween, timeLabel } from '@/data/logic';
import type { AgendaEntry } from '@/data/planner';
import { fonts, space } from '@/theme/tokens';

import { Text } from './text';

export function AgendaRow({ entry }: { entry: AgendaEntry }) {
  const block = entry.kind === 'block';
  return (
    <Pressable
      accessibilityRole={entry.assignmentId ? 'link' : undefined}
      disabled={!entry.assignmentId}
      onPress={() =>
        router.push({ pathname: '/classroom/[id]', params: { id: entry.assignmentId! } })
      }
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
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
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  pressed: { opacity: 0.6 },
  time: { width: 92, fontFamily: fonts.medium },
  text: { flex: 1, gap: space.xs },
});
