import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { Text } from '@/components/text';
import { Card } from '@/components/ui';
import { bestHours, describeHours, hourProfile, MIN_SESSIONS } from '@/data/focus-hours';
import { useFocus } from '@/data/focus-store';
import { FADE, HEAVY } from '@/theme/motion';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';
const BAR_AREA = 96;
const hourLabel = (hour: number) => `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`;
export function BestHours() {
  const { sessions } = useFocus();
  const profile = useMemo(() => hourProfile(sessions), [sessions]);
  const top = useMemo(() => bestHours(profile), [profile]);
  if (!profile.ready) return <Card title="Your best focus hours"><Text color="textMuted">Finish a few sessions and Talon will learn when you focus best.{profile.sessionCount > 0 ? ` ${profile.sessionCount} of ${MIN_SESSIONS} so far.` : ''}</Text></Card>;
  const seen = profile.hours.filter((h) => h.minutes > 0);
  const high = Math.max(1e-9, ...seen.map((h) => h.quality));
  const summary = `Your best focus hours are ${describeHours(top)}.`;
  return <Card title="Your best focus hours"><View accessible accessibilityLabel={summary} style={styles.chart}>
    {profile.hours.map((h, i) => <Bar key={h.hour} label={i === 0 || i === profile.hours.length - 1 ? hourLabel(h.hour) : String(h.hour % 12 || 12)} best={top.includes(h.hour)} height={h.minutes <= 0 ? 4 : Math.max(4, (BAR_AREA * h.quality) / high)} index={i} />)}
  </View><Text color="textMuted">{summary}</Text></Card>;
}
function Bar({ label, best, height, index }: { label: string; best: boolean; height: number; index: number }) {
  const colors = useColors();
  const reduce = useReducedMotion();
  const scale = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { scale.set(reduce ? withTiming(1, FADE) : withDelay(index * 60, withSpring(1, HEAVY))); }, [scale, reduce, index, height]);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: height * (1 - scale.get()) / 2 }, { scaleY: scale.get() }] }));
  return <View style={styles.column}><View style={styles.well}><Animated.View style={[{ height, borderRadius: radius.card / 4, backgroundColor: best ? colors.primary : colors.divider }, motion]} /></View><Text variant="meta" color={best ? 'primary' : 'textMuted'}>{label}</Text></View>;
}
const styles = StyleSheet.create({ chart: { flexDirection: 'row', gap: space.xs, alignItems: 'flex-end' }, column: { flex: 1, alignItems: 'center', gap: space.xs }, well: { height: BAR_AREA, width: '100%', justifyContent: 'flex-end' } });
