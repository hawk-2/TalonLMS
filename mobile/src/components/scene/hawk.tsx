import { useEffect } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { Circle, G, Path, Svg } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { palette } from '@/theme/tokens';

import { mixHex } from './sky';

// The drawing is the hawk in mockups/results/flight.html: a red-tailed hawk seen from above,
// banking right, in a box around its body.
const BOX = 140;

// A wing in its own frame, shoulder at the origin and tip toward the top. Long and broad, with
// the outer feathers spread like fingers.
const WING =
  'M13 -2C18 -10 21 -19 19.5 -28C18 -40 13 -52 7.5 -64L4 -50' +
  'Q5.5 -65.5 -1 -66L-2 -48.5Q-1.5 -64 -8.5 -62.5L-6.8 -46' +
  'Q-8 -59.5 -14.5 -56L-11 -42.5Q-13.5 -53 -19 -48.5L-14.5 -38' +
  'C-19.5 -34 -19 -27 -17.5 -20C-16 -12 -13 -7 -9 -2Z';
// The short feathers over the shoulder, and the bars across the long ones.
const COVERTS = 'M13 -2C18 -10 21 -19 19.5 -28C18.8 -33 17 -38 15 -43C13 -34 4 -27 -5 -21C-9 -17 -9 -8 -7 -2Z';
const BARS = 'M-16.5 -27C-8 -31 -1 -36 5 -44M-15 -17.5C-11 -19 -8.5 -20.5 -6 -22.5';
const TAIL = 'M-10 -3L-37 -13Q-44 0 -37 13L-10 3Z';
const TAIL_BAR = 'M-33.5 -11.6Q-39.5 0 -33.5 11.6';
const BODY =
  'M31 2.4Q30.5 -1.8 26 -3.2Q21.5 -6.6 16.5 -5.4Q3 -8.4 -15 -3L-15 3' +
  'Q3 8.4 16.5 5.4Q21.5 5.8 25 2.8Q28.5 1 31 2.4Z';

const AnimatedGroup = Animated.createAnimatedComponent(G);

// react-native-svg groups take a matrix on native and a transform string on the web. The string
// crashes the native app, so each platform gets its own.
const IS_WEB = Platform.OS === 'web';
type GroupMotion = { matrix?: number[]; transform?: string };

function groupMotion(matrix: number[]): GroupMotion {
  'worklet';
  return IS_WEB ? { transform: `matrix(${matrix.join(' ')})` } : { matrix };
}

const REST_LEAN = 0.2;

type Props = {
  size: number;
  color: string;
  underColor: string;
  tailColor: string;
  /** 1 is a spread wing. Below 1 the wings fold toward the body. */
  flap: SharedValue<number>;
  /** In radians. Positive tips the head down. */
  pitch: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
};

/** The hawk. Decorative: a screen says what it means in its own words. */
export function Hawk({ size, color, underColor, tailColor, flap, pitch, style }: Props) {
  // The mockup's bird leans back a little at rest.
  const turn = useAnimatedProps<GroupMotion>(() => {
    'worklet';
    const angle = pitch.get() - REST_LEAN;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const matrix = [cos, sin, -sin, cos, 0, 0];
    return groupMotion(matrix);
  });

  return (
    <View
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox={`${-BOX / 2} ${-BOX / 2} ${BOX} ${BOX}`}>
        <AnimatedGroup animatedProps={turn}>
          <Wing dir={-1} sweep={0.14} fold={0.84} flap={flap} color={underColor} />
          <Wing dir={1} sweep={0.2} fold={1} flap={flap} color={color} />
          <Path d={TAIL} fill={tailColor} />
          <Path d={TAIL_BAR} stroke={mixHex(tailColor, palette.dark.background, 0.35)} strokeWidth={2.4} fill="none" />
          <Path d={BODY} fill={color} />
          <Circle cx={23.6} cy={-1.2} r={1.3} fill={palette.dark.background} />
        </AnimatedGroup>
      </Svg>
    </View>
  );
}

type WingProps = { dir: number; sweep: number; fold: number; flap: SharedValue<number>; color: string };

function Wing({ dir, sweep, fold, flap, color }: WingProps) {
  const shade = mixHex(color, palette.dark.background, 0.2);
  const props = useAnimatedProps<GroupMotion>(() => {
    'worklet';
    const matrix = [1, 0, sweep, dir * fold * Math.max(0.8, flap.get()), 0, 0];
    return groupMotion(matrix);
  });
  return (
    <AnimatedGroup animatedProps={props}>
      <Path d={WING} fill={color} />
      <Path d={COVERTS} fill={shade} />
      <Path d={BARS} stroke={shade} strokeWidth={2.2} strokeLinecap="round" fill="none" />
    </AnimatedGroup>
  );
}

type SoaringProps = {
  size: number;
  /** Strong, slow beats while the hawk climbs. */
  climbing?: boolean;
  color?: string;
  underColor?: string;
  tailColor?: string;
  style?: StyleProp<ViewStyle>;
};

/** A hawk on its own slow glide. The one movement that keeps going under Reduce Motion. */
export function SoaringHawk({ size, climbing = false, color, underColor, tailColor, style }: SoaringProps) {
  const flap = useSharedValue(1);
  const pitch = useSharedValue(0);
  const rise = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(flap);
    cancelAnimation(pitch);
    cancelAnimation(rise);
    if (climbing) {
      const beat = { duration: 300, easing: Easing.inOut(Easing.quad) };
      flap.set(withRepeat(withSequence(withTiming(1.05, beat), withTiming(0.8, beat)), -1));
      pitch.set(withRepeat(withSequence(withTiming(-0.1, beat), withTiming(-0.02, beat)), -1));
    } else {
      const slow = { duration: 1600, easing: Easing.inOut(Easing.quad) };
      flap.set(withRepeat(withSequence(withTiming(1.03, slow), withTiming(0.97, slow)), -1));
      pitch.set(withTiming(-0.04, { duration: 400 }));
    }
    const drift = { duration: 2100, easing: Easing.inOut(Easing.quad) };
    rise.set(withRepeat(withSequence(withTiming(3, drift), withTiming(-3, drift)), -1));
  }, [climbing, flap, pitch, rise]);

  const float = useAnimatedStyle(() => ({ transform: [{ translateY: -rise.get() }] }));

  return (
    <Animated.View style={style} collapsable={false}>
      <Animated.View style={float} collapsable={false}>
        <Hawk
          size={size}
          color={color ?? palette.dark.text}
          underColor={underColor ?? palette.dark.textMuted}
          tailColor={tailColor ?? palette.dark.ember}
          flap={flap}
          pitch={pitch}
        />
      </Animated.View>
    </Animated.View>
  );
}
