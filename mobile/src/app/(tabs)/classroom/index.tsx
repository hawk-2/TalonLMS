import { useLocalSearchParams, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AssignmentList } from '@/components/assignment-list';
import { DataGate, EmptyState, StaleNotice } from '@/components/data-states';
import { Text } from '@/components/text';
import { Card, Screen, SubNav } from '@/components/ui';
import { countWord, courses, filterAssignments, plural, type Filter } from '@/data/logic';
import { useStore } from '@/data/store';
import { fonts, space } from '@/theme/tokens';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'returned', label: 'Returned' },
];

export default function ClassroomScreen() {
  const { view = 'assignments' } = useLocalSearchParams<{ view?: 'assignments' | 'courses' }>();
  return (
    <>
      <SubNav
        value={view}
        onChange={(value) => router.setParams({ view: value })}
        options={[
          { value: 'assignments', label: 'Assignments' },
          { value: 'courses', label: 'Courses' },
        ]}
      />
      <DataGate area="classroom">{view === 'courses' ? <Courses /> : <Assignments />}</DataGate>
    </>
  );
}

function Assignments() {
  const { assignments, today, mode } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const items = filterAssignments(assignments, filter, today);
  const active = assignments.length;
  const classes = courses(assignments).length;

  return (
    <Screen>
      <StaleNotice />
      <Text variant="title" accessibilityRole="header">
        Classroom
      </Text>
      <Text variant="subtitle" color="textMuted">
        {countWord(active)} {mode === 'demo' ? 'active ' : ''}
        {plural(active, 'assignment')} across{' '}
        {countWord(classes).toLowerCase()} {classes === 1 ? 'class' : 'classes'}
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
            </Pressable>
          ))}
        </View>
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

function Courses() {
  const { assignments } = useStore();
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Courses
      </Text>
      <Text variant="subtitle" color="textMuted">
        Your connected classes
      </Text>
      {courses(assignments).map((c) => (
        <Card key={c.name} title={c.name}>
          <Text variant="meta" color="textMuted">
            {c.sources.join(' and ')} · {c.count} {plural(c.count, 'assignment')}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space.lg },
  filter: { minHeight: 36, justifyContent: 'center' },
});
