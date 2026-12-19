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

import { HAWK, mixHex } from '@/data/scene-shapes';

const { BOX, WING, COVERTS, BARS, TAIL, TAIL_BAR, BODY, REST_LEAN } = HAWK;

const AnimatedGroup = Animated.createAnimatedComponent(G);

// react-native-svg groups take a matrix on native and a transform string on the web. The string
// crashes the native app, so each platform gets its own.
const IS_WEB = Platform.OS === 'web';
type GroupMotion = { matrix?: number[]; transform?: string };

function groupMotion(matrix: number[]): GroupMotion {
  'worklet';
  return IS_WEB ? { transform: `matrix(${matrix.join(' ')})` } : { matrix };
}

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
