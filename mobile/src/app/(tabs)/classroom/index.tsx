import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { HEAVY } from '@/theme/motion';
import { useColors } from '@/theme/use-colors';
import { usePullRefresh } from '@/components/use-pull-refresh';
import type { Announcement } from '@/data/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AssignmentList } from '@/components/assignment-list';
import { DataGate, EmptyState, StaleNotice } from '@/components/data-states';
import { Press } from '@/components/motion/press';
import { Sheet } from '@/components/motion/sheet';
import { Text } from '@/components/text';
import { Dot, TAB_SPACE } from '@/components/ui';
import { classColor } from '@/data/class-colors';
import { dateHeading, filterAssignments, newAnnouncements, newReturned, sortByDue, type Filter } from '@/data/logic';
import { useStore } from '@/data/store';
import { palette, radius, space } from '@/theme/tokens';

type View_ = 'assignments' | 'announcements';
const filters: { value: Filter; label: string }[] = [{ value: 'upcoming', label: 'Upcoming' }, { value: 'returned', label: 'Returned' }, { value: 'all', label: 'Everything' }];

export default function ClassroomScreen() {
  const { view = 'assignments', announcement } = useLocalSearchParams<{ view?: View_; announcement?: string }>();
  const { refreshing, pull } = usePullRefresh();
  const colors = useColors();
  const control = <RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={colors.primary} />;
  const { assignments, announcements, courses: names, seen, mode, today } = useStore();
  const [filter, setFilter] = useState<Filter>(mode === 'live' ? 'upcoming' : 'all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [course, setCourse] = useState('All');
  const insets = useSafeAreaInsets();
  const fresh = newReturned(assignments, seen);
  const items = (filter === 'upcoming' ? sortByDue(assignments.filter((a) => a.status === 'open')) : filterAssignments(assignments, filter, today)).filter((a) => course === 'All' || a.course === course);
  const unseen = newAnnouncements(announcements, seen).map((a) => a.id);
  return <DataGate area="classroom"><View style={styles.screen}>
    <View style={[styles.header, { paddingTop: insets.top + space.xxl }]}>
      <StaleNotice />
      <View style={styles.titleRow}>
        <Text variant="hero" accessibilityRole="header" style={styles.rowTitle}>Classes</Text>
        {view === 'assignments' && assignments.length ? <Press accessibilityRole="button" accessibilityLabel={`Filter: ${filters.find((f) => f.value === filter)?.label}${fresh.length ? ', new returned work' : ''}`} onPress={() => setFilterOpen(true)} style={styles.filter}><Text variant="label" color="textMuted">{filters.find((f) => f.value === filter)?.label}</Text>{fresh.length ? <Dot /> : null}<ChevronDown size={18} color={colors.textMuted} /></Press> : null}
      </View>
      <View accessibilityRole="tablist" style={styles.tabs}>
        {([{ value: 'assignments', label: 'Work' }, { value: 'announcements', label: 'Announcements' }] as const).map((tab) => <Press key={tab.value} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: view === tab.value }} onPress={() => router.setParams({ view: tab.value })} style={[styles.tab, view === tab.value && styles.marked]}><Text variant="heading" color={view === tab.value ? 'text' : 'textMuted'}>{tab.label}</Text>{tab.value === 'announcements' && unseen.length > 0 ? <Dot /> : null}</Press>)}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {['All', ...names].map((name) => { const selected = (announcement ? 'All' : course) === name; const color = classColor(name, names); return <Press key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected }} onPress={() => { setCourse(name); if (announcement) router.setParams({ announcement: undefined }); }} style={styles.chipInner}>{name !== 'All' ? <View accessible={false} style={[styles.dot, { backgroundColor: color }]} /> : null}<Text variant="label" color={selected ? 'text' : 'textMuted'}>{name}</Text></Press>; })}
      </ScrollView>
    </View>
    <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Show work">
      {filters.map((f) => <Press key={f.value} accessibilityRole="radio" accessibilityState={{ checked: filter === f.value }} accessibilityLabel={f.label} onPress={() => { setFilter(f.value); setFilterOpen(false); }} style={styles.choice}><Text>{f.label}</Text>{f.value === 'returned' && fresh.length > 0 ? <Dot /> : null}<View style={styles.rowTitle} />{filter === f.value ? <Check size={20} color={colors.primary} /> : null}</Press>)}
    </Sheet>
    {view === 'assignments' ? <>{filter === 'returned' ? <SeenOnLeave ids={fresh.map((a) => a.id)} /> : null}{items.length ? <AssignmentList items={items} /> : <ScrollView refreshControl={control} contentContainerStyle={styles.empty}>{assignments.length === 0 ? <EmptyState title="No assignments yet" detail="Work shows up here when a teacher posts it." /> : <EmptyState title="No work in this view" detail="Try another class or filter." action="View everything" onPress={() => { setCourse('All'); setFilter('all'); }} />}</ScrollView>}</> : <Announcements key={announcement ?? 'list'} course={announcement ? 'All' : course} unseen={unseen} selected={announcement} />}
  </View></DataGate>;
}

function useSeenOnLeave(ids: string[]) {
  const { markSeen } = useStore();
  const key = ids.join('\n');
  const latest = useRef(key);
  useEffect(() => { latest.current = key; }, [key]);
  useFocusEffect(useCallback(() => () => { if (latest.current) markSeen(latest.current.split('\n')); }, [markSeen]));
}
function SeenOnLeave({ ids }: { ids: string[] }) { useSeenOnLeave(ids); return null; }
function Announcements({ course, unseen, selected }: { course: string; unseen: string[]; selected?: string }) {
  const { announcements, markSeen } = useStore();
  const { refreshing, pull } = usePullRefresh();
  const colors = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  const [open, setOpen] = useState<string[]>(() => selected ? [selected] : []);
  useSeenOnLeave(unseen);
  useEffect(() => { if (selected) markSeen([selected]); }, [selected, markSeen]);
  const items = newAnnouncements(announcements, []).filter((a) => course === 'All' || a.course === course);
  return <ScrollView ref={scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={colors.primary} />} style={styles.ground} contentContainerStyle={styles.groundContent}>{items.length ? items.map((item) => <AnnouncementRow key={item.id} item={item} unread={unseen.includes(item.id)} open={open.includes(item.id)} onLayout={selected === item.id ? (y) => scroll.current?.scrollTo({ y, animated: false }) : undefined} onToggle={() => { if (!open.includes(item.id)) markSeen([item.id]); setOpen((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id]); }} />) : <Text color="textMuted">No announcements in this view.</Text>}</ScrollView>;
}

function AnnouncementRow({ item, unread, open, onToggle, onLayout }: { item: Announcement; unread: boolean; open: boolean; onToggle: () => void; onLayout?: (y: number) => void }) {
  // A hidden copy gives the full height. onTextLayout would give line counts, but browsers lack it.
  const [full, setFull] = useState(0);
  const [closed, setClosed] = useState(0);
  const long = closed > 0 && full > closed + 1;
  const reduce = useReducedMotion();
  const colors = useColors();
  const body = (
    <>
      <View style={styles.filterInner}>
        {unread ? <Dot /> : null}
        <Text variant="heading" style={styles.rowTitle}>{item.course}</Text>
        {long ? <ChevronDown size={22} color={colors.textMuted} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} /> : null}
      </View>
      {item.postedAt ? <Text variant="meta" color="textMuted">{dateHeading(item.postedAt.slice(0, 10))}</Text> : null}
      <View>
        <Text numberOfLines={open ? undefined : 2} onLayout={(event) => { if (!open) setClosed(event.nativeEvent.layout.height); }}>{item.text}</Text>
        <Text accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden style={styles.measure} onLayout={(event) => setFull(event.nativeEvent.layout.height)}>{item.text}</Text>
      </View>
    </>
  );
  return (
    <Animated.View layout={reduce ? undefined : LinearTransition.springify().mass(HEAVY.mass ?? 1.6).stiffness(HEAVY.stiffness ?? 130).damping(HEAVY.damping ?? 28)} onLayout={(event) => onLayout?.(event.nativeEvent.layout.y)} style={styles.announcement}>
      {long ? <Press accessibilityRole="button" accessibilityLabel={`${item.course} announcement: ${item.text}`} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={onToggle} style={styles.announcementContent}>{body}</Press> : <View style={styles.announcementContent}>{body}</View>}
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm }, tabs: { flexDirection: 'row', gap: space.xl }, tab: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.xs, borderBottomWidth: 4, borderBottomColor: 'transparent' },
  rowTitle: { flex: 1 }, measure: { position: 'absolute', opacity: 0, left: 0, right: 0 }, announcementContent: { gap: space.xs, minHeight: 44 },
  ground: { flex: 1, backgroundColor: palette.dark.background, borderTopLeftRadius: radius.card + space.sm, borderTopRightRadius: radius.card + space.sm }, groundContent: { padding: space.lg, paddingTop: space.xl, paddingBottom: TAB_SPACE + space.xxl, gap: space.lg },
  screen: { flex: 1 }, header: { paddingHorizontal: space.lg, gap: space.md }, chips: { gap: space.sm }, chipInner: { minHeight: 44, paddingRight: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm }, dot: { width: 8, height: 8, borderRadius: 1 }, filterInner: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs }, choice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.sm }, filter: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs }, marked: { borderBottomColor: palette.dark.primary }, empty: { padding: space.lg }, announcement: { gap: space.xs, paddingBottom: space.lg, borderBottomWidth: 1, borderBottomColor: palette.dark.divider },
});
