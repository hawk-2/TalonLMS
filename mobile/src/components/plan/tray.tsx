import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useAnimatedStyle } from 'react-native-reanimated';

import { Text } from '@/components/text';
import type { Assignment } from '@/data/types';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { useBlockDrag, type PlanDrag } from './drag';
import type { PlanItem } from './plan-day';
import { decorative } from './timeline-block';
import { type Span } from './timeline-math';

type TrayProps = {
  assignments: Assignment[];
  /** When it's due, for the assignments due this evening. */
  due: Map<string, string>;
  /** Why work due this evening was left out. */
  note?: string;
  classColors: Map<string, string>;
  estimate: (id: string) => number;
  window: Span;
  busy: Span[];
  drag: PlanDrag;
  onDrop: (item: PlanItem, slot: Span) => void;
  onChoose: (assignment: Assignment) => void;
};

export function Tray({ assignments, due, note, classColors, estimate, window, busy, drag, onDrop, onChoose }: TrayProps) {
  const colors = useColors();
  const scroller = useNativeGesture({});
  if (!assignments.length) return null;

  return (
    <View style={[styles.tray, { backgroundColor: colors.surface }]}>
      <View style={styles.words}>
        <Text variant="label" accessibilityRole="header">Not planned yet</Text>
        {note ? <Text variant="meta" color="textMuted">{note}</Text> : null}
      </View>
      <GestureDetector gesture={scroller}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.scroll}
          contentContainerStyle={styles.row}>
          {assignments.map((assignment) => (
            <TrayChip
              key={assignment.id}
              assignment={assignment}
              due={due.get(assignment.id)}
              color={classColors.get(assignment.course) ?? colors.textMuted}
              length={estimate(assignment.id)}
              window={window}
              busy={busy}
              drag={drag}
              scroller={scroller}
              onDrop={onDrop}
              onPress={() => onChoose(assignment)}
            />
          ))}
        </ScrollView>
      </GestureDetector>
    </View>
  );
}

function TrayChip({ assignment, due, color, length, window, busy, drag, scroller, onDrop, onPress }: {
  assignment: Assignment;
  due?: string;
  color: string;
  length: number;
  window: Span;
  busy: Span[];
  drag: PlanDrag;
  scroller: ReturnType<typeof useNativeGesture>;
  onDrop: TrayProps['onDrop'];
  onPress: () => void;
}) {
  const colors = useColors();
  const item: PlanItem = {
    key: `tray:${assignment.id}`,
    assignmentId: assignment.id,
    title: assignment.title,
    course: assignment.course,
    kind: 'work',
    start: window.start,
    end: window.start + length,
  };
  const host = useAnimatedRef<View>();
  const gesture = useBlockDrag({ drag, item, color, mode: 'tray', window, busy, scroller, host, onDrop });
  const { flight } = drag;
  const lifted = useAnimatedStyle(() => ({ opacity: flight.get()?.key === item.key ? 0.3 : 1 }));

  return (
    <GestureDetector gesture={gesture} touchAction="pan-x">
      <Animated.View ref={host} collapsable={false} style={lifted}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Choose a time for ${[assignment.title, assignment.course, due].filter(Boolean).join(', ')}`}
          onPress={() => { if (!flight.get()) onPress(); }}
          style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? colors.divider : colors.raised }]}>
          <View {...decorative} style={[styles.square, { backgroundColor: color }]} />
          <View style={styles.title}>
            <Text variant="label" numberOfLines={1}>{assignment.title}</Text>
            {due ? <Text variant="meta" color="primary" numberOfLines={1}>{due}</Text> : null}
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  tray: { gap: space.sm, paddingVertical: space.md, borderRadius: radius.card, overflow: 'hidden' },
  words: { paddingHorizontal: space.md },
  scroll: { flexGrow: 0 },
  row: { gap: space.sm, alignItems: 'stretch', paddingHorizontal: space.md },
  chip: {
    minWidth: 44,
    minHeight: 48,
    maxWidth: 224,
    paddingVertical: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.control,
  },
  square: { width: 8, height: 8 },
  title: { flexShrink: 1 },
});
