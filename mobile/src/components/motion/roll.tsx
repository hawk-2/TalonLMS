import { useEffect, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { fonts } from '@/theme/tokens';
import { FADE, FIRM, HEAVY } from '@/theme/motion';

import { Text } from '../text';

// Krona One digits are wide. Every digit gets the same cell so the counter never jitters.
const DIGIT_WIDTH = 0.86;
const LINE = 1.12;
// The second 0 is where 9 lands, so a digit always turns the short way and never spins back through the rest.
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const STAGGER = 30;

type Props = {
  text: string;
  size?: number;
  style?: StyleProp<TextStyle>;
  /** For a running clock: digits snap over instead of rolling in one after another. */
  clock?: boolean;
  /** What the screen reader says instead of the digits. */
  accessibilityLabel?: string;
};

export function Roll({ text, size = 40, clock = false, style, accessibilityLabel }: Props) {
  const height = Math.round(size * LINE);
  const width = size * DIGIT_WIDTH;

  // Numbered from the right so a digit keeps its column when the text grows, as 9:59 to 10:00.
  const cells = Array.from(text, (_, i) => ({ key: text.length - 1 - i, char: text[i] }));

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? text}
      style={[styles.row, { height }, style]}>
      <View
        style={styles.row}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden>
        {cells.map((item) =>
          /\d/.test(item.char) ? (
            <DigitRoll
              key={item.key}
              value={Number(item.char)}
              index={item.key}
              size={size}
              width={width}
              height={height}
              clock={clock}
            />
          ) : (
            <Text
              key={item.key}
              color="text"
              style={{ fontFamily: fonts.display, fontSize: size, lineHeight: height }}>
              {item.char}
            </Text>
          ),
        )}
      </View>
    </View>
  );
}

type DigitProps = {
  value: number;
  index: number;
  size: number;
  width: number;
  height: number;
  clock: boolean;
};

function DigitRoll({ value, index, size, width, height, clock }: DigitProps) {
  const reduce = useReducedMotion();
  const position = useSharedValue(value);
  const target = useRef(value);

  // A digit that did not change keeps its resting value and runs no animation.
  useEffect(() => {
    const from = target.current;
    const turn = (((value - from) % 10) + 15) % 10 - 5;
    if (turn === 0) return;
    target.current = from + turn;
    cancelAnimation(position);
    position.set(
      withDelay(
        reduce || clock ? 0 : index * STAGGER,
        reduce ? withTiming(target.current, FADE) : withSpring(target.current, clock ? FIRM : HEAVY),
      ),
    );
  }, [position, reduce, clock, index, value]);

  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: -height * (((position.get() % 10) + 10) % 10) }] }));

  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Animated.View style={animated}>
        {DIGITS.map((digit, i) => (
          <Text
            key={i}
            color="text"
            style={{ fontFamily: fonts.display, fontSize: size, lineHeight: height, width, textAlign: 'center' }}>
            {digit}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
