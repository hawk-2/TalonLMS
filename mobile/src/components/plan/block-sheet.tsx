import Minus from 'lucide-react-native/icons/minus';
import Plus from 'lucide-react-native/icons/plus';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Press } from '@/components/motion/press';
import { Sheet } from '@/components/motion/sheet';
import { Text } from '@/components/text';
import { durationText } from '@/data/night';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { partLabel, type Adjustment, type PlanItem } from './plan-day';
import { timeLabel } from './timeline-math';

export type BlockAction = {
  name: 'start' | 'split' | 'assignment' | 'remove';
  label: string;
  run: () => void;
};

type Props = {
  initial: PlanItem;
  open: boolean;
  error: string | null;
  onClose: () => void;
  onAdjust: (item: PlanItem, adjustment: Adjustment) => PlanItem | null;
  actionsFor: (item: PlanItem) => BlockAction[];
};

export function BlockSheet({ initial, open, error, onClose, onAdjust, actionsFor }: Props) {
  const [item, setItem] = useState(initial);
  const [notice, setNotice] = useState('');
  const current = useRef(initial);

  const adjust = (name: Adjustment) => {
    const change = onAdjust(current.current, name);
    if (!change) {
      setNotice('No room to make that change.');
      return;
    }
    current.current = change;
    setItem(change);
    setNotice('');
  };

  const part = item.part ?? item.segment;
  const about = [item.course, part ? partLabel(part).toLowerCase() : '', item.due?.toLowerCase()].filter(Boolean).join(', ');

  return (
    <Sheet open={open} onClose={onClose} title={item.title}>
      {about ? <Text variant="subtitle" color="textMuted">{about}</Text> : null}
      <Stepper
        label="Start"
        value={timeLabel(item.start)}
        less="Earlier"
        more="Later"
        active={open}
        onLess={() => adjust('earlier')}
        onMore={() => adjust('later')}
      />
      <Stepper
        label="Length"
        value={durationText(item.end - item.start)}
        less="Shorter"
        more="Longer"
        active={open}
        onLess={() => adjust('shorter')}
        onMore={() => adjust('longer')}
      />
      {notice || error ? <Text color="error" accessibilityRole="alert">{notice || error}</Text> : null}
      {actionsFor(item).map(({ name, label, run }) => (
        <SheetButton key={name} label={label} onPress={run} primary={name === 'start'} />
      ))}
    </Sheet>
  );
}

export function SheetButton({ label, onPress, primary }: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic
      onPress={onPress}
      style={[styles.button, { backgroundColor: primary ? colors.primary : colors.raised }]}>
      <View style={styles.target}>
        <Text variant="label" color={primary ? 'onPrimary' : 'text'}>{label}</Text>
      </View>
    </Press>
  );
}

type StepperProps = {
  label: string;
  value: string;
  /** What the two buttons are called to a screen reader. */
  less: string;
  more: string;
  active: boolean;
  onLess: () => void;
  onMore: () => void;
};

/** A value with a button on each side. Holding a button repeats it. */
export function Stepper({ label, value, less, more, active, onLess, onMore }: StepperProps) {
  const colors = useColors();
  return (
    <View style={[styles.stepper, { backgroundColor: colors.background }]}>
      <View style={styles.reading}>
        <Text variant="meta" color="textMuted">{label}</Text>
        <Text variant="heading" accessibilityLiveRegion="polite" numberOfLines={1}>{value}</Text>
      </View>
      <RepeatButton label={less} Icon={Minus} active={active} onStep={onLess} />
      <RepeatButton label={more} Icon={Plus} active={active} onStep={onMore} />
    </View>
  );
}

function RepeatButton({ label, Icon, active, onStep }: { label: string; Icon: typeof Plus; active: boolean; onStep: () => void }) {
  const colors = useColors();
  const step = useRef(onStep);
  const repeated = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { step.current = onStep; }, [onStep]);
  useEffect(() => () => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  }, [active]);

  const stop = () => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  };

  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Hold to repeat."
      accessibilityState={{ disabled: !active }}
      disabled={!active}
      haptic
      delayLongPress={330}
      onPressIn={() => { repeated.current = false; }}
      onLongPress={() => {
        stop();
        repeated.current = true;
        step.current();
        timer.current = setInterval(() => step.current(), 125);
      }}
      onPressOut={stop}
      onPress={() => { if (!repeated.current) step.current(); }}
      style={[styles.adjustment, { backgroundColor: colors.raised }]}>
      <View style={styles.step}><Icon size={22} color={colors.text} /></View>
    </Press>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, paddingLeft: space.lg, borderRadius: radius.control },
  reading: { flex: 1, minWidth: 0 },
  step: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  button: { borderRadius: radius.control },
  adjustment: { borderRadius: radius.control },
  target: { minWidth: 64, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.sm },
});
