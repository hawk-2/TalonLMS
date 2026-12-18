import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle, useScrollOffset, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/text';
import { FADE, HEAVY } from '@/theme/motion';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import type { BlockAction } from './block-sheet';
import { GRID_BOTTOM, GRID_LEFT, GRID_RIGHT, GRID_TOP, type PlanDrag } from './drag';
import { busySpans, type Adjustment, type PlanItem } from './plan-day';
import { BlockPanel, BlockWords, TimelineBlock, decorative } from './timeline-block';
import { minutesToPoints, SCALE, timeLabel, type Span } from './timeline-math';

type Props = {
  items: PlanItem[];
  window: Span;
  now: number | null;
  empty: string;
  direction: number;
  classColors: Map<string, string>;
  drag: PlanDrag;
  onOpen: (item: PlanItem) => void;
  onDrop: (item: PlanItem, slot: Span) => void;
  onAdjust: (item: PlanItem, adjustment: Adjustment) => void;
  actionsFor: (item: PlanItem) => BlockAction[];
};

export function Timeline({
  items, window, now, empty, direction, classColors, drag, onOpen, onDrop, onAdjust, actionsFor,
}: Props) {
  const colors = useColors();
  const [viewportHeight, setViewportHeight] = useState(0);
  const positioned = useRef(false);
  const { viewport, scroll, offset, maxScroll, ghostStyle, reduce } = drag;
  useScrollOffset(scroll, offset);
  const scroller = useNativeGesture({});
  const entry = useSharedValue(0);
  const contentHeight = GRID_TOP + minutesToPoints(window.end - window.start, SCALE) + GRID_BOTTOM;

  useEffect(() => {
    entry.set(reduce ? withTiming(1, FADE) : withSpring(1, HEAVY));
  }, [entry, reduce]);

  useEffect(() => {
    const max = Math.max(0, contentHeight - viewportHeight);
    maxScroll.set(max);
    if (!viewportHeight || positioned.current || !scroll.current) return;
    const start = now === null ? 0 : GRID_TOP + minutesToPoints(now - window.start, SCALE) - viewportHeight / 8;
    const y = Math.min(max, Math.max(0, start));
    if (Platform.OS === 'web') {
      const node = scroll() as unknown as HTMLElement | null;
      if (node) node.scrollTop = y;
    } else {
      scroll.current.scrollTo({ y, animated: false });
    }
    offset.set(y);
    positioned.current = true;
  }, [contentHeight, maxScroll, now, offset, scroll, viewportHeight, window.start]);

  const slide = useAnimatedStyle(() => ({
    opacity: entry.get(),
    transform: [{ translateX: reduce ? 0 : direction * 56 * (1 - entry.get()) }],
  }));

  const topFade = useAnimatedStyle(() => ({ opacity: Math.min(1, offset.get() / 12) }));
  const onLayout = (event: LayoutChangeEvent) => setViewportHeight(event.nativeEvent.layout.height);
  const firstHour = Math.ceil(window.start / 60) * 60;
  const hours = Array.from(
    { length: Math.max(0, Math.floor((window.end - firstHour) / 60) + 1) },
    (_, index) => firstHour + index * 60,
  );

  return (
    <View ref={viewport} collapsable={false} onLayout={onLayout} style={[styles.panel, { backgroundColor: colors.surface }]}>
      <Animated.View style={[styles.full, slide]}>
        <GestureDetector gesture={scroller}>
          <Animated.ScrollView
            ref={scroll}
            style={styles.full}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            contentInsetAdjustmentBehavior="never"
            accessibilityLabel="Evening timeline">
            <View style={{ height: contentHeight }}>
              {hours.map((hour) => (
                // The current time takes the label's place when the two would touch.
                <HourLine key={hour} minute={hour} start={window.start} quiet={now !== null && Math.abs(now - hour) < 14} />
              ))}
              {items.map((item) => (
                <TimelineBlock
                  key={item.key}
                  item={item}
                  color={classColors.get(item.course) ?? colors.textMuted}
                  window={window}
                  busy={busySpans(items, item.key)}
                  drag={drag}
                  scroller={scroller}
                  onOpen={onOpen}
                  onDrop={onDrop}
                  onAdjust={onAdjust}
                  actions={item.kind === 'work' ? actionsFor(item) : []}
                />
              ))}
              {!items.some((item) => item.kind !== 'break') ? (
                <Text color="textMuted" variant="subtitle" style={[styles.empty, { top: GRID_TOP + space.xl + (now === null ? 0 : minutesToPoints(Math.max(0, now - window.start), SCALE)) }]}>{empty}</Text>
              ) : null}
              {now !== null && now >= window.start && now <= window.end ? (
                <HourLine minute={now} start={window.start} now />
              ) : null}
              <Animated.View
                {...decorative}
                pointerEvents="none"
                style={[styles.ghost, { borderColor: colors.primary, backgroundColor: colors.raised }, ghostStyle]}
              />
            </View>
          </Animated.ScrollView>
        </GestureDetector>
        <Animated.View {...decorative} pointerEvents="none" style={[styles.fade, topFade]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="plan-top-fade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.surface} stopOpacity={1} />
                <Stop offset="1" stopColor={colors.surface} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#plan-top-fade)" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function HourLine({ minute, start, now = false, quiet = false }: { minute: number; start: number; now?: boolean; quiet?: boolean }) {
  const colors = useColors();
  const label = timeLabel(minute);
  return (
    <View
      pointerEvents="none"
      accessible={now}
      accessibilityLabel={now ? `Now, ${label}` : undefined}
      importantForAccessibility={now ? 'yes' : 'no-hide-descendants'}
      aria-hidden={!now}
      style={[
        styles.hour,
        { top: GRID_TOP + minutesToPoints(minute - start, SCALE) },
        now && styles.now,
      ]}>
      <Text
        variant="meta"
        maxFontSizeMultiplier={1.3}
        numberOfLines={1}
        color={now ? 'primary' : 'textMuted'}
        style={[styles.hourLabel, now && { backgroundColor: colors.surface }]}>
        {now ? label : quiet ? '' : label.replace(':00', '')}
      </Text>
      <View style={[styles.rule, { backgroundColor: now ? colors.primary : quiet ? 'transparent' : colors.divider }]} />
    </View>
  );
}

export function DragOverlay({ drag }: { drag: PlanDrag }) {
  const colors = useColors();
  const { source, minute, overlayStyle, overlayFill, overlayTag } = drag;
  if (!source) return null;
  const { item, color } = source;
  const restingHeight = source.mode === 'tray' ? 44 : minutesToPoints(item.end - item.start, SCALE);
  return (
    <Animated.View
      {...decorative}
      pointerEvents="none"
      style={[styles.floating, { height: restingHeight }, overlayStyle]}>
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.shadow, { shadowColor: colors.background }, overlayFill]}>
        <BlockPanel item={item} color={color} floating />
      </Animated.View>
      <BlockWords item={item} color={color} floating />
      <Animated.View style={[styles.tag, { backgroundColor: colors.primary }, overlayTag]}>
        <Text variant="label" color="onPrimary" numberOfLines={1} style={styles.tagText}>{timeLabel(minute)}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  panel: { flex: 1, minHeight: 0, borderRadius: radius.card, overflow: 'hidden' },
  hour: {
    position: 'absolute',
    left: space.sm,
    right: GRID_RIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    transform: [{ translateY: -10 }],
  },
  hourLabel: { width: GRID_LEFT - space.sm, paddingRight: space.xs },
  now: { zIndex: 2 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  empty: { position: 'absolute', left: GRID_LEFT, right: GRID_RIGHT },
  fade: { position: 'absolute', top: 0, left: 0, right: 0, height: 16 },
  ghost: {
    height: SCALE,
    transformOrigin: 'top',
    position: 'absolute',
    left: GRID_LEFT,
    right: GRID_RIGHT,
    borderWidth: 1,
    borderRadius: space.sm,
    borderStyle: 'dashed',
    zIndex: 3,
  },
  floating: { position: 'absolute', top: 0, left: 0, zIndex: 10 },
  shadow: {
    borderRadius: space.sm,
    transformOrigin: 'top left',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 6,
  },
  tagText: { fontVariant: ['tabular-nums'] },
  tag: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: radius.control,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
});
