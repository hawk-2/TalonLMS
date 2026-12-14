import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button, Card, Chip, Screen } from '@/components/ui';
import { assignments, defaultEstimates, DEMO_TODAY, proposals } from '@/data/demo';
import { durationLabel, totalMinutes } from '@/data/intelligence';
import { dueLabel } from '@/data/logic';
import { useStore } from '@/data/store';
import { fonts, space } from '@/theme/tokens';

// Sample figures from the design.
const AVAILABLE_TODAY = 105;
const FOCUS = {
  id: 'lab-report',
  range: '35–60 min range',
  steps: [
    ['10 min', 'Organize results'],
    ['20 min', 'Graph and analyze'],
    ['15 min', 'Write conclusion and review'],
  ],
};
const STEP = 5;

export function Analysis() {
  const { estimates, setEstimate } = useStore();
  const [editing, setEditing] = useState(false);
  const focus = assignments.find((a) => a.id === FOCUS.id)!;
  const minutes = estimates[FOCUS.id];
  const edited = minutes !== defaultEstimates[FOCUS.id];

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Intelligence
      </Text>
      <Text color="textMuted">Understand your workload before planning.</Text>

      <Card>
        <Chip label="Sample estimate" />
        <View style={styles.columns}>
          <Figure label="Total effort" value={durationLabel(totalMinutes(proposals, estimates))} />
          <Figure label="Available today" value={durationLabel(AVAILABLE_TODAY)} />
        </View>
      </Card>

      <Card title={`${focus.title} • ${durationLabel(minutes)}`}>
        <Text color="textMuted">
          {edited ? 'Your estimate' : FOCUS.range} • Due{' '}
          {dueLabel(focus.due, DEMO_TODAY).split(',')[0].toLowerCase()}
        </Text>
        {edited
          ? null
          : FOCUS.steps.map(([time, task]) => (
              <Text key={task}>
                {time} · {task}
              </Text>
            ))}
        {editing ? (
          <View style={styles.stepper}>
            <Button
              label={`− ${STEP} min`}
              outline
              disabled={minutes <= STEP}
              onPress={() => setEstimate(FOCUS.id, minutes - STEP)}
            />
            <Button
              label={`+ ${STEP} min`}
              outline
              disabled={minutes >= 240}
              onPress={() => setEstimate(FOCUS.id, minutes + STEP)}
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
          Instructions require a table, graph and conclusion. Prior timing and rubric unavailable.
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
