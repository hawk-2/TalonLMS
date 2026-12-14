import { router } from 'expo-router';
import { useState } from 'react';

import { AgendaRow } from '@/components/agenda-row';
import { AssignmentList } from '@/components/assignment-list';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen, SubNav, TextLink } from '@/components/ui';
import { announcements, assignments, DEMO_TODAY } from '@/data/demo';
import { dateHeading, filterAssignments, needsStudyBlock, todaySummary } from '@/data/logic';
import { agendaFor } from '@/data/planner';
import { useStore } from '@/data/store';

export default function HomeScreen() {
  const [view, setView] = useState<'today' | 'announcements'>('today');
  return (
    <>
      <SubNav
        value={view}
        onChange={setView}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'announcements', label: 'Announcements' },
        ]}
      />
      {view === 'today' ? <Today /> : <Announcements />}
    </>
  );
}

function Today() {
  const upcoming = filterAssignments(assignments, 'upcoming', DEMO_TODAY).slice(0, 3);
  const { blocks } = useStore();
  const scheduled = agendaFor(DEMO_TODAY, blocks, assignments).filter((e) => e.kind === 'block');
  const unscheduled = needsStudyBlock(assignments, blocks, DEMO_TODAY);

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        {dateHeading(DEMO_TODAY)}
      </Text>
      <Text variant="subtitle" color="textMuted">
        {todaySummary(assignments, DEMO_TODAY)}
      </Text>

      <Card title="Upcoming assignments">
        {upcoming.length ? (
          <AssignmentList items={upcoming} />
        ) : (
          <Text color="textMuted">Nothing is coming up.</Text>
        )}
        <Divider />
        <TextLink label="All assignments" onPress={() => router.navigate('/classroom')} />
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
            <Button label="Review suggested plan" onPress={() => router.navigate({ pathname: '/intelligence', params: { view: 'plan' } })} />
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

function Announcements() {
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Announcements
      </Text>
      <Text variant="subtitle" color="textMuted">
        Updates from your classes
      </Text>
      {announcements.map((a) => (
        <Card key={a.id} title={a.course}>
          <Text color="textMuted">{a.text}</Text>
        </Card>
      ))}
    </Screen>
  );
}
