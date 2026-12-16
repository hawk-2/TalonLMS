import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Card, Divider } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import type { DayPlan } from '@/data/focus-types';
import { minutesBetween, timeRange } from '@/data/logic';
import { useStore } from '@/data/store';
import type { Assignment, StudyBlock } from '@/data/types';
import { fonts, space } from '@/theme/tokens';

import { useNow } from './use-now';

type Item = {
  key: string;
  title: string;
  start: string;
  end: string;
  kind: 'work' | 'break' | 'protected';
  assignmentId?: string;
  /** Placed by the student, not by the planner. */
  pinned: boolean;
};

/**
 * Everything on today's schedule in time order. The planner leaves the student's own study
 * blocks out of `plan.blocks`, so they're added here, and Now and Next come from this list
 * rather than from `plan.now` and `plan.next`.
 */
function dayItems(plan: DayPlan, pinned: StudyBlock[], assignments: Assignment[]): Item[] {
  const planned: Item[] = plan.blocks.map((b) => ({
    key: b.id,
    title: b.title,
    start: b.start,
    end: b.end,
    kind: b.kind,
    assignmentId: b.assignmentId,
    pinned: false,
  }));
  const own: Item[] = pinned.map((b) => ({
    key: b.id,
    title: b.title ?? assignments.find((a) => a.id === b.assignmentId)?.title ?? 'Study block',
    start: b.start,
    end: b.end,
    kind: 'work',
    assignmentId: b.assignmentId,
    pinned: true,
  }));
  return [...planned, ...own].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

function hhmm(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Now and next, work at risk, and the box for telling Talon about a change. */
export function FocusToday() {
  return (
    <>
      <NowNext />
      <AtRisk />
      <PlanChange />
    </>
  );
}

function NowNext() {
  const { assignments, blocks, today } = useStore();
  const { plan, planError, current, startFocus, error } = useFocus();
  const clock = hhmm(useNow(30_000));

  const items = plan
    ? dayItems(
        plan,
        blocks.filter((b) => b.date === today),
        assignments,
      )
    : [];
  const now = items.find((i) => i.start <= clock && clock < i.end);
  const next = items.find((i) => i.start > clock);
  const later = next ? items.slice(items.indexOf(next) + 1) : [];

  const begin = (item: Item) => {
    const assignment = assignments.find((a) => a.id === item.assignmentId);
    if (assignment && startFocus(assignment)) router.push('/focus');
  };
  const startable = (item: Item) =>
    item.kind === 'work' && assignments.some((a) => a.id === item.assignmentId && a.status === 'open');

  return (
    <Card title="Now and next">
      {planError ? (
        <Text color="error" accessibilityRole="alert">
          {planError}
        </Text>
      ) : null}
      {error ? (
        <Text color="error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      {current ? (
        <>
          <Text variant="label">Focusing on {current.title}</Text>
          <Button label="Resume session" onPress={() => router.push('/focus')} />
          <Divider />
        </>
      ) : null}

      {plan ? (
        <>
          <Text variant="label" color="primary">
            Now
          </Text>
          {now ? (
            <>
              <Text variant="heading">{now.title}</Text>
              <Text variant="subtitle" color="textMuted">
                {timeRange(now.start, now.end)} · {minutesBetween(now.start, now.end)} min
                {now.kind === 'break' ? ' break' : now.pinned ? ' · scheduled by you' : ''}
              </Text>
              {!current && startable(now) ? <Button label="Start" onPress={() => begin(now)} /> : null}
            </>
          ) : (
            <Text color="textMuted">Nothing is planned for right now.</Text>
          )}

          <Divider />
          <Text variant="label" color="primary">
            Next
          </Text>
          {next ? (
            <Row item={next} />
          ) : (
            <Text color="textMuted">Nothing else is planned for today.</Text>
          )}

          {later.length ? (
            <View style={styles.dim} accessibilityLabel="Later today, may still move">
              <Text variant="meta" color="textMuted">
                Later today. This can still move.
              </Text>
              {later.map((item) => (
                <Row key={item.key} item={item} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function Row({ item }: { item: Item }) {
  return (
    <View style={styles.row}>
      <Text variant="meta" color="textMuted" style={styles.time}>
        {timeRange(item.start, item.end)}
      </Text>
      <Text variant="label" style={styles.rowTitle}>
        {item.title}
      </Text>
    </View>
  );
}

function AtRisk() {
  const { assignments } = useStore();
  const { plan } = useFocus();
  const risky = (plan?.atRisk ?? [])
    .map((id) => assignments.find((a) => a.id === id))
    .filter((a): a is Assignment => Boolean(a));
  if (!risky.length) return null;
  return (
    <Card>
      <Text variant="heading" color="error" accessibilityRole="header">
        At risk
      </Text>
      {risky.map((a) => (
        <Text key={a.id} accessibilityRole="alert">
          {a.title} ({a.course}) may not fit before it is due.
        </Text>
      ))}
      <Text variant="meta" color="textMuted">
        Tell Talon below to raise today&apos;s limit or skip something else.
      </Text>
    </Card>
  );
}

function PlanChange() {
  const { applyChange } = useFocus();
  const typed = useRef('');
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ text: string; failed: boolean } | null>(null);

  const send = async () => {
    setBusy(true);
    setReply(null);
    try {
      const explanation = await applyChange(typed.current);
      setReply({ text: explanation, failed: false });
      typed.current = '';
      setResetKey((k) => k + 1);
    } catch (caught) {
      setReply({ text: caught instanceof Error ? caught.message : 'That change failed.', failed: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Tell Talon about a change">
      <TextField
        label="What changed?"
        hint='For example: "going to dinner for an hour" or "I only have 90 minutes tonight".'
        onChange={(text) => {
          typed.current = text;
        }}
        resetKey={resetKey}
      />
      {reply ? (
        <Text color={reply.failed ? 'error' : 'text'} accessibilityRole="alert">
          {reply.text}
        </Text>
      ) : null}
      <Button label={busy ? 'Updating' : 'Update plan'} outline onPress={send} disabled={busy} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
  time: { width: 112, fontFamily: fonts.medium },
  rowTitle: { flex: 1 },
  dim: { opacity: 0.55, gap: space.xs },
});
