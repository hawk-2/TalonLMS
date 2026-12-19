import { router } from 'expo-router';
import Plus from 'lucide-react-native/icons/plus';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAnimatedRef } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Land, LandGroup } from '@/components/motion/land';
import { Press } from '@/components/motion/press';
import { Text } from '@/components/text';
import { TAB_SPACE } from '@/components/ui';
import { classColor } from '@/data/class-colors';
import { useFocus } from '@/data/focus-store';
import { DEFAULT_ESTIMATE } from '@/data/intelligence';
import { durationText } from '@/data/night';
import { longDate, weekDays } from '@/data/planner';
import { minuteOf, nextRound } from '@/data/rounds';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { AddSheet } from './add-sheet';
import { BlockSheet, type BlockAction } from './block-sheet';
import { usePlanDrag } from './drag';
import { buildEvening, busySpans, deadlinesFor, itemTitle, type Adjustment, type PlanItem } from './plan-day';
import { DragOverlay, Timeline } from './timeline';
import { MIDNIGHT, MORNING, MIN_LENGTH, resolveDrop, resolveResize, slotTimes, snap, STEP, timeLabel, type Span } from './timeline-math';
import { decorative } from './timeline-block';
import { Tray } from './tray';
import { WeekStrip } from './week-strip';

type Props = {
  initialDate?: string;
  initialAdd?: { assignment?: string };
  onRouteClose?: (date: string) => void;
};

function validDate(date: string | undefined) {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) ? date : undefined;
}

function useClock() {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return clock;
}

export function Planner({ initialDate, initialAdd, onRouteClose }: Props) {
  const store = useStore();
  const { assignments, courses, blocks, addBlock, updateBlock, removeBlock, status } = store;
  const focus = useFocus();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const clock = useClock();
  const tonight = nextRound(clock).id;
  const first = validDate(initialDate);
  const [selection, setSelection] = useState<{ date?: string; direction: number }>({ date: first, direction: 0 });
  const [picked, setPicked] = useState<{ item: PlanItem; open: boolean; version: number } | null>(null);
  const [add, setAdd] = useState<{ assignment?: string; open: boolean; version: number } | null>(
    initialAdd ? { ...initialAdd, open: true, version: 0 } : null,
  );
  const [notice, setNotice] = useState('');
  const root = useAnimatedRef<View>();
  const drag = usePlanDrag(root);

  const date = selection.date ?? tonight;
  const days = weekDays(date);
  const byId = new Map(assignments.map((assignment) => [assignment.id, assignment]));
  const classColors = new Map(courses.map((course) => [course, classColor(course, courses)]));
  const daysShown = days.map((day) => [day.date, buildEvening(
    day.date, blocks, day.date === tonight ? focus.plan?.blocks ?? [] : [], byId, focus.bedtime, focus.splits,
  )] as const);
  const evenings = new Map(daysShown);
  const evening = evenings.get(date) ?? buildEvening(date, blocks, [], byId, focus.bedtime, focus.splits);
  const todayItems = evenings.get(tonight)?.items
    ?? buildEvening(tonight, blocks, focus.plan?.blocks ?? [], byId, focus.bedtime, focus.splits).items;
  const { window, total, last } = evening;
  const dueHere = deadlinesFor(assignments, date);
  const dueLabels = new Map(dueHere.map(({ assignment, label }) => [assignment.id, label]));
  const items = evening.items.map((item) => ({ ...item, due: dueLabels.get(item.assignmentId ?? '') }));
  const busy = busySpans(items);
  const totals = Object.fromEntries(daysShown.map(([day, plan]) => [day, plan.total]));
  const scheduled = new Set([...todayItems, ...items].flatMap(({ assignmentId }) => assignmentId ? [assignmentId] : []));
  const unplanned = assignments.filter((assignment) => assignment.status === 'open' && !scheduled.has(assignment.id));
  // Each deadline shows once: on its block, on its chip in the tray, or here for work planned on another day.
  const waiting = new Set([...unplanned.map(({ id }) => id), ...items.map(({ assignmentId }) => assignmentId)]);
  const deadlines = dueHere.filter(({ assignment }) => !waiting.has(assignment.id));
  const leftOut = date === tonight && total > 0 && unplanned.some(({ id }) => dueLabels.has(id));
  const estimate = (id: string) => Math.max(MIN_LENGTH, snap(store.estimates[id] ?? DEFAULT_ESTIMATE));
  const clockMinute = minuteOf(clock);
  const now = date === tonight ? clockMinute + (clockMinute < MORNING ? MIDNIGHT : 0) : null;
  const feedback = status === 'loading' ? 'Loading your plan…'
    : status === 'error' ? 'Talon can’t load your classes.'
      : date === tonight && focus.planError ? 'Talon couldn’t build your plan.' : '';

  const openAssignment = (id: string) => router.push({ pathname: '/classroom/[id]', params: { id } }, { withAnchor: true });
  const closeBlock = () => setPicked((current) => current ? { ...current, open: false } : null);
  const closeAdd = () => {
    if (onRouteClose) onRouteClose(date);
    else setAdd((current) => current ? { ...current, open: false } : null);
  };
  const openAdd = (assignment?: string) => {
    if (!drag.flight.get()) setAdd((current) => ({ open: true, assignment, version: (current?.version ?? 0) + 1 }));
  };
  const openBlock = (item: PlanItem) => {
    setNotice('');
    setPicked((current) => ({ item, open: true, version: (current?.version ?? 0) + 1 }));
  };

  const place = (item: PlanItem, slot: Span): PlanItem => {
    const times = slotTimes(date, slot);
    if (item.id) {
      updateBlock(item.id, times);
      return { ...item, ...slot };
    }
    const id = addBlock({
      ...times,
      assignmentId: item.assignmentId,
      ...(item.part || item.segment ? { title: itemTitle(item) } : {}),
    });
    return { ...item, ...slot, id, key: id };
  };

  const adjust = (item: PlanItem, adjustment: Adjustment) => {
    const occupied = busySpans(items, item.key);
    const length = Math.max(MIN_LENGTH, item.end - item.start);
    const step = adjustment === 'earlier' || adjustment === 'shorter' ? -STEP : STEP;
    const desired = item.start + step;
    const slot = adjustment === 'shorter' || adjustment === 'longer'
      ? resolveResize(item, step, window, occupied)
      : resolveDrop(desired, length, {
        start: adjustment === 'later' ? Math.max(window.start, desired) : window.start,
        end: adjustment === 'earlier' ? Math.min(window.end, desired + length) : window.end,
      }, occupied);
    if (!slot || (item.start === slot.start && item.end === slot.end)) return null;
    return place(item, slot);
  };

  const actionsFor = (item: PlanItem): BlockAction[] => {
    const assignment = item.assignmentId ? byId.get(item.assignmentId) : undefined;
    const actions: BlockAction[] = [];
    if (assignment) {
      const open = assignment.status === 'open';
      if (date === tonight && open) {
        actions.push({
          name: 'start', label: 'Start', run: () => {
            if (focus.startFocus(assignment, item.part)) {
              closeBlock();
              router.push('/focus');
            } else {
              setNotice(focus.current
                ? 'Finish your current focus session before starting another.'
                : 'Talon could not start focus.');
            }
          },
        });
      }
      if (open && !focus.splits[assignment.id] && !focus.sessions.some((session) => session.assignmentId === assignment.id)) {
        actions.push({
          name: 'split', label: 'Split', run: () => {
            if (focus.canSplit(assignment.id) && focus.splitAssignment(assignment.id, 2)) closeBlock();
          },
        });
      }
      actions.push({
        name: 'assignment', label: 'Open assignment', run: () => {
          closeBlock();
          openAssignment(assignment.id);
        },
      });
    }
    const id = item.id;
    if (id) {
      actions.push({
        name: 'remove', label: item.assignmentId ? 'Give back to Talon' : 'Remove', run: () => {
          removeBlock(id);
          closeBlock();
        },
      });
    }
    return actions;
  };

  const select = (next: string) => {
    if (next === date || drag.flight.get()) return;
    setNotice('');
    setSelection({ date: next, direction: next > date ? 1 : -1 });
  };

  return (
    <View
      ref={root}
      collapsable={false}
      style={[styles.page, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + TAB_SPACE + space.sm }]}>
      <LandGroup>
        <Land order={0} style={styles.header}>
          <View style={styles.heading}>
            <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">
              {date === tonight ? 'Tonight' : longDate(date).split(',')[0]}
            </Text>
            <Text variant="subtitle" numberOfLines={1} adjustsFontSizeToFit>
              {total ? `${durationText(total)}, done by ${timeLabel(last)}` : 'Nothing planned yet'}
            </Text>
          </View>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Add a block"
            haptic
            onPress={() => openAdd()}
            style={[styles.add, { backgroundColor: colors.primary }]}>
            <View {...decorative} style={styles.addTarget}><Plus size={24} color={colors.onPrimary} /></View>
          </Press>
        </Land>
        <Land order={1}>
          <WeekStrip days={days} date={date} totals={totals} onSelect={select} />
        </Land>
        {feedback || (notice && !picked?.open) ? (
          <View style={styles.feedback}>
            <Text variant="meta" accessibilityLiveRegion="polite">{feedback || notice}</Text>
            {status === 'error' ? (
              <Press accessibilityRole="button" accessibilityLabel="Try again" onPress={() => void store.refresh()}>
                <Text variant="label" color="primary" style={styles.retry}>Try again</Text>
              </Press>
            ) : null}
          </View>
        ) : null}
        {deadlines.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.deadlineStrip}
            contentContainerStyle={styles.deadlines}>
            {deadlines.map(({ assignment, label }) => (
              <Press
                key={assignment.id}
                accessibilityRole="link"
                accessibilityLabel={`${assignment.title}, ${label}`}
                onPress={() => openAssignment(assignment.id)}
                style={[styles.deadline, { backgroundColor: colors.surface }]}>
                <View style={styles.deadlineContent}>
                  <View {...decorative} style={[styles.square, { backgroundColor: classColors.get(assignment.course) }]} />
                  <View style={styles.deadlineWords}>
                    <Text variant="meta" numberOfLines={1}>{assignment.title}</Text>
                    <Text variant="meta" color="primary" numberOfLines={1}>{label}</Text>
                  </View>
                </View>
              </Press>
            ))}
          </ScrollView>
        ) : null}
        <Land order={2} style={styles.timeline}>
          <Timeline
            key={date}
            items={items}
            window={window}
            now={now}
            empty={date > tonight ? 'Talon plans each day when it starts' : 'Your evening is open'}
            direction={selection.direction}
            classColors={classColors}
            drag={drag}
            onOpen={openBlock}
            onDrop={place}
            onAdjust={(item, change) => {
              if (!adjust(item, change)) setNotice('No room to make that change.');
              else setNotice('');
            }}
            actionsFor={actionsFor}
          />
        </Land>
        {unplanned.length ? (
          <Land order={3}>
            <Tray
              assignments={[...unplanned].sort((a, b) => Number(dueLabels.has(b.id)) - Number(dueLabels.has(a.id)))}
              due={dueLabels}
              note={leftOut ? `Talon stops at ${durationText(focus.nightlyCap)} of work a night, or at your bedtime. Drag in more if you need it.` : undefined}
              classColors={classColors}
              estimate={estimate}
              window={window}
              busy={busy}
              drag={drag}
              onDrop={place}
              onChoose={(assignment) => openAdd(assignment.id)}
            />
          </Land>
        ) : null}
      </LandGroup>
      <DragOverlay drag={drag} />
      {picked ? (
        <BlockSheet
          key={picked.version}
          initial={picked.item}
          open={picked.open}
          error={notice || null}
          onClose={closeBlock}
          onAdjust={adjust}
          actionsFor={actionsFor}
        />
      ) : null}
      {add ? (
        <AddSheet
          key={add.version}
          date={date}
          open={add.open}
          initialAssignment={add.assignment}
          window={window}
          busy={busy}
          estimate={estimate}
          opening={snap(Math.max(window.start, now === null ? Math.max(last, 17 * 60) : now + STEP))}
          onClose={closeAdd}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, paddingHorizontal: space.lg, gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heading: { flex: 1, minWidth: 0 },
  add: { width: 48, height: 48, borderRadius: 24 },
  addTarget: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  timeline: { flex: 1, minHeight: 0 },
  feedback: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  retry: { minHeight: 44, textAlignVertical: 'center' },
  deadlineStrip: { flexGrow: 0, flexShrink: 0 },
  deadlines: { alignItems: 'center', gap: space.sm },
  deadline: { borderRadius: space.sm, maxWidth: 220 },
  deadlineContent: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
  },
  deadlineWords: { flexShrink: 1, minWidth: 0 },
  square: { width: 8, height: 8 },
});
