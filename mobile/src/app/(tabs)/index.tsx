import { router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AgendaRow } from '@/components/agenda-row';
import { AssignmentList } from '@/components/assignment-list';
import { DataGate, StaleNotice } from '@/components/data-states';
import { FocusToday } from '@/components/focus/today';
import { Text } from '@/components/text';
import { Button, Card, Divider, Dot, Screen, TextLink } from '@/components/ui';
import {
  dateHeading,
  filterAssignments,
  needsStudyBlock,
  newAnnouncements,
  todaySummary,
  workSummary,
} from '@/data/logic';
import { agendaFor } from '@/data/planner';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';

const SHOWN_ANNOUNCEMENTS = 3;

export default function HomeScreen() {
  return (
    <DataGate area="home">
      <Home />
    </DataGate>
  );
}

function Home() {
  const { assignments, announcements, blocks, seen, today } = useStore();
  const upcoming = filterAssignments(assignments, 'upcoming', today).slice(0, 3);
  const unseen = newAnnouncements(announcements, seen);
  const scheduled = agendaFor(today, blocks, assignments).filter((e) => e.kind === 'block');
  const unscheduled = needsStudyBlock(assignments, blocks, today);
  const summary = workSummary(assignments, today);
  const openAnnouncements = () =>
    router.navigate({ pathname: '/classroom', params: { view: 'announcements' } });

  return (
    <Screen>
      <StaleNotice />
      <Text variant="title" accessibilityRole="header">
        {dateHeading(today)}
      </Text>
      <Text variant="subtitle" color="textMuted">
        {todaySummary(assignments, today)}
      </Text>

      <Card>
        <View style={styles.figures}>
          <Figure value={summary.dueThisWeek} label="Due this week" />
          <Figure value={summary.finished} label="Submitted or returned" />
        </View>
      </Card>

      <FocusToday />

      <Card title="Upcoming assignments">
        {upcoming.length ? (
          <AssignmentList items={upcoming} />
        ) : (
          <Text color="textMuted">Nothing is coming up.</Text>
        )}
        <Divider />
        <TextLink label="All assignments" onPress={() => router.navigate('/classroom')} />
      </Card>

      <Card title="New announcements">
        {unseen.length ? (
          unseen.slice(0, SHOWN_ANNOUNCEMENTS).map((a, index) => (
            <Fragment key={a.id}>
              {index > 0 ? <Divider /> : null}
              <Pressable
                accessibilityRole="link"
                onPress={openAnnouncements}
                style={styles.announcement}>
                <View style={styles.course}>
                  <Dot />
                  <Text variant="item">{a.course}</Text>
                </View>
                <Text variant="subtitle" color="textMuted" numberOfLines={2}>
                  {a.text}
                </Text>
              </Pressable>
            </Fragment>
          ))
        ) : (
          <Text color="textMuted">You’ve seen everything posted.</Text>
        )}
        <TextLink label="All announcements" onPress={openAnnouncements} />
      </Card>

      <Card title="Today’s schedule">
        {scheduled.length ? (
          scheduled.map((entry) => <AgendaRow key={entry.key} entry={entry} />)
        ) : (
          <Text color="textMuted">No study blocks today.</Text>
        )}
        {unscheduled.length ? (
          <>
            <Divider />
            <Text variant="label">
              {unscheduled.map((a) => a.course).join(' and ')} still{' '}
              {unscheduled.length === 1 ? 'needs' : 'need'} a study block.
            </Text>
            <Button
              label="Review suggested plan"
              onPress={() => router.navigate({ pathname: '/planner', params: { view: 'suggested' } })}
            />
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="title">{value}</Text>
      <Text variant="subtitle" color="textMuted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', gap: space.md },
  figure: { flex: 1, gap: space.xs },
  announcement: { gap: space.xs, paddingVertical: space.sm },
  course: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
