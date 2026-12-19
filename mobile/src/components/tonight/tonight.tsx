import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ArrowUp from 'lucide-react-native/icons/arrow-up';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { usePullRefresh } from '@/components/use-pull-refresh';
import { useColors } from '@/theme/use-colors';
import { StaleNotice } from '@/components/data-states';
import { clockText, useNow } from '@/components/focus/use-now';
import { Land, LandGroup } from '@/components/motion/land';
import { Press } from '@/components/motion/press';
import { Roll } from '@/components/motion/roll';
import { Sheet } from '@/components/motion/sheet';
import { Feather } from '@/components/scene/feather';
import { SoaringHawk } from '@/components/scene/hawk';
import { Text } from '@/components/text';
import { Button, Ground, TAB_SPACE, TextLink } from '@/components/ui';
import { classColor } from '@/data/class-colors';
import { sessionTimes } from '@/data/focus-formulas';
import { useFocus } from '@/data/focus-store';
import type { LeaderboardRow } from '@/data/focus-types';
import { dueLabel, filterAssignments, minutesBetween, newAnnouncements, ordinal, timeLabel } from '@/data/logic';
import { currentNight, durationText } from '@/data/night';
import { nextRound, roundAt } from '@/data/rounds';
import { useStore } from '@/data/store';
import type { Assignment } from '@/data/types';
import { fonts, palette, radius, space } from '@/theme/tokens';
import { FADE, HEAVY } from '@/theme/motion';

import { eveningItems, titleOf, type Item } from './items';

const clockOf = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dueText = (date: string, label: string, today: string) => `${date < today ? 'Was due' : 'Due'} ${label.replace('Today', 'today')}`;
const openAssignment = (id: string) => router.push({ pathname: '/classroom/[id]', params: { id } }, { withAnchor: true });

/** "2nd of 8 tonight, 47 behind Maya". Null until the student is ranked. */
function standingText(rows: LeaderboardRow[]): string | null {
  const ranked = rows.filter((row) => row.rating !== null && row.qualifies).sort((a, b) => a.rank - b.rank);
  const at = ranked.findIndex((row) => row.isMe);
  if (at < 0) return null;
  const place = `${ordinal(ranked[at].rank)} of ${ranked.length} tonight`;
  if (at === 0) return ranked.length > 1 ? `${place}, ${gap(ranked[0], ranked[1])} ahead of ${ranked[1].name}` : place;
  return `${place}, ${gap(ranked[at - 1], ranked[at])} behind ${ranked[at - 1].name}`;
}
const gap = (a: LeaderboardRow, b: LeaderboardRow) => Math.max(0, Math.round((a.rating ?? 0) - (b.rating ?? 0)));

// The phone layout is a single column. On wide browser windows keep it readable and keep the
// lying feather close to its designed size instead of stretching it across the whole screen.
const MAX_CONTENT_WIDTH = 560;
const MAX_FEATHER_WIDTH = 360;

export function Tonight() {
  const { assignments, announcements, blocks, courses: names, seen, today } = useStore();
  const { refreshing, pull } = usePullRefresh();
  const colors = useColors();
  const { plan, planError, error, current, sessions, startFocus, surveyDue, leaderboard } = useFocus();
  const nowMs = useNow(current ? 1000 : 30000);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const edge = Math.max(space.lg, (width - MAX_CONTENT_WIDTH) / 2 + space.lg);
  const featherWidth = Math.min(MAX_FEATHER_WIDTH, Math.max(1, Math.min(width, MAX_CONTENT_WIDTH) - 2 * space.lg));
  const round = roundAt(nowMs);
  const night = currentNight(round ?? nextRound(nowMs), sessions, nowMs);
  const items = eveningItems(plan, blocks, assignments, nowMs, (round ?? nextRound(nowMs)).closesAt);
  const now = items.find((i) => i.startsAt <= nowMs);
  const next = items.find((i) => i.startsAt > nowMs && i.kind !== 'break');
  const featured = now ?? next;
  const assignment = assignments.find((a) => a.id === featured?.assignmentId);
  const later = items.filter((i) => i.startsAt > nowMs && i.kind !== 'break' && (now || i !== next)).slice(0, 4);
  const risk = new Set(plan?.atRisk ?? []);
  const upcoming = filterAssignments(assignments, 'upcoming', today);
  const risky = (plan?.atRisk ?? []).flatMap((id) => { const a = assignments.find((entry) => entry.id === id && entry.status === 'open'); return a ? [a] : []; });
  const due = [...risky, ...upcoming.filter((a) => !risk.has(a.id))].slice(0, 4);
  const unseen = newAnnouncements(announcements, seen).slice(0, 2);
  const bands = night.sessions.map((s) => ({ id: s.id, color: classColor(s.course, names), length: Math.max(s.minutes, 0.01), splits: s.splits }));
  const startable = featured?.kind === 'work' && assignment?.status === 'open';
  const standing = round ? standingText(leaderboard?.rows ?? []) : null;
  const sceneHeight = Math.round(height * 0.36);
  const hawkSize = Math.min(width * 0.56, sceneHeight * 0.74);
  // The hawk climbs as the night's minutes add up, and never reaches the title under it.
  const room = (sceneHeight - hawkSize) / 2 - space.sm;
  const hawkOffset = room - Math.min(1, night.minutes / 180) * room * 2;
  const hawkY = useSharedValue(hawkOffset);
  const reduce = useReducedMotion();
  useEffect(() => { hawkY.set(reduce ? withTiming(hawkOffset, FADE) : withSpring(hawkOffset, HEAVY)); }, [hawkY, hawkOffset, reduce]);
  const hawkStyle = useAnimatedStyle(() => ({ transform: [{ translateY: hawkY.get() }] }));
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={colors.primary} />} style={styles.flex} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top }}>
        <LandGroup>
          <View style={[styles.scene, { height: sceneHeight }]}>
            <Animated.View accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.hawk, hawkStyle]}><SoaringHawk size={hawkSize} /></Animated.View>
          </View>
          <Press accessibilityRole="link" accessibilityLabel="Last night’s results" onPress={() => router.push('/results')} style={[styles.last, { top: insets.top + space.sm, right: edge }]}><Text variant="label">Last night</Text><ChevronRight size={18} color={palette.dark.text} /></Press>
          <Land order={0} style={styles.hero}>
              <StaleNotice />
              {planError ? <Text color="error" accessibilityRole="alert">{planError}</Text> : null}
              {error ? <Text color="error" accessibilityRole="alert">{error}</Text> : null}
              {current ? <>
                <Text variant="hero" accessibilityRole="header">{current.course}</Text><Text variant="heading" numberOfLines={2}>{current.title}</Text>
                <Roll text={clockText(sessionTimes(current, nowMs).taskMinutes * 60000)} size={36} accessibilityLabel={`${durationText(sessionTimes(current, nowMs).taskMinutes)} focused`} />
                <Button label="Back to focus" full onPress={() => router.push('/focus')} />
              </> : !round && featured ? <>
                <Text variant="hero" accessibilityRole="header">Starts at {timeLabel(clockOf(nextRound(nowMs).opensAt)).replace(':00', '')}</Text>
                <Text variant="heading" numberOfLines={2}>{titleOf(featured)}</Text>
                {startable && !featured.pinned && featured.assignmentId ? <Split assignmentId={featured.assignmentId} /> : null}
              </> : now ? <>
                {assignment ? <View style={styles.course}><View style={[styles.chip, { backgroundColor: classColor(assignment.course, names) }]} /><Text variant="label">{assignment.course}</Text></View> : null}
                <Text variant={titleOf(now).length > 26 ? 'title' : 'hero'} accessibilityRole="header">{titleOf(now)}</Text>
                <Text>{now.kind === 'work' ? `${minutesBetween(now.start, now.end)} min, until ${timeLabel(now.end)}${assignment?.due ? `. ${dueText(assignment.due.date, dueLabel(assignment.due, today), today)}` : ''}` : `Until ${timeLabel(now.end)}${next ? `, next: ${titleOf(next)}` : ''}`}</Text>
                {startable && assignment ? <Button label="Start" full onPress={() => { if (startFocus(assignment, now.part)) router.push('/focus'); }} /> : null}
                {startable && !now.pinned && now.assignmentId ? <Split assignmentId={now.assignmentId} /> : null}
              </> : next ? <>
                <Text variant="hero" accessibilityRole="header">Next at {timeLabel(next.start).replace(':00', '')}</Text><Text variant="heading" numberOfLines={2}>{titleOf(next)}</Text>
                {startable && !next.pinned && next.assignmentId ? <Split assignmentId={next.assignmentId} /> : null}
              </> : plan ? <><Text variant="hero" accessibilityRole="header">You’re done for tonight</Text><Text>{durationText(night.minutes)} worked</Text></> : null}
          </Land>
          <Ground bottom={insets.bottom + TAB_SPACE}>
            <View style={styles.column}>
            {standing ? <Press accessibilityRole="link" accessibilityLabel={`${standing}. Open the flock`} onPress={() => router.navigate('/leaderboard')} style={styles.standing}><Text variant="item" style={styles.grow}>{standing}</Text><ChevronRight size={18} color={palette.dark.textMuted} /></Press> : null}
            {night.sessions.length ? <Land order={1} style={styles.section}>
              <Text variant="heading" accessibilityRole="header">So far tonight</Text>
              <Feather width={featherWidth} height={72} bands={bands} grow down style={styles.feather} />
              <View style={styles.metric}><Roll text={String(night.minutes)} size={40} accessibilityLabel={`${night.minutes} minutes worked`} /><Text color="textMuted">min worked</Text></View><Text color="textMuted">{night.unlocks} {night.unlocks === 1 ? 'unlock' : 'unlocks'}</Text>
            </Land> : null}
            <Land order={2} style={styles.section}><Text variant="heading" accessibilityRole="header">Later</Text>
              {later.length ? later.map((item) => <LaterRow key={item.key} item={item} assignments={assignments} names={names} />) : <Text color="textMuted">Nothing else is planned.</Text>}
              <TextLink label="Open plan" onPress={() => router.navigate('/planner')} />
            </Land>
            <Land order={3}><ChangePlan /></Land>
            <Land order={4} style={styles.section}><Text variant="heading" accessibilityRole="header">Due soon</Text>
              {due.length ? due.map((a) => <Press key={a.id} accessibilityRole="link" accessibilityLabel={`${a.title}, ${a.course}, ${dueLabel(a.due, today)}${risk.has(a.id) ? ', might not fit before it’s due' : ''}`} onPress={() => openAssignment(a.id)} style={styles.assignmentRow}>
                <View style={styles.row}><View style={[styles.dot, { backgroundColor: classColor(a.course, names) }]} /><View style={styles.grow}><Text variant="item">{a.title}</Text><Text variant="subtitle" color="textMuted">{a.course}</Text>{risk.has(a.id) ? <Text variant="subtitle" color="ember">Might not fit before it’s due</Text> : null}</View><Text variant="meta" color={a.due && a.due.date <= today ? 'ember' : 'textMuted'}>{dueLabel(a.due, today)}</Text></View>
              </Press>) : <Text color="textMuted">Nothing is coming up.</Text>}
              <TextLink label="All classes" onPress={() => router.navigate('/classroom')} />
            </Land>
            <Land order={5} style={styles.section}>
              {unseen.length ? <Text variant="heading" accessibilityRole="header">Announcements</Text> : null}
              {unseen.map((a) => <Press key={a.id} accessibilityRole="link" accessibilityLabel={`${a.course}: ${a.text}`} onPress={() => router.navigate({ pathname: '/classroom', params: { view: 'announcements', announcement: a.id } })} style={styles.quietRow}><Text variant="item">{a.course}</Text><Text color="textMuted" numberOfLines={2}>{a.text}</Text></Press>)}
              {surveyDue ? <Press accessibilityRole="link" accessibilityLabel="How did last night go? Take the survey" onPress={() => router.push('/survey')} style={styles.quietRow}><Text variant="item">How did last night go?</Text><Text color="textMuted">Take the survey</Text></Press> : null}
            </Land>
            </View>
          </Ground>
        </LandGroup>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function LaterRow({ item, assignments, names }: { item: Item; assignments: Assignment[]; names: string[] }) {
  const assignment = assignments.find((a) => a.id === item.assignmentId);
  const content = <View style={styles.row}><Text variant="meta" color="textMuted" style={styles.time}>{timeLabel(item.start)}</Text>{assignment ? <View style={[styles.dot, { backgroundColor: classColor(assignment.course, names) }]} /> : null}<Text numberOfLines={2} style={styles.grow} color={item.kind === 'break' ? 'textMuted' : 'text'}>{item.kind === 'break' ? `Break, ${minutesBetween(item.start, item.end)} min` : titleOf(item)}</Text></View>;
  return assignment ? <Press accessibilityRole="link" accessibilityLabel={`${timeLabel(item.start)}, ${titleOf(item)}`} onPress={() => openAssignment(assignment.id)} style={styles.laterRow}>{content}</Press> : <View style={styles.laterRow}>{content}</View>;
}

function Split({ assignmentId }: { assignmentId: string }) {
  const { splits, canSplit, canUnsplit, splitAssignment, unsplitAssignment } = useFocus();
  const [open, setOpen] = useState(false);
  if (splits[assignmentId]) return canUnsplit(assignmentId) ? <TextLink onSky label="Undo split" onPress={() => unsplitAssignment(assignmentId)} /> : null;
  if (!canSplit(assignmentId)) return null;
  return <><TextLink onSky label="Split into parts" onPress={() => setOpen(true)} /><Sheet open={open} onClose={() => setOpen(false)} title="Split into parts">{[2, 3, 4].map((n) => <Press key={n} accessibilityRole="button" accessibilityLabel={`${n} parts`} onPress={() => { splitAssignment(assignmentId, n); setOpen(false); }} style={styles.choice}><Text>{n} parts</Text></Press>)}</Sheet></>;
}

function ChangePlan() {
  const { applyChange } = useFocus();
  const typed = useRef('');
  const [hasText, setHasText] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ text: string; failed: boolean } | null>(null);
  const send = async () => {
    if (busy || !typed.current.trim()) return;
    setBusy(true); setReply(null);
    try { const text = await applyChange(typed.current); setReply({ text, failed: false }); typed.current = ''; setHasText(false); setResetKey((k) => k + 1); }
    catch (caught) { setReply({ text: caught instanceof Error ? caught.message : 'That change failed.', failed: true }); }
    finally { setBusy(false); }
  };
  return <View style={styles.section}><Text variant="heading" accessibilityRole="header">Something changed?</Text><View style={styles.inputBox}><TextInput key={resetKey} accessibilityLabel="Something changed?" placeholder="Practice ran late" placeholderTextColor={palette.dark.textMuted} defaultValue="" editable={!busy} onChangeText={(text) => { typed.current = text; setHasText(Boolean(text.trim())); }} onSubmitEditing={send} returnKeyType="send" style={styles.input} />{hasText || busy ? <Press accessibilityRole="button" accessibilityLabel={busy ? 'Updating plan' : 'Send plan change'} accessibilityState={{ disabled: busy }} disabled={busy} onPress={send} style={styles.send}><ArrowUp size={22} color={palette.dark.onPrimary} /></Press> : null}</View>{busy ? <Text color="textMuted" accessibilityLiveRegion="polite">Updating plan</Text> : null}{reply ? <Land order={0}><Text color={reply.failed ? 'error' : 'text'} accessibilityRole="alert">{reply.text}</Text></Land> : null}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, scene: { justifyContent: 'center', alignItems: 'center' }, last: { position: 'absolute', right: space.lg, zIndex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs }, course: { flexDirection: 'row', alignItems: 'center', gap: space.sm }, chip: { width: 12, height: 12, borderRadius: 3 }, hawk: { alignItems: 'center' }, hero: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.xxl }, column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH - 2 * space.lg, alignSelf: 'center', gap: space.xxxl }, feather: { alignSelf: 'center' }, section: { gap: space.md }, standing: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 }, metric: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm }, row: { flexDirection: 'row', alignItems: 'center', gap: space.md }, grow: { flex: 1, minWidth: 0 }, dot: { width: 9, height: 9, borderRadius: 5 }, time: { width: 76 }, laterRow: { minHeight: 44, justifyContent: 'center' }, assignmentRow: { minHeight: 56, justifyContent: 'center', paddingVertical: space.sm }, quietRow: { minHeight: 44, justifyContent: 'center', paddingVertical: space.sm }, choice: { minHeight: 48, justifyContent: 'center' }, inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.dark.surface, borderRadius: radius.control, paddingHorizontal: space.md, minHeight: 56 }, input: { flex: 1, minWidth: 0, color: palette.dark.text, fontFamily: fonts.body, fontSize: 16, minHeight: 48 }, send: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.dark.primary },
});
