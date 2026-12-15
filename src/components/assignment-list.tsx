import { router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { dueLabel, isUrgent } from '@/data/logic';
import { useStore } from '@/data/store';
import type { Assignment } from '@/data/types';
import { fonts, space } from '@/theme/tokens';

import { Text } from './text';
import { Divider, Dot } from './ui';

export function AssignmentList({ items }: { items: Assignment[] }) {
  const { today, seen } = useStore();
  return items.map((item, index) => (
    <Fragment key={item.id}>
      {index > 0 ? <Divider /> : null}
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/classroom/[id]', params: { id: item.id } })}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.name}>
          <View style={styles.title}>
            {item.status === 'returned' && !seen.includes(item.id) ? <Dot /> : null}
            <Text variant="item" style={styles.flex}>
              {item.title}
            </Text>
          </View>
          <Text variant="meta" color="textMuted">
            {item.course} / {item.source}
          </Text>
        </View>
        <Text
          variant="meta"
          color={isUrgent(item, today) ? 'error' : 'textMuted'}
          style={styles.due}>
          {dueLabel(item.due, today)}
        </Text>
      </Pressable>
    </Fragment>
  ));
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  pressed: { opacity: 0.6 },
  name: { flex: 1, gap: space.xs },
  title: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  due: { fontFamily: fonts.medium, maxWidth: 112 },
});
