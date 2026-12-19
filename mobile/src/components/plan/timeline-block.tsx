import Pin from 'lucide-react-native/icons/pin';
import { useEffect, useId } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native';
import { GestureDetector, type NativeGesture } from 'react-native-gesture-handler';
import Animated, {
  FadeOut, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';

import { mixHex } from '@/components/scene/sky';
import { Text } from '@/components/text';
import { FADE, HEAVY } from '@/theme/motion';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import type { BlockAction } from './block-sheet';
import { GRID_LEFT, GRID_RIGHT, GRID_TOP, useBlockDrag, type PlanDrag } from './drag';
import { ADJUSTMENTS, itemLabel, partLabel, type Adjustment, type PlanItem } from './plan-day';
import { minutesToPoints, rangeLabel, SCALE, timeLabel, type Span } from './timeline-math';

type BlockProps = {
  item: PlanItem;
  color: string;
  window: Span;
  busy: Span[];
  drag: PlanDrag;
  scroller: NativeGesture;
  onOpen: (item: PlanItem) => void;
  onDrop: (item: PlanItem, slot: Span) => void;
  onAdjust: (item: PlanItem, adjustment: Adjustment) => void;
  actions: BlockAction[];
};

export function TimelineBlock(props: BlockProps) {
  const { item, color, window, drag } = props;
  const reduce = useReducedMotion();
  const top = GRID_TOP + minutesToPoints(item.start - window.start, SCALE);
  const height = minutesToPoints(item.end - item.start, SCALE);
  const touchTop = Math.max(0, (44 - height) / 2);
  const tail = item.kind === 'work' ? 20 : 0;
  const position = useSharedValue(top - touchTop);
  const size = useSharedValue(height);
  const arrival = useSharedValue(0);
  const nudge = useSharedValue(0);
  const { flight, landing } = drag;

  useEffect(() => {
    arrival.set(reduce ? withTiming(1, FADE) : withSpring(1, HEAVY));
  }, [arrival, reduce]);
  useEffect(() => {
    position.set(reduce ? top - touchTop : withSpring(top - touchTop, HEAVY));
    size.set(reduce ? height : withSpring(height, HEAVY));
  }, [height, position, reduce, size, top, touchTop]);

  useAnimatedReaction(
    () => {
      const slot = landing.get();
      if (reduce || item.id || item.kind !== 'work' || !slot || flight.get()?.key === item.key) return 0;
      if (slot.start >= item.end || slot.end <= item.start) return 0;
      return slot.start + slot.end > item.start + item.end ? -8 : 8;
    },
    (next, previous) => {
      if (next !== previous) nudge.set(withSpring(next, HEAVY));
    },
  );

  const placement = useAnimatedStyle(() => {
    const progress = arrival.get();
    return {
      opacity: flight.get()?.key === item.key ? 0 : progress,
      transform: [{ translateY: position.get() + nudge.get() + (reduce ? 0 : 12 * (1 - progress)) }],
    };
  });
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: size.get() / height }] }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ translateY: size.get() - height }] }));
  if (item.kind === 'break' && item.end - item.start < 15) return null;

  return (
    <Animated.View
      exiting={FadeOut.duration(FADE.duration ?? 150)}
      pointerEvents="box-none"
      style={[styles.position, { height: touchTop + height + tail }, placement]}>
      <View pointerEvents="box-none" style={[styles.visual, { top: touchTop + (item.kind === 'event' || item.kind === 'protected' ? 1 : 0), height: item.kind === 'event' || item.kind === 'protected' ? Math.max(0, height - 2) : height }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fromTop, panelStyle]}>
          <BlockPanel item={item} color={color} />
        </Animated.View>
        <BlockWords item={item} color={color} />
      </View>
      {item.kind === 'work'
        ? <WorkControls {...props} height={height} visualBottom={touchTop + height} handleStyle={handleStyle} />
        : null}
    </Animated.View>
  );
}

function WorkControls({
  item, color, window, busy, drag, scroller, onOpen, onDrop, onAdjust, actions, height, visualBottom, handleStyle,
}: BlockProps & { height: number; visualBottom: number; handleStyle: ReturnType<typeof useAnimatedStyle> }) {
  const move = useBlockDrag({ item, color, window, busy, drag, scroller, onDrop, mode: 'move' });
  const resize = useBlockDrag({ item, color, window, busy, drag, scroller, onDrop, mode: 'resize' });
  const colors = useColors();
  const adjust = (event: AccessibilityActionEvent) => {
    const action = ADJUSTMENTS.find(({ name }) => name === event.nativeEvent.actionName);
    if (action) onAdjust(item, action.name);
    else actions.find(({ name }) => name === event.nativeEvent.actionName)?.run();
  };
  const open = () => {
    // Letting go of a dragged block is also a click on the web.
    if (!drag.flight.get()) onOpen(item);
  };

  return (
    <>
      <GestureDetector gesture={move} touchAction="none">
        <View
          collapsable={false}
          style={[styles.moveTarget, { height: Math.max(44, height) }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={itemLabel(item)}
            accessibilityHint="Opens block options"
            accessibilityActions={[...ADJUSTMENTS, ...actions.map(({ name, label }) => ({ name, label }))]}
            onAccessibilityAction={adjust}
            onPress={open}
            style={styles.pressTarget}
          />
        </View>
      </GestureDetector>
      <Animated.View pointerEvents="box-none" style={[styles.resizePosition, { top: Math.max(0, visualBottom - 24) }, handleStyle]}>
        <GestureDetector gesture={resize} touchAction="none">
          <View collapsable={false} style={styles.resizeTarget}>
            <Pressable
              accessibilityRole="adjustable"
              accessibilityLabel={`Length of ${itemLabel(item)}`}
              accessibilityHint="Adjusts the length in five minute steps"
              accessibilityValue={{ text: `${item.end - item.start} minutes` }}
              accessibilityActions={[
                { name: 'increment', label: 'Longer' },
                { name: 'decrement', label: 'Shorter' },
              ]}
              onAccessibilityAction={(event) => {
                const action = event.nativeEvent.actionName;
                if (action === 'increment') onAdjust(item, 'longer');
                if (action === 'decrement') onAdjust(item, 'shorter');
              }}
              onPress={open}
              style={styles.pressTarget}
            />
            <View
              {...decorative}
              pointerEvents="none"
              style={[styles.handle, { backgroundColor: item.id ? color : colors.textMuted }]}
            />
          </View>
        </GestureDetector>
      </Animated.View>
    </>
  );
}

export const decorative = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants',
  'aria-hidden': true,
} as const;

export function BlockPanel({ item, color, floating = false }: { item: PlanItem; color: string; floating?: boolean }) {
  const colors = useColors();
  const id = useId().replace(/[^\w-]/g, '');
  if (item.kind === 'break') return null;
  const work = item.kind === 'work';
  return (
    <View
      {...decorative}
      style={[
        styles.panel,
        {
          backgroundColor: work ? mixHex(colors.surface, color, floating ? 0.4 : item.id ? 0.34 : 0.11) : colors.surface,
        },
      ]}>
      {!work && !item.id?.startsWith('travel-') ? (
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <Pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse">
              <Line x1="0" y1="8" x2="8" y2="0" stroke={colors.divider} strokeWidth="1" />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      ) : null}
    </View>
  );
}

export function BlockWords({ item, color, floating = false }: { item: PlanItem; color?: string; floating?: boolean }) {
  const work = item.kind === 'work';
  const duration = item.end - item.start;
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const height = minutesToPoints(duration, SCALE);
  const compact = duration < 24 || floating || height < 38 * Math.min(fontScale, 1.3);
  const maxScale = Math.max(1, Math.min(1.3, height / 18));
  const segment = item.part ?? item.segment;
  const part = segment ? partLabel(segment) : '';
  if (!work) {
    return (
      <View pointerEvents="none" style={styles.fixedWords} accessible accessibilityLabel={itemLabel(item)}>
        <Text variant="meta" color={item.kind === 'break' || item.id?.startsWith('travel-') ? 'textMuted' : 'text'} numberOfLines={1}>
          {item.title}
        </Text>
      </View>
    );
  }
  return (
    <View
      {...decorative}
      pointerEvents="none"
      style={[styles.words, floating && styles.floatingWords, !item.id && !floating && styles.suggested]}>
      <View style={[styles.chip, { backgroundColor: color }]} />
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text variant={compact ? 'meta' : 'label'} numberOfLines={1} maxFontSizeMultiplier={maxScale} style={styles.title}>
            {item.title}
          </Text>
          {item.id && !floating ? <View style={styles.pin}><Pin size={12} color={colors.text} /></View> : null}
          {compact && !floating ? (
            <Text variant="meta" color="textMuted" numberOfLines={1} maxFontSizeMultiplier={maxScale} style={styles.part}>{timeLabel(item.start)}</Text>
          ) : null}
        </View>
        {!compact ? (
          <Text variant="meta" color="textMuted" numberOfLines={1}>
            {[rangeLabel(item), item.due?.toLowerCase() ?? (part ? part.toLowerCase() : item.course)].filter(Boolean).join(', ')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  position: { position: 'absolute', top: 0, left: GRID_LEFT, right: GRID_RIGHT },
  visual: { position: 'absolute', left: 0, right: 0 },
  fromTop: { transformOrigin: 'top' },
  panel: { flex: 1, borderRadius: space.sm, overflow: 'hidden' },
  words: {
    overflow: 'hidden',
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.sm,
    paddingRight: 36,
  },
  floatingWords: { paddingRight: space.sm },
  fixedWords: { overflow: 'hidden', position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', paddingHorizontal: space.sm },
  chip: { width: 8, height: 8 },
  copy: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  title: { flexShrink: 1, minWidth: 0 },
  part: { flexShrink: 0 },
  pin: { alignSelf: 'center' },
  suggested: { opacity: 0.88 },
  moveTarget: { position: 'absolute', left: 0, right: 44 },
  pressTarget: { flex: 1 },
  resizePosition: { position: 'absolute', right: 0, width: 44, height: 44 },
  resizeTarget: { width: 44, height: 44 },
  handle: { position: 'absolute', width: 20, height: 3, left: 12, top: 16, borderRadius: 2 },
});
