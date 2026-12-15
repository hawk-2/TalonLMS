import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AssignmentList } from '@/components/assignment-list';
import { DataGate, EmptyState, StaleNotice } from '@/components/data-states';
import { Text } from '@/components/text';
import { Card, Dot, Screen, SubNav } from '@/components/ui';
import {
  countWord,
  courses,
  dateHeading,
  filterAssignments,
  newAnnouncements,
  newReturned,
  plural,
  type Filter,
} from '@/data/logic';
import { useStore } from '@/data/store';
import type { Announcement } from '@/data/types';
import { fonts, space } from '@/theme/tokens';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'returned', label: 'Returned' },
];

type View_ = 'assignments' | 'announcements';

export default function ClassroomScreen() {
  const { view = 'assignments' } = useLocalSearchParams<{ view?: View_ }>();
  const { announcements, seen } = useStore();
  return (
    <>
      <SubNav
        value={view}
        onChange={(value) => router.setParams({ view: value })}
        options={[
          { value: 'assignments', label: 'Assignments' },
          {
            value: 'announcements',
            label: 'Announcements',
            dot: newAnnouncements(announcements, seen).length > 0,
          },
        ]}
      />
      <DataGate area="classroom">
        {view === 'announcements' ? <Announcements /> : <Assignments />}
      </DataGate>
    </>
  );
}

/** Marks these as seen on leaving, so their dots stay up while being read. */
function useSeenOnLeave(ids: string[]) {
  const { markSeen } = useStore();
  const key = ids.join('\n');
  useFocusEffect(
    useCallback(
      () => () => {
        if (key) markSeen(key.split('\n'));
      },
      [key, markSeen],
    ),
  );
}

function Assignments() {
  const { assignments, mode, seen, today } = useStore();
  // Real accounts hold months of finished term work, so they open on what's still due.
  const [filter, setFilter] = useState<Filter>(mode === 'live' ? 'upcoming' : 'all');
  const items = filterAssignments(assignments, filter, today);
  const fresh = newReturned(assignments, seen);
  const total = assignments.length;
  const classes = courses(assignments).length;

  return (
    <Screen>
      <StaleNotice />
      <Text variant="title" accessibilityRole="header">
        Classroom
      </Text>
      <Text variant="subtitle" color="textMuted">
        {countWord(total)} {plural(total, 'assignment')} across {countWord(classes).toLowerCase()}{' '}
        {classes === 1 ? 'class' : 'classes'}
      </Text>
      <Card>
        <View style={styles.filters}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.value}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f.value }}
              onPress={() => setFilter(f.value)}
              style={styles.filter}>
              <Text
                variant="label"
                color={filter === f.value ? 'primary' : 'textMuted'}
                style={filter === f.value ? { fontFamily: fonts.bold } : undefined}>
                {f.label}
              </Text>
              {f.value === 'returned' && fresh.length ? <Dot /> : null}
            </Pressable>
          ))}
        </View>
        {filter === 'returned' ? <SeenOnLeave ids={fresh.map((a) => a.id)} /> : null}
        {items.length ? (
          <AssignmentList items={items} />
        ) : filter === 'upcoming' ? null : (
          <Text color="textMuted">No assignments in this view.</Text>
        )}
      </Card>
      {filter === 'upcoming' && !items.length ? (
        <EmptyState
          title="No upcoming assignments"
          detail="Returned and undated work may still need attention."
          action="View all work"
          onPress={() => setFilter('all')}
        />
      ) : null}
    </Screen>
  );
}

function SeenOnLeave({ ids }: { ids: string[] }) {
  useSeenOnLeave(ids);
  return null;
}

function Announcements() {
  const { announcements, seen } = useStore();
  const unseen = newAnnouncements(announcements, seen).map((a) => a.id);
  useSeenOnLeave(unseen);
  const sorted = newAnnouncements(announcements, []);

  return (
    <Screen>
      <StaleNotice />
      <Text variant="title" accessibilityRole="header">
        Announcements
      </Text>
      <Text variant="subtitle" color="textMuted">
        Updates from your classes
      </Text>
      {sorted.length ? null : <Text color="textMuted">No announcements.</Text>}
      {sorted.map((a) => (
        <AnnouncementCard key={a.id} item={a} unseen={unseen.includes(a.id)} />
      ))}
    </Screen>
  );
}

function AnnouncementCard({ item, unseen }: { item: Announcement; unseen: boolean }) {
  return (
    <Card>
      <View style={styles.course}>
        {unseen ? <Dot /> : null}
        <Text variant="heading">{item.course}</Text>
      </View>
      {item.postedAt ? (
        <Text variant="meta" color="textMuted">
          {dateHeading(item.postedAt.slice(0, 10))}
        </Text>
      ) : null}
      <Text color="textMuted">{item.text}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space.lg },
  filter: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6 },
  course: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
