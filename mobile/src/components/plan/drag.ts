import { useCallback, useState } from 'react';
import { Platform, type View } from 'react-native';
import {
  GestureStateManager,
  PointerType,
  useCompetingGestures,
  usePanGesture,
  type NativeGesture,
  type PanGestureActiveEvent,
} from 'react-native-gesture-handler';
import Animated, {
  measure,
  type AnimatedRef,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { tap, thud, tick } from '@/components/haptics';
import { DROP, FADE, FIRM } from '@/theme/motion';

import { type PlanItem } from './plan-day';
import {
  clamp, MIN_LENGTH, minutesToPoints, pointsToMinutes, resolveDrop, resolveResize, SCALE, snap, type Span,
} from './timeline-math';

export const GRID_LEFT = 68;
export const GRID_TOP = 24;
export const GRID_BOTTOM = 32;
export const GRID_RIGHT = 12;
const EDGE = 64;
const PRESS_DELAY = 220;
const WEB = Platform.OS === 'web';

function scrollTimeline(ref: AnimatedRef<Animated.ScrollView>, y: number) {
  'worklet';
  if (WEB) {
    const node = ref() as unknown as HTMLElement | null;
    if (node) node.scrollTop = y;
  } else {
    scrollTo(ref, 0, y, false);
  }
}

type Mode = 'move' | 'resize' | 'tray';
type Point = { x: number; y: number };
type DragSource = { item: PlanItem; color: string; mode: Mode };
type Flight = {
  key: string;
  mode: Mode;
  block: Span;
  window: Span;
  busy: Span[];
  viewport: { top: number; left: number; width: number; height: number };
  origin: Point;
  home: Point;
  width: number;
  baseHeight: number;
};

function proposedSlot(flight: Flight, pointer: Point, scroll: number) {
  'worklet';
  const { block, busy, home, mode, origin, viewport, window } = flight;
  const delta = pointer.y - origin.y;
  const duration = block.end - block.start;
  if (mode === 'resize') {
    const bottom = home.y + minutesToPoints(duration, SCALE) + delta;
    const end = window.start + pointsToMinutes(bottom - viewport.top + scroll - GRID_TOP, SCALE);
    return resolveResize(block, end - block.end, window, busy);
  }
  if (mode === 'tray' && (pointer.y < viewport.top || pointer.y > viewport.top + viewport.height
    || pointer.x < viewport.left || pointer.x > viewport.left + viewport.width)) return null;
  const top = home.y + delta;
  const start = window.start + pointsToMinutes(top - viewport.top + scroll - GRID_TOP, SCALE);
  return resolveDrop(start, duration, window, busy);
}

export function usePlanDrag(root: AnimatedRef<View>) {
  const reduce = useReducedMotion();
  const viewport = useAnimatedRef<View>();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const maxScroll = useSharedValue(0);
  const pointer = useSharedValue<Point>({ x: 0, y: 0 });
  const flight = useSharedValue<Flight | null>(null);
  const active = useSharedValue(false);
  const lift = useSharedValue(0);
  const visible = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const height = useSharedValue(1);
  const widthScale = useSharedValue(1);
  const [source, setSource] = useState<DragSource | null>(null);
  const [minute, setMinute] = useState(0);

  const autoScroll = useCallback(({ timeSincePreviousFrame }: { timeSincePreviousFrame: number | null }) => {
    'worklet';
    const current = flight.get();
    if (!current || !active.get() || !timeSincePreviousFrame) return;
    const finger = pointer.get();
    const { top, height: pageHeight, left, width } = current.viewport;
    if (finger.x < left || finger.x > left + width) return;
    const local = finger.y - top;
    if (local < -EDGE || local > pageHeight + EDGE || (current.mode === 'tray' && local > pageHeight)) return;
    const edge = Math.min(EDGE, pageHeight / 3);
    if (!edge) return;
    const speed = local < edge ? -clamp((edge - local) / edge, 0, 1)
      : clamp((local - pageHeight + edge) / edge, 0, 1);
    const next = clamp(offset.get() + speed * Math.min(32, timeSincePreviousFrame) * 0.48, 0, maxScroll.get());
    if (next !== offset.get()) {
      offset.set(next);
      scrollTimeline(scroll, next);
    }
  }, [active, flight, maxScroll, offset, pointer, scroll]);
  const frame = useFrameCallback(autoScroll, false);

  const startOverlay = (item: PlanItem, color: string, mode: Mode) => {
    setMinute(mode === 'resize' ? item.end : item.start);
    setSource({ item, color, mode });
    frame.setActive(true);
    tap();
  };

  const stopScrolling = () => frame.setActive(false);
  const clearOverlay = () => setSource(null);

  const landing = useDerivedValue(() => {
    const current = flight.get();
    return current && active.get() ? proposedSlot(current, pointer.get(), offset.get()) : null;
  });

  useAnimatedReaction(
    () => {
      const current = flight.get();
      if (!current || !active.get()) return null;
      const raw = current.home.y + pointer.get().y - current.origin.y - current.viewport.top + offset.get() - GRID_TOP;
      const length = current.mode === 'resize' ? current.block.end - current.block.start : 0;
      const value = current.window.start + pointsToMinutes(raw, SCALE) + length;
      return clamp(snap(value), current.window.start, current.window.end);
    },
    (next, previous) => {
      if (next === null || next === previous) return;
      scheduleOnRN(setMinute, next);
      if (previous !== null) scheduleOnRN(tick);
    },
  );

  const overlayStyle = useAnimatedStyle(() => {
    const current = flight.get();
    if (!current) return { opacity: 0 };
    const delta = pointer.get().y - current.origin.y;
    const scrollY = offset.get();
    const resizing = current.mode === 'resize';
    const top = resizing ? current.viewport.top + GRID_TOP
      + minutesToPoints(current.block.start - current.window.start, SCALE) - scrollY : current.home.y + delta;
    return {
      width: current.width,
      opacity: visible.get(),
      transform: [
        { translateX: active.get() ? current.home.x + (resizing ? 0 : pointer.get().x - current.origin.x) : x.get() },
        { translateY: (active.get() ? top : y.get()) - 3 * lift.get() },
        { scale: reduce ? 1 : 1 + lift.get() * 0.03 },
      ],
    };
  });

  const visibleHeight = useDerivedValue(() => {
    const current = flight.get();
    if (!current) return 1;
    if (!active.get() || current.mode !== 'resize') return height.get();
    const top = current.viewport.top + GRID_TOP
      + minutesToPoints(current.block.start - current.window.start, SCALE) - offset.get();
    return Math.max(minutesToPoints(MIN_LENGTH, SCALE),
      height.get() + current.home.y + pointer.get().y - current.origin.y - top);
  });

  const overlayFill = useAnimatedStyle(() => ({
    transform: [
      { scaleX: widthScale.get() },
      { scaleY: visibleHeight.get() / (flight.get()?.baseHeight ?? 1) },
    ],
  }));

  const overlayTag = useAnimatedStyle(() => ({
    transform: [{ translateY: flight.get()?.mode === 'resize' ? visibleHeight.get() + 4 : -32 }],
  }));

  const ghostStyle = useAnimatedStyle(() => {
    const current = flight.get();
    const slot = landing.get();
    if (!current || !slot) return { opacity: 0 };
    return {
      opacity: 1,
      transform: [
        { translateY: GRID_TOP + minutesToPoints(slot.start - current.window.start, SCALE) },
        { scaleY: (slot.end - slot.start) / 60 },
      ],
    };
  });

  return {
    root, viewport, scroll, offset, maxScroll, flight, active, pointer, lift, visible, x, y, height, widthScale,
    reduce, source, minute, startOverlay, stopScrolling, clearOverlay, overlayStyle, overlayFill, overlayTag, ghostStyle, landing,
  };
}

export type PlanDrag = ReturnType<typeof usePlanDrag>;

type GestureOptions = {
  drag: PlanDrag;
  item: PlanItem;
  color: string;
  mode: Mode;
  window: Span;
  busy: Span[];
  scroller?: NativeGesture;
  host?: AnimatedRef<View>;
  onDrop: (item: PlanItem, span: Span) => void;
};

export function useBlockDrag({ drag, item, color, mode, window, busy, scroller, host, onDrop }: GestureOptions) {
  const {
    root, viewport, scroll, offset, maxScroll, active, flight, pointer, lift, visible, x, y, height, widthScale, reduce,
    startOverlay, stopScrolling, clearOverlay,
  } = drag;
  const startScroll = useSharedValue(0);

  const activate = (event: PanGestureActiveEvent) => {
    'worklet';
    if (flight.get()) return;
    const page = measure(root);
    const panel = measure(viewport);
    const surface = host ? measure(host) : null;
    if (!page || !panel || (mode === 'tray' && !surface)) return;

    const tray = mode === 'tray';
    const top = panel.pageY - page.pageY;
    const left = panel.pageX - page.pageX;
    const home = {
      x: surface ? surface.pageX - page.pageX : left + GRID_LEFT,
      y: surface ? surface.pageY - page.pageY : top + GRID_TOP
        + minutesToPoints(item.start - window.start, SCALE) - offset.get(),
    };
    const finger = { x: event.absoluteX - page.pageX, y: event.absoluteY - page.pageY };
    const origin = { x: finger.x - event.translationX, y: finger.y - event.translationY };
    const width = surface ? surface.width : panel.width - GRID_LEFT - GRID_RIGHT;
    pointer.set(finger);
    const baseHeight = tray ? 44 : minutesToPoints(item.end - item.start, SCALE);
    height.set(baseHeight);
    flight.set({
      key: item.key, mode, block: { start: item.start, end: item.end }, window, busy,
      viewport: { top, left, width: panel.width, height: panel.height }, origin, home, width, baseHeight,
    });
    active.set(true);
    visible.set(1);
    widthScale.set(1);
    lift.set(reduce ? 0 : withSpring(1, FIRM));
    scheduleOnRN(startOverlay, item, color, mode);
  };

  const update = (event: PanGestureActiveEvent) => {
    'worklet';
    const current = flight.get();
    if (current?.key !== item.key || current.mode !== mode || !active.get()) return;
    pointer.set({
      x: current.origin.x + event.translationX,
      y: current.origin.y + event.translationY,
    });
  };

  const deactivate = (event: PanGestureActiveEvent & { canceled: boolean }) => {
    'worklet';
    const current = flight.get();
    if (current?.key !== item.key || current.mode !== mode || !active.get()) return;
    update(event);
    const finger = pointer.get();
    const scrollY = offset.get();
    const slot = event.canceled ? null : proposedSlot(current, finger, scrollY);
    const changed = slot && (mode === 'tray' || slot.start !== item.start || slot.end !== item.end);
    const { home, origin, viewport: panel } = current;
    const resizing = mode === 'resize';
    const existingTop = panel.top + GRID_TOP + minutesToPoints(item.start - window.start, SCALE) - scrollY;
    const drawnY = resizing ? existingTop : home.y + finger.y - origin.y;
    const drawnX = home.x + (resizing ? 0 : finger.x - origin.x);
    const restingY = slot ? panel.top + GRID_TOP + minutesToPoints(slot.start - window.start, SCALE) - scrollY
      : mode === 'tray' ? home.y : existingTop;
    const originalHeight = height.get();
    const drawnHeight = resizing ? Math.max(minutesToPoints(MIN_LENGTH, SCALE),
      originalHeight + home.y + finger.y - origin.y - existingTop) : originalHeight;
    const restingHeight = slot ? minutesToPoints(slot.end - slot.start, SCALE) : originalHeight;
    x.set(drawnX);
    y.set(drawnY);
    height.set(drawnHeight);
    active.set(false);
    scheduleOnRN(stopScrolling);
    if (changed) scheduleOnRN(thud);

    const finish = (finished?: boolean) => {
      'worklet';
      if (!finished) return;
      if (changed) scheduleOnRN(onDrop, item, slot);
      flight.set(null);
      scheduleOnRN(clearOverlay);
    };
    if (reduce) {
      visible.set(withTiming(0, FADE, finish));
      return;
    }
    x.set(withSpring(slot ? panel.left + GRID_LEFT : home.x, DROP));
    height.set(withSpring(restingHeight, DROP));
    if (slot && mode === 'tray') {
      widthScale.set(withSpring((panel.width - GRID_LEFT - GRID_RIGHT) / current.width, DROP));
    }
    lift.set(withSpring(0, FIRM));
    y.set(withSpring(restingY, {
      mass: DROP.mass, stiffness: DROP.stiffness, damping: DROP.damping,
      velocity: event.velocityY,
    }, finish));
  };

  const hold = usePanGesture({
    activateAfterLongPress: PRESS_DELAY,
    maxPointers: 1,
    block: scroller,
    onBegin: (event) => {
      'worklet';
      if (WEB && event.pointerType === PointerType.MOUSE) GestureStateManager.fail(event.handlerTag);
    },
    onActivate: activate,
    onUpdate: update,
    onDeactivate: deactivate,
  });
  const mouse = usePanGesture({
    enabled: WEB,
    minDistance: 4,
    maxPointers: 1,
    activeCursor: 'grabbing',
    onBegin: (event) => {
      'worklet';
      if (event.pointerType !== PointerType.MOUSE) GestureStateManager.fail(event.handlerTag);
    },
    onActivate: activate,
    onUpdate: update,
    onDeactivate: deactivate,
  });
  const webScroll = usePanGesture({
    enabled: WEB && mode !== 'tray',
    activeOffsetY: [-8, 8],
    onBegin: (event) => {
      'worklet';
      if (event.pointerType === PointerType.MOUSE) GestureStateManager.fail(event.handlerTag);
    },
    onActivate: () => {
      'worklet';
      startScroll.set(offset.get());
    },
    onUpdate: (event) => {
      'worklet';
      const next = clamp(startScroll.get() - event.translationY, 0, maxScroll.get());
      offset.set(next);
      scrollTimeline(scroll, next);
    },
  });
  return useCompetingGestures(hold, mouse, webScroll);
}

