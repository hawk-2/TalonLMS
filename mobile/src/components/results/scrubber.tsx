import RotateCcw from 'lucide-react-native/icons/rotate-ccw';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Press } from '@/components/motion/press';
import { palette, space } from '@/theme/tokens';

import { unit } from './flight-path';

const colors = palette.dark;

type Props = {
  p: SharedValue<number>;
  /** Builds the animation that plays on from a point. */
  play: (from: number) => number;
  width: number;
  clock: string;
  ended: boolean;
  /** Reduce Motion: scrubbing works, but nothing plays by itself. */
  still: boolean;
};

export function Scrubber({ p, play, width, clock, ended, still }: Props) {
  const trackWidth = Math.max(1, width - 2 * space.xl - (still ? 0 : 56));
  const step = (direction: number) => {
    cancelAnimation(p);
    p.set(unit(p.get() + direction * 0.05));
  };
  const follow = (x: number) => {
    'worklet';
    cancelAnimation(p);
    p.set(unit(x / trackWidth));
  };
  const pan = usePanGesture({
    minDistance: 0,
    onActivate: (event) => follow(event.x),
    onUpdate: (event) => follow(event.x),
    onDeactivate: () => {
      'worklet';
      if (!still) p.set(play(p.get()));
    },
  });
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: p.get() }] }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: p.get() * trackWidth }] }));

  return (
    <View style={styles.row}>
      <GestureDetector gesture={pan} touchAction="none">
        <Animated.View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Flight playback"
          accessibilityValue={{ text: clock }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'increment') step(1);
            if (nativeEvent.actionName === 'decrement') step(-1);
          }}
          style={[styles.touch, { width: trackWidth }]}>
          <View pointerEvents="none" style={styles.track}>
            <Animated.View style={[styles.fill, fill]} />
            <Animated.View style={[styles.thumb, thumb]} />
          </View>
        </Animated.View>
      </GestureDetector>
      {still ? null : (
        <Press
          accessibilityRole="button"
          accessibilityLabel={ended ? 'Play again' : 'Start over'}
          onPress={() => {
            cancelAnimation(p);
            p.set(0);
            p.set(play(0));
          }}
          style={styles.again}>
          <RotateCcw size={18} color={ended ? colors.primary : colors.textMuted} />
        </Press>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surface },
  touch: { height: 44, justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.divider },
  fill: { height: 3, borderRadius: 2, backgroundColor: colors.primary, transformOrigin: 'left' },
  thumb: { position: 'absolute', left: -7, top: -5.5, borderRadius: 7, width: 14, height: 14, backgroundColor: colors.primary },
  again: { width: 44, height: 44, marginLeft: 12, alignItems: 'center', justifyContent: 'center' },
});
