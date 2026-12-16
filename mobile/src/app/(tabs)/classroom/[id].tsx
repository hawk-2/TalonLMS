import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking } from 'react-native';

import { SelectField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen, SubNav } from '@/components/ui';
import { AccountError, updateAssignmentProgress } from '@/data/account';
import { dateHeading, dueLabel, isUrgent, timeRange } from '@/data/logic';
import { GATEWAY, useStore } from '@/data/store';
import type { Assignment, AssignmentProgress } from '@/data/types';

const progressLabels: Record<AssignmentProgress, string> = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  completed: 'Completed',
};
const progressOptions = Object.entries(progressLabels).map(([value, label]) => ({ value, label }));

const statusLabels: Record<Assignment['status'], string> = {
  open: 'Not submitted',
  submitted: 'Submitted',
  returned: 'Returned',
};

export default function AssignmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = () => router.navigate('/classroom');
  const { assignments, blocks, today, markSeen } = useStore();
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
            <Text variant="subtitle" color="textMuted">
              {statusLabels[item.status]}
            </Text>
            {item.url ? (
              <Button
                label={`Open in ${item.source}`}
                onPress={() => Linking.openURL(item.url!).catch(() => {})}
              />
            ) : (
              <Text variant="meta" color="textMuted">
                {`${item.source} sent no link for this assignment.`}
              </Text>
            )}
            <Divider />
            <ProgressCard item={item} />
            <Card title="Instructions">
              <Text>{item.instructions ?? 'No instructions were provided.'}</Text>
              {item.resources?.map((name) => (
                <Text key={name} variant="label">
                  {name}
                </Text>
              ))}
            </Card>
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
              {`Source: ${item.source}. Open the original LMS to submit.`}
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

/** Where the student is with a Blackbaud assignment, and a way to change it when Blackbaud allows. */
function ProgressCard({ item }: { item: Assignment }) {
  const { account, capabilities, setProgress } = useStore();
  const [choice, setChoice] = useState<AssignmentProgress>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const current = item.progress;
  if (!current) return null;

  const canChange =
    capabilities.updateProgress === true &&
    Boolean(account.blackbaud) &&
    item.id.startsWith('corvus:') &&
    item.hasStudentAssignment === true;
  const next = choice ?? current;

  const save = async () => {
    if (saving || next === current) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      // The current value goes along, so a screen that is out of date can't overwrite a newer change.
      const result = await updateAssignmentProgress(fetch, GATEWAY, account, item.id, next, current);
      setProgress(item.id, result.progress);
      setChoice(undefined);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof AccountError ? caught.message : 'Could not save your progress.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Your progress">
      {canChange ? (
        <>
          <SelectField
            label="Progress"
            options={progressOptions}
            value={next}
            onChange={(value) => {
              setChoice(value as AssignmentProgress);
              setSaved(false);
            }}
            disabled={saving}
          />
          <Button
            label={saving ? 'Saving…' : 'Save progress'}
            disabled={saving || next === current}
            onPress={() => void save()}
          />
        </>
      ) : (
        <Text>{progressLabels[current]}</Text>
      )}
      {error ? (
        <Text variant="label" color="error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {saved ? (
        <Text variant="label" color="primary" accessibilityLiveRegion="polite">
          Progress saved.
        </Text>
      ) : null}
    </Card>
  );
}

const lowerToday = (label: string) => label.replace(/^Today/, 'today');
