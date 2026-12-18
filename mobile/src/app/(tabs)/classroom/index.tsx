import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AssignmentList } from '@/components/assignment-list';
import { DataGate, EmptyState, StaleNotice } from '@/components/data-states';
import { Press } from '@/components/motion/press';
import { Text } from '@/components/text';
import { Dot, SubNav, TAB_SPACE } from '@/components/ui';
import { classColor } from '@/data/class-colors';
import { dateHeading, filterAssignments, newAnnouncements, newReturned, sortByDue, type Filter } from '@/data/logic';
import { useStore } from '@/data/store';
import { palette, radius, space } from '@/theme/tokens';

type View_ = 'assignments' | 'announcements';
const filters: { value: Filter; label: string }[] = [{ value: 'upcoming', label: 'Upcoming' }, { value: 'returned', label: 'Returned' }, { value: 'all', label: 'Everything' }];

export default function ClassroomScreen() {
  const { view = 'assignments' } = useLocalSearchParams<{ view?: View_ }>();
  const { assignments, announcements, courses: names, seen, mode, today } = useStore();
  const [filter, setFilter] = useState<Filter>(mode === 'live' ? 'upcoming' : 'all');
  const [course, setCourse] = useState('All');
  const insets = useSafeAreaInsets();
  const fresh = newReturned(assignments, seen);
  const items = (filter === 'upcoming' ? sortByDue(assignments.filter((a) => a.status === 'open')) : filterAssignments(assignments, filter, today)).filter((a) => course === 'All' || a.course === course);
  const unseen = newAnnouncements(announcements, seen).map((a) => a.id);
  return <DataGate area="classroom"><View style={styles.screen}>
    <View style={[styles.header, { paddingTop: insets.top + space.xxl }]}>
      <StaleNotice />
      <Text variant="hero" accessibilityRole="header">Classes</Text>
      <SubNav value={view} onChange={(value) => router.setParams({ view: value })} options={[{ value: 'assignments', label: 'Work' }, { value: 'announcements', label: 'Announcements', dot: unseen.length > 0 }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {['All', ...names].map((name) => { const selected = course === name; const color = name === 'All' ? palette.dark.primary : classColor(name, names); return <Press key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected }} onPress={() => setCourse(name)} style={[styles.chip, { backgroundColor: selected ? color : palette.dark.raised }]}><View style={styles.chipInner}>{name !== 'All' && !selected ? <View accessible={false} style={[styles.dot, { backgroundColor: color }]} /> : null}<Text variant="label" color={selected ? 'onPrimary' : 'text'}>{name}</Text></View></Press>; })}
      </ScrollView>
      {view === 'assignments' && assignments.length ? <View style={styles.filters}>{filters.map((f) => <Press key={f.value} accessibilityRole="button" accessibilityLabel={f.label} accessibilityState={{ selected: filter === f.value }} onPress={() => setFilter(f.value)} style={styles.filter}><View style={[styles.filterInner, styles.mark, filter === f.value && styles.marked]}><Text variant="label">{f.label}</Text>{f.value === 'returned' && fresh.length > 0 ? <Dot /> : null}</View></Press>)}</View> : null}
    </View>
    {view === 'assignments' ? <>{filter === 'returned' ? <SeenOnLeave ids={fresh.map((a) => a.id)} /> : null}{items.length ? <AssignmentList items={items} /> : <View style={styles.empty}>{assignments.length === 0 ? <EmptyState title="No assignments yet" detail="Work shows up here when a teacher posts it." /> : <EmptyState title="No work in this view" detail="Try another class or filter." action="View everything" onPress={() => { setCourse('All'); setFilter('all'); }} />}</View>}</> : <Announcements course={course} unseen={unseen} />}
  </View></DataGate>;
}

function useSeenOnLeave(ids: string[]) {
  const { markSeen } = useStore();
  const key = ids.join('\n');
  useFocusEffect(useCallback(() => () => { if (key) markSeen(key.split('\n')); }, [key, markSeen]));
}
function SeenOnLeave({ ids }: { ids: string[] }) { useSeenOnLeave(ids); return null; }
function Announcements({ course, unseen }: { course: string; unseen: string[] }) {
  const { announcements } = useStore();
  useSeenOnLeave(unseen);
  const items = newAnnouncements(announcements, []).filter((a) => course === 'All' || a.course === course);
  return <ScrollView style={styles.ground} contentContainerStyle={styles.groundContent}>{items.length ? items.map((item) => <View key={item.id} style={styles.announcement}><View style={styles.filterInner}>{unseen.includes(item.id) ? <Dot /> : null}<Text variant="heading">{item.course}</Text></View>{item.postedAt ? <Text variant="meta" color="textMuted">{dateHeading(item.postedAt.slice(0, 10))}</Text> : null}<Text>{item.text}</Text></View>) : <Text color="textMuted">No announcements in this view.</Text>}</ScrollView>;
}
const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: palette.dark.background, borderTopLeftRadius: radius.card + space.sm, borderTopRightRadius: radius.card + space.sm }, groundContent: { padding: space.lg, paddingTop: space.xl, paddingBottom: TAB_SPACE + space.xxl, gap: space.lg },
  screen: { flex: 1 }, header: { paddingHorizontal: space.lg, gap: space.md }, chips: { gap: space.sm }, chip: { borderRadius: radius.control }, chipInner: { minHeight: 44, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm }, dot: { width: 8, height: 8, borderRadius: 4 }, filters: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }, filter: { minHeight: 44, justifyContent: 'center' }, mark: { borderBottomWidth: 2, borderBottomColor: 'transparent' }, marked: { borderBottomColor: palette.dark.primary }, filterInner: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs }, empty: { padding: space.lg }, announcement: { gap: space.xs, paddingBottom: space.lg, borderBottomWidth: 1, borderBottomColor: palette.dark.divider },
});
