import { router } from 'expo-router';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Easing, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clockText, useNow } from '@/components/focus/use-now';
import { World, type FocusMode } from '@/components/focus-scene/world';
import { HoldButton } from '@/components/motion/hold-button';
import { Land, LandGroup } from '@/components/motion/land';
import { Press } from '@/components/motion/press';
import { Roll } from '@/components/motion/roll';
import { Sheet } from '@/components/motion/sheet';
import { Feather } from '@/components/scene/feather';
import type { FeatherBand } from '@/components/scene/feather-shape';
import { Text } from '@/components/text';
import { Button, TextLink } from '@/components/ui';
import { classColor } from '@/data/class-colors';
import { sessionTimes } from '@/data/focus-formulas';
import { isPaused, pauseEndsAt, pausesLeft } from '@/data/focus-session';
import { useFocus } from '@/data/focus-store';
import type { FocusSession } from '@/data/focus-types';
import { useStore } from '@/data/store';
import { DRIFT, DROP, FADE } from '@/theme/motion';
import { palette, radius, space } from '@/theme/tokens';

const leave = () => router.canGoBack() ? router.back() : router.replace('/');
type Mode = FocusMode;
// The hawk's highest and lowest place, as shares of the screen. The clock is above it and the controls below.
const HIGH = 0.24;
const LOW = 0.42;

export default function FocusScreen() {
  const { current, sessions, allowanceLeft, error, takeUnlock, pauseFocus, resumeFocus, syncExtensionUnlocks, finishFocus, resultFor, difficulty } = useFocus();
  const { courses } = useStore();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const [openedAt] = useState(() => Date.now());
  const [seenId] = useState(current?.id ?? null);
  const [mode, setMode] = useState<Mode>('focus');
  const [sheet, setSheet] = useState<'unlock' | 'how' | null>(null);
  const [finishing, setFinishing] = useState(false);
  const hawkSize = Math.min(width * 0.62, height * 0.3);
  const birdY = useSharedValue(height * LOW);
  const dim = useSharedValue(0);
  const progress = useSharedValue(0);
  const ended = sessions.find((s) => s.id === seenId && s.endedAt !== undefined) ?? sessions.filter((s) => s.endedAt !== undefined && s.endedAt >= openedAt).at(-1);
  const session = current ?? ended;
  const result = ended ? resultFor(ended) : null;
  const expected = current ? (current.plannedMinutes ?? difficulty[current.assignmentId]?.minutes ?? null) : (ended?.plannedMinutes ?? null);
  const color = classColor(session?.course ?? '', courses);
  const bands = (() => {
    if (!session) return [];
    const end = session.endedAt ?? (session.unlocks.at(-1)?.startedAt ?? session.startedAt);
    const total = Math.max(1, session.endedAt ? sessionTimes(session, end).activeMinutes : (expected ?? sessionTimes(session, end).activeMinutes));
    return [{ color, length: 1, splits: session.unlocks.map((u) => Math.min(1, sessionTimes({ ...session, endedAt: undefined }, u.startedAt).activeMinutes / total)) }];
  })();
  useEffect(() => { void syncExtensionUnlocks(); const id = setInterval(() => void syncExtensionUnlocks(), 60000); return () => clearInterval(id); }, [syncExtensionUnlocks]);
  // The hawk leaves over the top of the screen and its feather finishes growing.
  useEffect(() => {
    if (!ended || current) return;
    progress.set(withTiming(1, reduce ? FADE : DRIFT));
    birdY.set(withTiming(-hawkSize * 1.2, reduce ? FADE : { duration: 1300, easing: Easing.in(Easing.quad) }));
  }, [ended, current, progress, birdY, hawkSize, reduce]);
  const finish = useCallback(() => { setFinishing(true); void finishFocus('done').then(() => setFinishing(false)); }, [finishFocus]);
  const remaining = current ? pausesLeft(current) : 0;
  const unlockDisabled = mode !== 'focus' || allowanceLeft < 5;
  const reason = mode === 'paused' ? 'Resume before unlocking.' : mode === 'unlocked' ? 'Wait for this unlock to end.' : allowanceLeft < 5 ? 'Not enough unlock time is left today.' : remaining === 0 ? 'Both pauses are used.' : null;
  return <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <World height={birdY} dim={dim} mode={ended && !current ? 'done' : mode} hawkSize={hawkSize} />
    <ScrollView contentContainerStyle={[styles.content, { minHeight: Math.max(0, height - insets.top - insets.bottom) }]}>
      <View style={styles.top}>
        <Press accessibilityRole="button" accessibilityLabel="Back to Talon. The timer keeps running." onPress={leave} style={styles.hide}><ChevronDown color={palette.dark.text} size={26} /></Press>
        {session ? <View style={styles.title}><Text variant="label" numberOfLines={1} style={styles.center}>{session.course}</Text><Text variant="subtitle" numberOfLines={3} style={styles.center}>{session.title}</Text></View> : <View style={styles.title} />}
        <View style={styles.topSpacer} />
      </View>
      {current ? <>
        <View style={styles.middle}><Clock session={current} expected={expected} birdY={birdY} dim={dim} progress={progress} screenHeight={height} screenWidth={width} onMode={setMode} /></View>
        <View pointerEvents="none" style={styles.sideFeather}><Feather width={56} height={height * 0.36} bands={bands} progress={progress} /></View>
        <View style={styles.bottom}>
          {error ? <Text color="error" accessibilityRole="alert">{error}</Text> : null}
          {reason ? <Text variant="label" style={styles.center}>{reason}</Text> : null}
          <View style={styles.row}>
            <Action label="Unlock" detail={`${allowanceLeft} min left`} disabled={unlockDisabled} onPress={() => setSheet('unlock')} />
            <Action label={mode === 'paused' ? 'Resume' : 'Pause'} detail={mode === 'paused' ? undefined : `${remaining} left`} disabled={mode !== 'paused' && remaining === 0} onPress={() => { if (mode === 'paused') resumeFocus(); else pauseFocus(); }} />
          </View>
          <HoldButton label="Hold to finish" hint="Finish this focus session" disabled={finishing} onComplete={finish} />
        </View>
      </> : ended ? <Finished session={ended} bands={bands} progress={progress} score={result ? Math.round(result.score) : null} error={error} width={width} height={height} />
        : <View style={styles.finish}>
          <View style={styles.finishText}><Text variant="title" accessibilityRole="header">Nothing running</Text><Text style={styles.center}>Pick something from tonight’s plan to take off.</Text></View>
          {error ? <Text color="error" accessibilityRole="alert">{error}</Text> : null}
          <Button label="Tonight" full onPress={() => router.replace('/')} />
        </View>}
    </ScrollView>
    <Sheet open={sheet === 'unlock'} onClose={() => setSheet(null)} title="How long?">
      <View style={styles.choices}>{[5, 10, 15].map((n) => <Press key={n} accessibilityRole="button" accessibilityLabel={`${n} minutes`} accessibilityState={{ disabled: n > allowanceLeft || mode !== 'focus' }} disabled={n > allowanceLeft || mode !== 'focus'} onPress={() => { if (takeUnlock(n)) setSheet(null); }} style={[styles.choice, n > allowanceLeft && styles.disabled]}><Text variant="hero">{n}</Text><Text variant="label">min</Text></Press>)}</View>
      <Text>Tap before you open a distracting app.</Text><TextLink label="How this works" onPress={() => setSheet('how')} />
    </Sheet>
    <Sheet open={sheet === 'how'} onClose={() => setSheet(null)} title="How this works">
      <Text>Talon uses the honor system. Nothing is blocked. Tap unlock before opening a distracting app. Laptop unlocks count too.</Text>
      <Text>Pause for an offline break. Paused time does not count, and the timer resumes on its own. You can close Talon or lock your phone while focusing.</Text>
      <Button label="Done" onPress={() => setSheet(null)} />
    </Sheet>
  </View>;
}

function Finished({ session, bands, progress, score, error, width, height }: { session: FocusSession; bands: FeatherBand[]; progress: SharedValue<number>; score: number | null; error: string | null; width: number; height: number }) {
  const minutes = Math.round(sessionTimes(session, session.endedAt ?? session.startedAt).taskMinutes);
  const unlocks = session.unlocks.length;
  return (
    <LandGroup>
      <View style={styles.finish}>
        <View style={styles.finishText}>
          {minutes > 0 ? (
            <View style={styles.minutes}><Roll text={String(minutes)} size={64} accessibilityLabel={`${minutes} minutes`} /><Text variant="heading">min</Text></View>
          ) : (
            <Text variant="title" accessibilityRole="header">Under a minute</Text>
          )}
          <Text style={styles.center}>{unlocks === 0 ? 'No unlocks' : `${unlocks} ${unlocks === 1 ? 'unlock' : 'unlocks'}`}{score === null ? '' : `, ${score} points`}</Text>
          {session.endReason === 'submitted' ? <Text style={styles.center}>Blackbaud shows you turned it in.</Text> : null}
          {error ? <Text color="error" accessibilityRole="alert">{error}</Text> : null}
        </View>
        <View style={styles.grown}><Feather width={Math.min(width * 0.62, 260)} height={Math.min(340, height * 0.42)} bands={bands} progress={progress} /></View>
        <Land order={4}><Button label="Done" full onPress={() => router.replace('/')} /></Land>
      </View>
    </LandGroup>
  );
}

function Clock({ session, expected, birdY, dim, progress, screenHeight, screenWidth, onMode }: { session: FocusSession; expected: number | null; birdY: SharedValue<number>; dim: SharedValue<number>; progress: SharedValue<number>; screenHeight: number; screenWidth: number; onMode: (mode: Mode) => void }) {
  const now = useNow(1000);
  const reduce = useReducedMotion();
  const paused = isPaused(session, now);
  const open = session.unlocks.filter((u) => u.startedAt <= now && u.startedAt + u.minutes * 60000 > now).sort((a, b) => b.startedAt - a.startedAt)[0];
  const mode: Mode = paused ? 'paused' : open ? 'unlocked' : 'focus';
  const latest = Math.max(session.startedAt, ...session.unlocks.map((u) => u.startedAt));
  const active = sessionTimes(session, now).activeMinutes;
  const since = Math.max(0, active - sessionTimes(session, latest).activeMinutes);
  const pauseEnd = pauseEndsAt(session);
  useEffect(() => { onMode(mode); }, [mode, onMode]);
  const climbed = Math.floor(since);
  const share = expected && expected > 0 ? Math.min(1, Math.round((active / expected) * 200) / 200) : 0;
  useEffect(() => {
    // Quick at first, so the first few minutes already show.
    const climb = 1 - (1 - Math.min(1, climbed / 45)) ** 2;
    const target = screenHeight * (mode === 'focus' ? LOW - climb * (LOW - HIGH) : mode === 'paused' ? LOW + 0.03 : LOW + 0.02);
    birdY.set(reduce ? target : mode === 'unlocked' ? withSpring(target, DROP) : withTiming(target, DRIFT));
    dim.set(withTiming(mode === 'paused' ? 0.4 : mode === 'unlocked' ? 0.18 : 0, FADE));
  }, [mode, climbed, screenHeight, birdY, dim, reduce]);
  useEffect(() => { progress.set(withTiming(share, reduce ? FADE : DRIFT)); }, [share, progress, reduce]);
  const status = paused ? `Paused, resumes in ${clockText(Math.max(0, (pauseEnd ?? now) - now))}` : open ? `Unlocked, ${clockText(open.startedAt + open.minutes * 60000 - now)} left` : climbed === 0 ? 'Just took off' : `${climbed} ${climbed === 1 ? 'minute' : 'minutes'} ${session.unlocks.length ? 'since your last unlock' : 'without an unlock'}`;
  const time = clockText(active * 60000);
  const size = Math.min(72, Math.max(24, (screenWidth - 64) / (time.length * 0.86)));
  return <><Roll clock text={time} size={size} accessibilityLabel={`${Math.floor(active)} minutes elapsed`} /><Text variant="label" style={styles.center}>{status}</Text>{expected ? <Text>of about {expected} min</Text> : null}</>;
}
function Action({ label, detail, disabled, onPress }: { label: string; detail?: string; disabled?: boolean; onPress: () => void }) {
  return <Press accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} haptic style={styles.action}><Text variant="item" color={disabled ? 'textMuted' : 'text'}>{label}</Text>{detail ? <Text variant="meta" color="textMuted">{detail}</Text> : null}</Press>;
}
const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: palette.dark.background }, content: { flexGrow: 1, paddingHorizontal: space.lg, paddingBottom: space.md }, top: { flexDirection: 'row', alignItems: 'center', minHeight: 56 }, hide: { width: 44, height: 44, alignItems: 'flex-start', justifyContent: 'center' }, title: { flex: 1, paddingHorizontal: space.sm }, topSpacer: { width: 44 }, center: { textAlign: 'center' }, middle: { flex: 1, minHeight: 420, alignItems: 'center', paddingTop: space.lg, gap: space.xs }, sideFeather: { position: 'absolute', right: space.xs, top: '31%' }, bottom: { gap: space.sm }, row: { flexDirection: 'row', gap: space.sm }, action: { flex: 1, minHeight: 56, justifyContent: 'center', alignItems: 'center', borderRadius: radius.control, backgroundColor: palette.dark.raised }, disabled: { opacity: 0.45 }, choices: { flexDirection: 'row', gap: space.sm }, choice: { flex: 1, minHeight: 90, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.dark.raised, borderRadius: radius.control }, finish: { flex: 1, minHeight: 480, justifyContent: 'space-between', gap: space.lg, paddingTop: space.lg }, finishText: { alignItems: 'center', gap: space.sm }, minutes: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm }, grown: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
