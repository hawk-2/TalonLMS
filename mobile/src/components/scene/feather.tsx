import { useEffect, useMemo } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { G, Path, Svg } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { DRIFT, FADE } from '@/theme/motion';
import { palette } from '@/theme/tokens';

import { featherShape, type BandHit, type BarbPart, type FeatherBand, type FeatherShape } from './feather-shape';

// react-native-svg groups take a matrix on native and a transform list on the web.
const IS_WEB = Platform.OS === 'web';
type GroupMotion =
  | { opacity: number; matrix: number[] }
  | { opacity: number; transform: Record<string, number>[] };
const AnimatedGroup = Animated.createAnimatedComponent(G);

const DIMMED = 0.18;

type Props = {
  width: number;
  height: number;
  bands: FeatherBand[];
  /** Grows from the quill when it first appears. */
  grow?: boolean;
  /** 0 is bare and 1 is whole. Drives growth instead of `grow`. */
  progress?: SharedValue<number>;
  /** The band picked out. The others dim. */
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** 0 to 1, how fine the barbs are. Defaults to fine for a tall feather, plain for a small one. */
  detail?: number;
  seed?: number;
  down?: boolean;
  /** Said by the screen reader when the bands cannot be tapped. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/** A night of work as a feather: one color per class, a split at each unlock. */
export function Feather({
  width,
  height,
  bands,
  grow = false,
  progress,
  selected,
  onSelect,
  detail,
  seed = 7,
  down = true,
  label,
  style,
}: Props) {
  const reduce = useReducedMotion();
  const own = useSharedValue(grow && !progress ? 0 : 1);
  const dim = useSharedValue(selected ? DIMMED : 1);
  const growth = progress ?? own;
  const fineness = detail ?? (height < width / 2 ? 0.35 : 1);

  useEffect(() => {
    if (grow && !progress) {
      cancelAnimation(own);
      own.set(withTiming(1, reduce ? FADE : DRIFT));
    }
  }, [grow, progress, reduce, own]);

  useEffect(() => {
    cancelAnimation(dim);
    dim.set(withTiming(selected ? DIMMED : 1, FADE));
  }, [selected, dim]);

  const shape = useMemo(
    () =>
      featherShape({
        width,
        height,
        bands,
        detail: fineness,
        seed,
        down,
        shaftColor: palette.dark.text,
        downColor: palette.dark.textMuted,
      }),
    [width, height, bands, fineness, seed, down],
  );

  return (
    <View
      accessible={onSelect ? undefined : label ? true : false}
      accessibilityRole={onSelect ? undefined : 'image'}
      accessibilityLabel={onSelect ? undefined : label}
      aria-hidden={onSelect || label ? undefined : true}
      style={[{ width, height }, style]}>
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${shape.viewWidth} ${shape.viewHeight}`}
        preserveAspectRatio="none">
        {shape.parts.map((part, i) => (
          <Barbs
            key={i}
            part={part}
            shape={shape}
            picked={selected !== null && selected !== undefined && selected === bands[part.band]?.id}
            growth={growth}
            dim={dim}
            reduce={reduce}
          />
        ))}
        <Shaft shape={shape} growth={growth} />
        {onSelect
          ? shape.hits.map((hit) => <BandTap key={hit.id} hit={hit} selected={selected} onSelect={onSelect} />)
          : null}
      </Svg>
    </View>
  );
}

type BarbsProps = {
  part: BarbPart;
  shape: FeatherShape;
  /** True when this piece belongs to the band picked out, so it keeps its full color. */
  picked: boolean;
  growth: SharedValue<number>;
  dim: SharedValue<number>;
  reduce: boolean | null;
};

function Barbs({ part, shape, picked, growth, dim, reduce }: BarbsProps) {
  const props = useAnimatedProps<GroupMotion>(() => {
    'worklet';
    // Each step of barbs appears after the one before it, nearer the quill.
    const local = Math.max(0, Math.min(1, growth.get() * shape.steps - part.step));
    const scale = reduce ? 1 : 0.6 + 0.4 * local;
    const opacity = local * (part.band < 0 || picked ? 1 : dim.get());
    if (IS_WEB) {
      return {
        opacity,
        transform: [
          { translateX: part.ox },
          { translateY: part.oy },
          { scale },
          { translateX: -part.ox },
          { translateY: -part.oy },
        ],
      };
    }
    return { opacity, matrix: [scale, 0, 0, scale, part.ox * (1 - scale), part.oy * (1 - scale)] };
  });
  return (
    <AnimatedGroup animatedProps={props}>
      <Path
        d={part.d}
        stroke={part.color}
        strokeWidth={shape.barbWidth}
        fill="none"
        strokeLinecap="round"
      />
    </AnimatedGroup>
  );
}

function Shaft({ shape, growth }: { shape: FeatherShape; growth: SharedValue<number> }) {
  const props = useAnimatedProps<{ opacity: number }>(() => ({ opacity: Math.min(1, growth.get() * 3) }));
  return (
    <AnimatedGroup animatedProps={props}>
      <Path
        d={shape.shaft}
        stroke={palette.dark.text}
        strokeWidth={shape.shaftWidth}
        fill="none"
        strokeLinecap="round"
      />
    </AnimatedGroup>
  );
}

type BandTapProps = {
  hit: BandHit;
  selected: string | null | undefined;
  onSelect: (id: string) => void;
};

/** A wide invisible stroke to tap. Screen readers use the list of sessions under the feather. */
function BandTap({ hit, onSelect }: BandTapProps) {
  const id = hit.id;
  if (!id) return null;
  return (
    <Path
      d={hit.d}
      stroke={palette.dark.text}
      strokeOpacity={0}
      strokeWidth={hit.width}
      fill="none"
      {...(IS_WEB ? { onClick: () => onSelect(id) } : { onPress: () => onSelect(id) })}
    />
  );
}
