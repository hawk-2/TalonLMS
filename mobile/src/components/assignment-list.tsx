import { router } from 'expo-router';
import { RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { Land } from '@/components/motion/land';
import { classColor } from '@/data/class-colors';
import { dateHeading, parseDate, sortByDue, timeLabel } from '@/data/logic';
import { useStore } from '@/data/store';
import type { Assignment } from '@/data/types';
import { palette, radius, space } from '@/theme/tokens';
import { Text } from './text';
import { usePullRefresh } from './use-pull-refresh';
import { useColors } from '@/theme/use-colors';
import { Press } from './motion/press';
import { Dot, TAB_SPACE } from './ui';

export function AssignmentList({ items }: { items: Assignment[] }) {
  const { today, seen, courses: names } = useStore();
  const { refreshing, pull } = usePullRefresh();
  const colors = useColors();
  const sections: { title: string; data: Assignment[] }[] = [];
  for (const item of sortByDue(items)) {
    let title = 'No date';
    if (item.due) {
      const days = Math.round((Date.UTC(...dateParts(item.due.date)) - Date.UTC(...dateParts(today))) / 86400000);
      title = item.due.date < today && item.status === 'open' ? 'Overdue' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 1 && days < 7 ? parseDate(item.due.date).toLocaleDateString('en-US', { weekday: 'long' }) : dateHeading(item.due.date);
    }
    let section = sections.find((s) => s.title === title);
    if (!section) { section = { title, data: [] }; sections.push(section); }
    section.data.push(item);
  }
  const listKey = items.map((a) => a.id).join('|');
  let row = 0;
  const order = new Map<string, number>();
  sections.forEach((section) => section.data.forEach((item) => order.set(item.id, row++)));
  return (
    <SectionList
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={colors.primary} />}
      sections={sections}
      keyExtractor={(item) => item.id}
      stickySectionHeadersEnabled
      style={styles.ground}
      contentContainerStyle={styles.list}
      renderSectionHeader={({ section }) => <View style={styles.heading}><Text variant="heading" color={section.title === 'Overdue' ? 'ember' : 'text'}>{section.title}</Text></View>}
      renderItem={({ item }) => {
        const content = <Press accessibilityRole="link" accessibilityLabel={`${item.title}, ${item.course}`} onPress={() => router.push({ pathname: '/classroom/[id]', params: { id: item.id } })} style={styles.row}>
          <View style={styles.rowContent}>
            <View accessible={false} style={[styles.bar, { backgroundColor: classColor(item.course, names) }]} />
            <View style={styles.name}>
              <View style={styles.title}>{item.status === 'returned' && !seen.includes(item.id) ? <Dot /> : null}<Text variant="item" numberOfLines={2} style={styles.flex}>{item.title}</Text></View>
              <Text variant="meta" color="textMuted" numberOfLines={1}>{item.course}{item.status === 'open' ? '' : item.status === 'submitted' ? ', submitted' : ', returned'}</Text>
            </View>
            <Text variant="meta" color="textMuted" style={styles.right}>{item.status === 'submitted' ? '✓ ' : ''}{item.due && item.status === 'open' && item.due.date < today ? `Due ${shortDate(item.due.date)}` : item.due?.time ? timeLabel(item.due.time) : item.points != null ? `${item.points} points` : ''}</Text>
          </View>
        </Press>;
        const index = order.get(item.id) ?? 8;
        return <View style={item.status === 'submitted' ? styles.muted : undefined}>{index < 8 ? <Land key={`${item.id}-${listKey}`} order={Math.min(index, 5)}>{content}</Land> : content}</View>;
      }}
    />
  );
}

const shortDate = (date: string) => parseDate(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function dateParts(date: string): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number);
  return [year, month - 1, day];
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: palette.dark.background, borderTopLeftRadius: radius.card + space.sm, borderTopRightRadius: radius.card + space.sm },
  list: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: TAB_SPACE + space.xxl },
  heading: { backgroundColor: palette.dark.background, paddingTop: space.lg, paddingBottom: space.sm },
  row: { minHeight: 68, justifyContent: 'center' },
  rowContent: { paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 68 },
  bar: { width: 12, height: 12, borderRadius: 3 },
  name: { flex: 1, gap: space.xs },
  title: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  right: { maxWidth: 110, textAlign: 'right' },
  muted: { opacity: 0.6 },
});
