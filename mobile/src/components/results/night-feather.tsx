import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import ChevronDown from 'lucide-react-native/icons/chevron-down';

import { Press } from '@/components/motion/press';
import { Feather } from '@/components/scene/feather';
import type { FeatherBand } from '@/components/scene/feather-shape';
import { Text } from '@/components/text';
import { tick } from '@/components/haptics';
import { classColor } from '@/data/class-colors';
import { durationText, type Night, type NightSession } from '@/data/night';
import { DRIFT, FADE } from '@/theme/motion';
import { palette, radius, space } from '@/theme/tokens';

const colors = palette.dark;

export function nightBands(night: Night, courses: readonly string[]): FeatherBand[] {
  return night.sessions.map((session) => ({
    id: session.id,
    color: classColor(session.course, courses),
    length: Math.max(1, session.minutes),
    splits: session.splits,
  }));
}

function startTime(session: NightSession) {
  return new Date(session.startedAt).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).toLowerCase();
}

function planDifference(session: NightSession) {
  if (session.plannedMinutes === null) return 'No planned time';
  const difference = session.minutes - session.plannedMinutes;
  if (difference === 0) return 'Matched the plan';
  return `${durationText(Math.abs(difference))} ${difference > 0 ? 'over plan' : 'early'}`;
}

export function NightFeather({
  night,
  courses,
  visible,
  onArtLayout,
}: {
  night: Night;
  courses: readonly string[];
  visible: boolean;
  onArtLayout: (event: LayoutChangeEvent) => void;
}) {
  const { width } = useWindowDimensions();
  const [selected, setSelected] = useState<string | null>(null);
  const bands = useMemo(() => nightBands(night, courses), [night, courses]);
  const reduce = useReducedMotion();
  const growth = useSharedValue(0);

  useEffect(() => {
    if (visible) growth.set(withTiming(1, reduce ? FADE : DRIFT));
  }, [growth, reduce, visible]);

  const pick = (id: string) => {
    tick();
    setSelected((before) => before === id ? null : id);
  };

  return (
    <>
      <Text variant="title" accessibilityRole="header">Last night’s feather</Text>
      <View onLayout={onArtLayout} style={styles.art}>
        <View
          accessible={false}
          aria-hidden
          importantForAccessibility="no-hide-descendants">
          <Feather
            width={Math.max(1, Math.min(300, width - space.xl * 2))}
            height={380}
            bands={bands}
            progress={growth}
            selected={selected}
            onSelect={pick}
          />
        </View>
      </View>
      <View>
        {night.sessions.map((session, index) => (
          <SessionRow
            key={session.id}
            session={session}
            color={bands[index].color}
            selected={selected === session.id}
            onPress={() => pick(session.id)}
          />
        ))}
      </View>
    </>
  );
}

function SessionRow({
  session,
  color,
  selected,
  onPress,
}: {
  session: NightSession;
  color: string;
  selected: boolean;
  onPress: () => void;
}) {
  const reduce = useReducedMotion();
  const detail = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    if (!selected) detail.set(0);
    else detail.set(withTiming(1, FADE));
  }, [detail, selected]);

  const arrival = useAnimatedStyle(() => ({
    opacity: detail.get(),
    transform: [{ translateY: reduce ? 0 : (detail.get() - 1) * 4 }],
  }));
  const clock = startTime(session);
  const duration = durationText(session.minutes);

  return (
    <View style={[styles.row, selected && styles.selected]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${session.course}, ${clock}, ${duration}`}
        accessibilityState={{ expanded: selected, selected }}
        onPress={onPress}>
        <View style={styles.rowBody}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <View style={styles.summary}>
            <Text variant="item">{session.course}</Text>
            <Text variant="meta" color="textMuted">{clock}</Text>
          </View>
          <Text variant="label" style={styles.duration}>{duration}</Text>
          <ChevronDown
            aria-hidden
            size={18}
            color={colors.textMuted}
            style={selected ? styles.openChevron : undefined}
          />
        </View>
      </Press>
      {selected ? (
        <Animated.View style={[styles.detail, arrival]}>
          <Text variant="item">{session.title}</Text>
          <Text color="textMuted">{planDifference(session)}</Text>
          <Text color="textMuted">{session.unlocks} {session.unlocks === 1 ? 'unlock' : 'unlocks'}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  art: { alignItems: 'center' },
  row: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  selected: { backgroundColor: colors.raised, borderRadius: radius.control, borderColor: colors.raised },
  rowBody: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, padding: space.md },
  dot: { width: 9, height: 9, borderRadius: 5 },
  summary: { flex: 1, minWidth: 0, gap: space.xs },
  duration: { maxWidth: '32%', textAlign: 'right' },
  openChevron: { transform: [{ rotate: '180deg' }] },
  detail: { gap: space.xs, paddingLeft: 33, paddingRight: space.lg, paddingBottom: space.lg },
});
