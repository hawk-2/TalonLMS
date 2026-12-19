import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FlockScene } from '@/components/flock/flock-scene';
import { BestHours } from '@/components/focus/best-hours';
import { Roll } from '@/components/motion/roll';
import { Wing } from '@/components/results/wing';
import { Text } from '@/components/text';
import { Button, Ground, TAB_SPACE } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { MIN_RANKED_T0, type LeaderboardRow } from '@/data/focus-types';
import { currentNight, recentNights } from '@/data/night';
import { ordinal } from '@/data/logic';
import { lastClosedRound, roundAt } from '@/data/rounds';
import { useStore } from '@/data/store';
import { HEAVY } from '@/theme/motion';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

export default function LeaderboardScreen() {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { leaderboard, lastBoard, leaderboardLoading, lastBoardLoading, leaderboardError, lastBoardError, refreshLeaderboard, sessions } = useFocus();
  const { courses } = useStore();
  const [now, setNow] = useState(() => Date.now());
  const [pulling, setPulling] = useState(false);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    if (AppState.currentState === 'active') void refreshLeaderboard();
    const timer = setInterval(() => { if (AppState.currentState === 'active' && (typeof document === 'undefined' || document.visibilityState === 'visible')) void refreshLeaderboard(); }, 60_000);
    return () => clearInterval(timer);
  }, [refreshLeaderboard]));
  const pull = async () => { setPulling(true); try { await refreshLeaderboard(); } finally { setPulling(false); } };
  const between = !roundAt(now);
  const board = between ? lastBoard : leaderboard;
  const error = between ? lastBoardError : leaderboardError;
  const loading = (between ? lastBoardLoading : leaderboardLoading) && !board;
  const rows = board?.rows ?? [];
  const ranked = rows.filter((row) => row.rating !== null && row.qualifies);
  const me = ranked.find((row) => row.isMe);
  const above = me ? ranked.find((row) => row.rank === me.rank - 1) : undefined;
  const nights = useMemo(() => {
    const previous = recentNights(sessions, now, 7);
    const round = roundAt(now);
    const current = round ? currentNight(round, sessions, now) : null;
    if (current && current.sessions.length > 0) return [current, ...previous].slice(0, 7);
    return previous[0]?.round.id === lastClosedRound(now).id ? previous : [];
  }, [sessions, now]);
  const streak = nights[0]?.streak ?? 0;
  return <ScrollView style={styles.screen} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.lg }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void pull()} tintColor={colors.primary} />}>
    <FlockScene rows={rows} height={Math.max(330, height * 0.43)} loading={loading} />
    <Ground bottom={insets.bottom + TAB_SPACE}><View style={styles.content}>
      <View style={styles.title}>
        <Text variant="heading" color="textMuted" accessibilityRole="header">{between ? 'Last night' : 'Your place'}</Text>
        {me ? <><Text variant="hero">{ordinal(me.rank)}</Text><Text color="textMuted">of {ranked.length} {between ? 'last night' : 'tonight. Ends at 8 am.'}</Text></> : <><Text variant="title">Not ranked yet</Text><Text color="textMuted">Work {MIN_RANKED_T0} minutes to join</Text></>}
      </View>
      {error ? <View style={styles.message}><Text color="error">The board could not load.</Text><Button label="Try again" onPress={() => void refreshLeaderboard()} /></View> : null}
      {loading ? <Text color="textMuted" accessibilityLiveRegion="polite">Loading the board</Text> : null}
      {board && rows.length === 0 && !error ? <Text color="textMuted">The sky is empty. Finish a session to take off.</Text> : null}
      {rows.map((row) => <Animated.View key={`${row.name}-${row.isMe ? 'me' : 'other'}`} layout={reduce ? undefined : LinearTransition.springify().mass(HEAVY.mass ?? 1.6).stiffness(HEAVY.stiffness ?? 130).damping(HEAVY.damping ?? 28)}>
        {row.isMe && me && above && above.rating !== null && me.rating !== null ? <Text variant="label" color="primary" style={styles.gap}>{Math.max(0, Math.round(above.rating - me.rating))} to catch {above.name}</Text> : null}
        <Entry row={row} />
      </Animated.View>)}
      <View style={styles.wing}>
        <Wing nights={nights} streak={streak} courses={courses} />
      </View>
      <BestHours />
    </View></Ground>
  </ScrollView>;
}

function Entry({ row }: { row: LeaderboardRow }) {
  const colors = useColors();
  const details = `${row.minutesWorked} min${row.focusPercent === null ? '' : `, ${Math.round(row.focusPercent)}% focus`}`;
  const bonus = Boolean(row.bonus);
  return <View accessible accessibilityLabel={`${row.rating === null ? 'Not ranked' : `Rank ${row.rank}`}, ${row.name}${row.isMe ? ', you' : ''}, ${details}${row.rating === null ? '' : `, rating ${Math.round(row.rating)}`}${bonus ? ', plus 5% for trying last night’s tip' : ''}`} style={[styles.row, row.isMe && { backgroundColor: colors.raised }]}>
    <View style={styles.rank}>{row.rating === null ? <Text variant="heading">–</Text> : <Roll text={String(row.rank)} size={18} />}</View>
    <View style={styles.person}><Text variant="item" numberOfLines={1}>{row.name}{row.isMe ? ' (you)' : ''}</Text><Text variant="meta" color="textMuted">{details}</Text>{bonus ? <Text variant="meta" color="primary">+5% for trying last night’s tip</Text> : null}</View>
    {row.rating !== null ? <Roll text={Math.round(row.rating).toLocaleString('en-US')} size={18} /> : null}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1 }, content: { gap: space.lg }, title: { gap: space.xs }, message: { gap: space.md }, row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingLeft: space.sm, paddingRight: space.lg, borderRadius: radius.card, minHeight: 64 }, rank: { width: 30, alignItems: 'center' }, person: { flex: 1, gap: space.xs }, gap: { paddingLeft: space.xxxl, paddingVertical: space.xs }, wing: { paddingTop: space.xl } });
