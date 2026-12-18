import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  type PanGestureActiveEvent,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';
import { FADE, HEAVY } from '@/theme/motion';

import { Text } from '../text';

/** Out quickly, gathering speed as it falls. */
const EXIT = { duration: 260, easing: Easing.in(Easing.cubic) };
const DISMISS_DISTANCE = 120;
const DISMISS_SPEED = 900;

type Props = {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
};

/** A bottom sheet. Drag its top down, tap outside or press back to close. */
export function Sheet({ open, onClose, title, children }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  // The Modal stays mounted until the exit movement has finished.
  const [visible, setVisible] = useState(open);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const y = useSharedValue(0);
  const shown = useSharedValue(open ? 1 : 0);

  const dismiss = useCallback(() => onClose(), [onClose]);

  useEffect(() => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
    exitTimer.current = null;
    cancelAnimation(y);
    cancelAnimation(shown);
    if (open) {
      const timer = setTimeout(() => setVisible(true), 0);
      return () => clearTimeout(timer);
    }
    if (!visible) return;
    if (!reduce) y.set(withTiming(height, EXIT));
    shown.set(withTiming(0, reduce ? FADE : EXIT));
    // A timer, not the animation's callback: a lost callback would leave an invisible sheet over the page.
    exitTimer.current = setTimeout(() => setVisible(false), (reduce ? FADE.duration ?? 150 : EXIT.duration) + 20);
  }, [open, visible, reduce, height, y, shown]);

  useEffect(() => () => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
  }, []);

  // Runs once the Modal's content exists, so the panel can start below the screen.
  useEffect(() => {
    if (!visible || !open) return;
    y.set(reduce ? 0 : height);
    shown.set(0);
    y.set(reduce ? 0 : withSpring(0, HEAVY));
    shown.set(withTiming(1, { duration: 220 }));
  }, [visible, open, reduce, height, y, shown]);

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      cancelAnimation(y);
    },
    onUpdate: (event: PanGestureActiveEvent) => {
      'worklet';
      y.set(Math.max(0, event.translationY));
    },
    onDeactivate: (event: PanGestureActiveEvent & { canceled: boolean }) => {
      'worklet';
      if (event.canceled) {
        y.set(withSpring(0, HEAVY));
      } else if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_SPEED) {
        runOnJS(dismiss)();
      } else {
        y.set(withSpring(0, HEAVY));
      }
    },
  });

  const backdrop = useAnimatedStyle(() => ({ opacity: shown.get() * 0.72 }));
  const panel = useAnimatedStyle(() => ({
    // Hidden only until the first frame of the entrance.
    opacity: reduce ? shown.get() : shown.get() > 0 ? 1 : 0,
    transform: [{ translateY: y.get() }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }, backdrop]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <Animated.View
          accessibilityViewIsModal
          style={[styles.panel, { backgroundColor: colors.surface, paddingBottom: insets.bottom }, panel]}>
          <GestureDetector gesture={pan} touchAction="none">
            <View style={styles.handle}>
              <View accessible={false} aria-hidden style={[styles.grabber, { backgroundColor: colors.divider }]} />
              {title ? (
                <Text variant="heading" accessibilityRole="header" style={styles.title}>
                  {title}
                </Text>
              ) : null}
            </View>
          </GestureDetector>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  panel: {
    maxHeight: '85%',
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    overflow: 'hidden',
  },
  handle: {
    minHeight: 64,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: space.sm,
    paddingHorizontal: space.lg,
    gap: space.xs,
  },
  grabber: { width: 36, height: 4, borderRadius: 2 },
  title: { textAlign: 'center' },
  scroll: { flexShrink: 1 },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
});
