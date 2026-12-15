import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SelectField, TimeField } from '@/components/fields';
import { PlannerNav } from '@/components/planner-nav';
import { Text } from '@/components/text';
import { Button, Screen } from '@/components/ui';
import { addMinutes, DEFAULT_ESTIMATE } from '@/data/intelligence';
import { needsStudyBlock, timeLabel } from '@/data/logic';
import { blockProblem, freeStart, longDate, parseTime, saveStamp, weekDays } from '@/data/planner';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';

export default function NewStudyBlockScreen() {
  const params = useLocalSearchParams<{ assignment?: string; date?: string }>();
  // Remounting on new params gives each visit a fresh form.
  return <Form key={`${params.assignment}-${params.date}`} {...params} />;
}

function Form(params: { assignment?: string; date?: string }) {
  const { assignments, blocks, addBlock, estimates, proposals, today } = useStore();
  const open = assignments.filter((a) => a.status === 'open');
  const days = weekDays(today).filter((d) => d.date >= today);

  const first =
    open.find((a) => a.id === params.assignment) ??
    needsStudyBlock(assignments, blocks, today)[0] ??
    open.find((a) => !blocks.some((b) => b.assignmentId === a.id)) ??
    open[0];
  const proposal = proposals.find((p) => p.assignmentId === first?.id && p.date >= today);
  const length = estimates[first?.id ?? ''] ?? DEFAULT_ESTIMATE;
  const initialDate = days.some((d) => d.date === params.date) ? params.date! : today;
  const from = freeStart(blocks, initialDate, proposal?.start ?? '17:00', length);
  const slot = { start: from, end: addMinutes(from, length) };

  const [assignmentId, setAssignmentId] = useState(first?.id ?? '');
  const [date, setDate] = useState(initialDate);
  const [startText, setStartText] = useState(timeLabel(slot.start));
  const [endText, setEndText] = useState(timeLabel(slot.end));

  const start = parseTime(startText);
  const end = parseTime(endText);
  const problem =
    !start || !end
      ? 'Enter times like 5:00 PM.'
      : blockProblem({ date, start, end }, blocks, assignments);

  const leave = (extra: { date?: string; added?: string; count?: string }) =>
    router.dismissTo({ pathname: '/planner', params: { view: 'week', ...extra } });

  const save = () => {
    if (problem || !assignmentId) return;
    addBlock({ assignmentId, date, start: start!, end: end! });
    leave({ date, added: saveStamp(), count: '1' });
  };

  return (
    <>
      <PlannerNav view="week" date={date} />
      <Screen>
        <Text variant="title" accessibilityRole="header">
          New study block
        </Text>
        <Text color="textMuted">Reserve time in your planner.</Text>
        {open.length ? (
          <>
            <SelectField
              label="Assignment"
              value={assignmentId}
              onChange={setAssignmentId}
              options={open.map((a) => ({ value: a.id, label: a.title }))}
            />
            <SelectField
              label="Date"
              value={date}
              onChange={setDate}
              options={days.map((d) => ({ value: d.date, label: longDate(d.date) }))}
            />
            <View style={styles.row}>
              <TimeField label="Start" value={startText} onChange={setStartText} invalid={!start} />
              <TimeField label="End" value={endText} onChange={setEndText} invalid={!end} />
            </View>
            <Text
              variant="subtitle"
              color={problem ? 'error' : 'textMuted'}
              accessibilityLiveRegion="polite">
              {problem ?? 'No overlap with existing study blocks.'}
            </Text>
            <View style={styles.row}>
              <Button label="Save study block" onPress={save} disabled={!!problem} />
              <Button label="Cancel" outline onPress={() => leave({ date })} />
            </View>
          </>
        ) : (
          <>
            <Text color="textMuted">There is no open work to schedule.</Text>
            <Button label="Back to planner" onPress={() => leave({})} />
          </>
        )}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
});
