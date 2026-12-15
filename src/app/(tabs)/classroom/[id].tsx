import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Linking } from 'react-native';

import { SubmissionCard } from '@/components/submission-card';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen, SubNav } from '@/components/ui';
import { dateHeading, dueLabel, isUrgent, timeRange } from '@/data/logic';
import { NATIVE_ID, useStore } from '@/data/store';

export default function AssignmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = () => router.navigate('/classroom');
  const { assignments, blocks, today, mode, markSeen } = useStore();
  // Opening returned work clears its dot once you leave.
  useFocusEffect(
    useCallback(
      () => () => {
        if (id) markSeen([id]);
      },
      [id, markSeen],
    ),
  );
  const item = assignments.find((a) => a.id === id);
  const native = mode === 'demo' && id === NATIVE_ID;
  const mine = blocks
    .filter((b) => b.assignmentId === id)
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));

  return (
    <>
      <SubNav
        value="assignments"
        onChange={(view) => router.dismissTo({ pathname: '/classroom', params: { view } })}
        options={[
          { value: 'assignments', label: 'Assignments' },
          { value: 'announcements', label: 'Announcements' },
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
            <Text variant="label" color={isUrgent(item, today) ? 'error' : 'text'}>
              {item.due ? `Due ${lowerToday(dueLabel(item.due, today))}` : 'No due date'}
              {item.points ? ` • ${item.points} points` : ''}
            </Text>
            {native ? null : (
              <Text variant="subtitle" color="textMuted">
                {item.status === 'returned' ? 'Returned' : 'Not submitted'}
              </Text>
            )}
            {item.url ? (
              <Button
                label={`Open in ${item.source}`}
                onPress={() => Linking.openURL(item.url!).catch(() => {})}
              />
            ) : native ? null : (
              <Text variant="meta" color="textMuted">
                {mode === 'demo'
                  ? `Demo records have no web page. Connected ${item.source} work links to it here.`
                  : `${item.source} sent no link for this assignment.`}
              </Text>
            )}
            <Divider />
            <Card title="Instructions">
              <Text>{item.instructions ?? 'No instructions were provided.'}</Text>
              {item.resources?.map((name) => (
                <Text key={name} variant="label">
                  {name}
                </Text>
              ))}
            </Card>
            {native ? <SubmissionCard /> : null}
            <Card title={mine.length > 1 ? 'Study blocks' : 'Study block'}>
              {mine.length ? (
                mine.map((b) => (
                  <Text key={b.id} variant="label">
                    {b.date === today ? 'Today' : dateHeading(b.date)}, {timeRange(b.start, b.end)}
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
                    params: { date: mine[0]?.date ?? item.due?.date ?? today, view: 'week' },
                  })
                }
              />
            </Card>
            <Button label="Back to assignments" outline onPress={back} />
            <Text variant="meta" color="textMuted">
              {native
                ? 'Demo only. Nothing is uploaded or sent to a teacher.'
                : `Source: ${item.source}. Open the original LMS to submit.`}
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
