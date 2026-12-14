import { router, useLocalSearchParams } from 'expo-router';

import { Text } from '@/components/text';
import { Button, Card, Divider, Screen, SubNav } from '@/components/ui';
import { assignments, DEMO_TODAY } from '@/data/demo';
import { dateHeading, dueLabel, isUrgent, timeRange } from '@/data/logic';
import { useStore } from '@/data/store';

export default function AssignmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = assignments.find((a) => a.id === id);
  const back = () => router.navigate('/classroom');
  const { blocks } = useStore();
  const mine = blocks
    .filter((b) => b.assignmentId === id)
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));

  return (
    <>
      <SubNav
        value="assignments"
        onChange={(view) => router.navigate({ pathname: '/classroom', params: { view } })}
        options={[
          { value: 'assignments', label: 'Assignments' },
          { value: 'courses', label: 'Courses' },
        ]}
      />
      <Screen>
        {item ? (
          <>
            <Text variant="title" accessibilityRole="header">
              {item.title}
            </Text>
            <Text variant="label">
              {item.course} / {item.source}
            </Text>
            <Text variant="label" color={isUrgent(item, DEMO_TODAY) ? 'error' : 'text'}>
              {item.due ? `Due ${lowerToday(dueLabel(item.due, DEMO_TODAY))}` : 'No due date'}
            </Text>
            <Text variant="subtitle" color="textMuted">
              {item.status === 'returned' ? 'Returned' : 'Not submitted'}
            </Text>
            <Divider />
            <Card title="Instructions">
              <Text>{item.instructions ?? `No instructions in this demo record.`}</Text>
            </Card>
            <Card title={mine.length > 1 ? 'Study blocks' : 'Study block'}>
              {mine.length ? (
                mine.map((b) => (
                  <Text key={b.id} variant="label">
                    {blockDay(b.date)}, {timeRange(b.start, b.end)}
                  </Text>
                ))
              ) : (
                <Text variant="label">None scheduled.</Text>
              )}
              <Button
                label="View in planner"
                outline
                onPress={() =>
                  router.navigate({
                    pathname: '/planner',
                    params: { date: mine[0]?.date ?? item.due?.date ?? DEMO_TODAY, view: 'week' },
                  })
                }
              />
            </Card>
            <Button label="Back to assignments" outline onPress={back} />
            <Text variant="meta" color="textMuted">
              Source: {item.source}. Open the original LMS to submit.
            </Text>
          </>
        ) : (
          <>
            <Text variant="heading">That assignment isn’t here.</Text>
            <Button label="Back to assignments" onPress={back} />
          </>
        )}
      </Screen>
    </>
  );
}

const lowerToday = (label: string) => label.replace(/^Today/, 'today');
const blockDay = (date: string) => (date === DEMO_TODAY ? 'Today' : dateHeading(date));
