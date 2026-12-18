import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Card, Divider, TextLink } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { MAX_PARTS, MIN_PARTS, type DayPlan, type SessionPart } from '@/data/focus-types';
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
  kind: 'work' | 'break' | 'protected' | 'event';
  assignmentId?: string;
  /** Set on work for one part of a split assignment. */
  part?: SessionPart;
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
    part: b.part,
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

const partOf = (part: SessionPart) => `Part ${part.index} of ${part.count}`;

/** The title with its part, as in "Essay, part 2 of 3". */
const titled = (item: Item) => (item.part ? `${item.title}, ${partOf(item.part).toLowerCase()}` : item.title);

function hhmm(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Now and next, work at risk, and the box for telling Talon about a change. */
export function FocusToday() {
  return (
    <>
      <SurveyPrompt />
      <NowNext />
      <AtRisk />
      <PlanChange />
    </>
  );
}

/** Asks for the survey while the last day with sessions on this phone hasn't been answered. */
function SurveyPrompt() {
  const { surveyDue } = useFocus();
  if (!surveyDue) return null;
  return (
    <Card title="How did last night go?">
      <Text color="textMuted">3-minute survey</Text>
      <Button label="Take the survey" onPress={() => router.push('/survey')} />
    </Card>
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
    if (assignment && startFocus(assignment, item.part)) router.push('/focus');
  };
  const startable = (item: Item) =>
    item.kind === 'work' && assignments.some((a) => a.id === item.assignmentId && a.status === 'open');
  // The student's own study blocks stay as they placed them.
  const splittable = (item: Item): item is Item & { assignmentId: string } =>
    startable(item) && !item.pinned && item.assignmentId !== undefined;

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
              <Text variant="heading">{titled(now)}</Text>
              <Text variant="subtitle" color="textMuted">
                {timeRange(now.start, now.end)} · {minutesBetween(now.start, now.end)} min
                {now.kind === 'break' ? ' break' : now.kind === 'event' ? ' · from your calendar' : now.pinned ? ' · scheduled by you' : ''}
              </Text>
              {!current && startable(now) ? <Button label="Start" onPress={() => begin(now)} /> : null}
              {splittable(now) ? <SplitControl assignmentId={now.assignmentId} /> : null}
            </>
          ) : (
            <Text color="textMuted">Nothing is planned for right now.</Text>
          )}

          <Divider />
          <Text variant="label" color="primary">
            Next
          </Text>
          {next ? (
            <>
              <Row item={next} />
              {splittable(next) && next.assignmentId !== now?.assignmentId ? (
                <SplitControl assignmentId={next.assignmentId} />
              ) : null}
            </>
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
        {titled(item)}
      </Text>
    </View>
  );
}

/** Splits an assignment into 2 to 4 equal parts, and puts it back together before a part is started. */
function SplitControl({ assignmentId }: { assignmentId: string }) {
  const { splits, canSplit, canUnsplit, splitAssignment, unsplitAssignment } = useFocus();
  const count = splits[assignmentId];
  const choices = Array.from({ length: MAX_PARTS - MIN_PARTS + 1 }, (_, i) => MIN_PARTS + i);

  if (count) {
    return (
      <View style={styles.split}>
        <Text variant="meta" color="textMuted">
          Split into {count} equal parts.
        </Text>
        {canUnsplit(assignmentId) ? (
          <TextLink label="Undo split" onPress={() => unsplitAssignment(assignmentId)} />
        ) : null}
      </View>
    );
  }
  if (!canSplit(assignmentId)) return null;
  return (
    <View style={styles.split} accessibilityLabel="Split this assignment into equal parts">
      <Text variant="meta" color="textMuted">
        Split into
      </Text>
      {choices.map((n) => (
        <TextLink key={n} label={`${n} parts`} onPress={() => splitAssignment(assignmentId, n)} />
      ))}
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
  split: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
});
