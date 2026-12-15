import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/data-states';
import { Text } from '@/components/text';
import { Button, Card, Chip, Screen } from '@/components/ui';
import { defaultEstimates } from '@/data/demo';
import { DEFAULT_ESTIMATE, durationLabel, totalMinutes } from '@/data/intelligence';
import { dueLabel } from '@/data/logic';
import { useStore } from '@/data/store';
import { fonts, space } from '@/theme/tokens';

// Sample figures from the design, shown for the demo records only.
const AVAILABLE_TODAY = 105;
const DEMO_DETAIL = {
  range: '35–60 min range',
  steps: [
    ['10 min', 'Organize results'],
    ['20 min', 'Graph and analyze'],
    ['15 min', 'Write conclusion and review'],
  ],
};
const STEP = 5;

export function Analysis() {
  const { assignments, estimates, setEstimate, proposals, mode, today } = useStore();
  const [editing, setEditing] = useState(false);
  const focus = assignments.find((a) => a.id === proposals[0]?.assignmentId);

  if (!focus) {
    return (
      <Screen>
        <EmptyState
          title="No plan to suggest"
          detail="There is no upcoming work waiting for a study block."
          action="View assignments"
          onPress={() => router.navigate('/classroom')}
        />
      </Screen>
    );
  }

  const demo = mode === 'demo';
  const minutes = estimates[focus.id] ?? DEFAULT_ESTIMATE;
  const edited = minutes !== (demo ? defaultEstimates[focus.id] : DEFAULT_ESTIMATE);
  const due = focus.due?.date === today ? 'today' : dueLabel(focus.due, today);

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Intelligence
      </Text>
      <Text color="textMuted">Understand your workload before planning.</Text>

      <Card>
        <Chip label={demo ? 'Sample estimate' : 'Default estimate'} />
        <View style={styles.columns}>
          <Figure label="Total effort" value={durationLabel(totalMinutes(proposals, estimates))} />
          {demo ? (
            <Figure label="Available today" value={durationLabel(AVAILABLE_TODAY)} />
          ) : null}
        </View>
      </Card>

      <Card title={`${focus.title} • ${durationLabel(minutes)}`}>
        <Text color="textMuted">
          {edited ? 'Your estimate' : demo ? DEMO_DETAIL.range : 'Default length'} • Due{' '}
          {due}
        </Text>
        {demo && !edited
          ? DEMO_DETAIL.steps.map(([time, task]) => (
              <Text key={task}>
                {time} · {task}
              </Text>
            ))
          : null}
        {editing ? (
          <View style={styles.stepper}>
            <Button
              label={`− ${STEP} min`}
              outline
              disabled={minutes <= STEP}
              onPress={() => setEstimate(focus.id, minutes - STEP)}
            />
            <Button
              label={`+ ${STEP} min`}
              outline
              disabled={minutes >= 240}
              onPress={() => setEstimate(focus.id, minutes + STEP)}
            />
          </View>
        ) : null}
        <Button
          label={editing ? 'Done' : 'Edit estimate'}
          outline
          onPress={() => setEditing(!editing)}
        />
      </Card>

      <Card title="Why this estimate?">
        <Text color="textMuted">
          {demo
            ? 'Instructions require a table, graph and conclusion. Prior timing and rubric unavailable.'
            : 'Talon has no timing history for your work yet, so each block starts at 45 minutes.'}
        </Text>
        <Chip label="Limited evidence" />
      </Card>

      <Button label="Review suggested plan" onPress={() => router.push('/intelligence/review')} />
    </Screen>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.figure}>
      <Text variant="meta" color="textMuted">
        {label}
      </Text>
      <Text variant="heading" style={{ fontFamily: fonts.display }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: space.md },
  figure: { flex: 1, gap: space.xs },
  stepper: { flexDirection: 'row', gap: space.sm },
});
