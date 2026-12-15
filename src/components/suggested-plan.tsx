import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { defaultEstimates, proposals as demoProposals } from '@/data/demo';
import {
  DEFAULT_ESTIMATE,
  durationLabel,
  planItems,
  shortestBreak,
  totalMinutes,
  type PlanItem,
} from '@/data/intelligence';
import { plural, timeRange } from '@/data/logic';
import { longDate, saveStamp } from '@/data/planner';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { EmptyState } from './data-states';
import { Text } from './text';
import { Button, Card, Chip, TextLink } from './ui';

// Sample figures from the design, shown for the demo records only.
const AVAILABLE_TODAY = 105;
const DEMO_WHY: Record<string, string> = {
  'lab-report':
    'Range 35 to 60 min: organize results (10), graph and analyze (20), write and review (15). The instructions require a table, graph and conclusion. Prior timing and rubric are unavailable.',
};
const STEP = 5;

export function SuggestedPlan() {
  const { assignments, blocks, estimates, setEstimate, proposals, addBlock, mode, today } =
    useStore();
  const [skipped, setSkipped] = useState<string[]>([]);
  const items = planItems(proposals, blocks, estimates, assignments);

  if (!items.length) {
    return (
      <EmptyState
        title="No plan to suggest"
        detail="When upcoming assignments are available, Talon can propose study blocks based on deadlines."
        action="View assignments"
        onPress={() => router.navigate('/classroom')}
      />
    );
  }

  const demo = mode === 'demo';
  const chosen = items.filter((i) => i.status === 'new' && !skipped.includes(i.assignmentId));
  const fresh = items.filter((i) => i.status === 'new').length;
  const gap = shortestBreak(items);
  const untimed = assignments.filter(
    (a) => a.due && !a.due.time && items.some((i) => i.status === 'new' && i.assignmentId === a.id),
  );
  const toggle = (id: string) =>
    setSkipped((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  const toWeek = (extra: { added?: string; count?: string }) =>
    router.setParams({ view: 'week', date: today, ...extra });
  const save = () => {
    if (!chosen.length) return;
    chosen.forEach(({ assignmentId, date, start, end }) =>
      addBlock({ assignmentId, date, start, end }),
    );
    toWeek({ added: saveStamp(), count: String(chosen.length) });
  };

  return (
    <>
      <Card>
        <Chip label={demo ? 'Sample estimates' : 'Default estimates'} />
        <View style={styles.columns}>
          <Figure
            label="Total effort"
            value={durationLabel(totalMinutes(demo ? demoProposals : proposals, estimates))}
          />
          {demo ? (
            <Figure label="Available today" value={durationLabel(AVAILABLE_TODAY)} />
          ) : null}
        </View>
      </Card>

      {items.map((item) => (
        <Suggestion
          key={item.assignmentId}
          item={item}
          included={!skipped.includes(item.assignmentId)}
          onToggle={() => toggle(item.assignmentId)}
          minutes={estimates[item.assignmentId] ?? DEFAULT_ESTIMATE}
          onChange={(minutes) => setEstimate(item.assignmentId, minutes)}
          why={
            demo
              ? (DEMO_WHY[item.assignmentId] ??
                'A sample estimate. There is no timing history for this work yet.')
              : `Talon has no timing history for your work yet, so each block starts at ${DEFAULT_ESTIMATE} minutes.`
          }
          edited={
            (estimates[item.assignmentId] ?? DEFAULT_ESTIMATE) !==
            (demo ? defaultEstimates[item.assignmentId] : DEFAULT_ESTIMATE)
          }
        />
      ))}

      {fresh ? (
        <>
          <Text variant="subtitle" color="textMuted">
            Suggested blocks don’t overlap saved ones.
            {gap === null ? '' : ` Shortest break between blocks: ${gap} min.`}
          </Text>
          {untimed.map((a) => (
            <Text key={a.id} variant="subtitle" color="textMuted">
              {a.course} due time unknown. Verify it in the LMS.
            </Text>
          ))}
          <Button
            label={`Save ${chosen.length} ${plural(chosen.length, 'block')}`}
            onPress={save}
            disabled={!chosen.length}
          />
          <Text variant="meta" color="textMuted">
            Only Talon study blocks change. No LMS submission or grade changes.
          </Text>
        </>
      ) : (
        <Card title="Nothing left to add">
          <Text color="textMuted">Every suggestion is saved or clashes with your schedule.</Text>
          <Button label="View week" outline onPress={() => toWeek({})} />
        </Card>
      )}
    </>
  );
}

function Suggestion({
  item,
  included,
  onToggle,
  minutes,
  onChange,
  why,
  edited,
}: {
  item: PlanItem;
  included: boolean;
  onToggle: () => void;
  minutes: number;
  onChange: (minutes: number) => void;
  why: string;
  edited: boolean;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const fresh = item.status === 'new';
  const on = fresh && included;

  return (
    <Card>
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text variant="item">{item.title}</Text>
          <Text variant="label" color="primary">
            {longDate(item.date).slice(0, 3)}, {timeRange(item.start, item.end)}
          </Text>
          <Text variant="meta" color={item.problem ? 'error' : 'textMuted'}>
            {item.status === 'planned' ? 'Already saved.' : (item.problem ?? item.note)}
          </Text>
        </View>
        {fresh ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={`Include ${item.title}`}
            accessibilityState={{ checked: on }}
            onPress={onToggle}
            style={[
              styles.toggle,
              { borderColor: colors.outline },
              on && { backgroundColor: colors.selected, borderColor: colors.selected },
            ]}>
            <Text variant="meta" color={on ? 'onSelected' : 'text'} style={styles.strong}>
              {on ? 'Included' : 'Include'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {item.status === 'planned' ? null : (
        <View style={styles.stepper}>
          <Button
            label={`− ${STEP}`}
            outline
            disabled={minutes <= STEP}
            onPress={() => onChange(minutes - STEP)}
          />
          <Text variant="label" style={styles.minutes}>
            {durationLabel(minutes)}
            {edited ? ' (yours)' : ''}
          </Text>
          <Button
            label={`+ ${STEP}`}
            outline
            disabled={minutes >= 240}
            onPress={() => onChange(minutes + STEP)}
          />
        </View>
      )}

      <TextLink label={open ? 'Hide reason' : 'Why this estimate?'} onPress={() => setOpen(!open)} />
      {open ? <Text color="textMuted">{why}</Text> : null}
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.flex}>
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
  flex: { flex: 1, minWidth: 0, gap: space.xs },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  minutes: { flex: 1, textAlign: 'center' },
  strong: { fontFamily: fonts.medium },
  toggle: {
    minHeight: 44,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderRadius: radius.control,
  },
});
