import { useLocalSearchParams, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AssignmentList } from '@/components/assignment-list';
import { Text } from '@/components/text';
import { Card, Screen, SubNav } from '@/components/ui';
import { assignments, DEMO_TODAY } from '@/data/demo';
import { countWord, courses, filterAssignments, plural, type Filter } from '@/data/logic';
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
      {view === 'courses' ? <Courses /> : <Assignments />}
    </>
  );
}

function Assignments() {
  const [filter, setFilter] = useState<Filter>('all');
  const items = filterAssignments(assignments, filter, DEMO_TODAY);
  const active = assignments.length;
  const classes = courses(assignments).length;

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Classroom
      </Text>
      <Text variant="subtitle" color="textMuted">
        {countWord(active)} active {plural(active, 'assignment')} across{' '}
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
        ) : (
          <Text color="textMuted">No assignments in this view.</Text>
        )}
      </Card>
    </Screen>
  );
}

function Courses() {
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
            {c.source} · {c.count} {plural(c.count, 'assignment')}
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
