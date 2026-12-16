import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clockText, useNow } from '@/components/focus/use-now';
import { Text } from '@/components/text';
import { Button, Card, Screen, TextLink } from '@/components/ui';
import { formatDifficulty, sessionTimes } from '@/data/focus-formulas';
import { isPaused, pauseEndsAt, pausesLeft } from '@/data/focus-session';
import { useFocus } from '@/data/focus-store';
import { DAILY_ALLOWANCE_MINUTES, MAX_PAUSE_MINUTES, MAX_PAUSES } from '@/data/focus-types';
import { plural } from '@/data/logic';
import { fonts, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const UNLOCK_CHOICES = [5, 10, 15];
/** How often laptop unlocks are pulled in while this screen is open. */
const EXTENSION_SYNC_MS = 60_000;

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** The running focus session, shown full screen over the tabs. */
export default function FocusScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { current, sessions, allowanceLeft, error, takeUnlock, pauseFocus, resumeFocus, syncExtensionUnlocks, finishFocus, resultFor } =
    useFocus();
  const now = useNow(1000);

  useEffect(() => {
    void syncExtensionUnlocks();
    const timer = setInterval(() => void syncExtensionUnlocks(), EXTENSION_SYNC_MS);
    return () => clearInterval(timer);
  }, [syncExtensionUnlocks]);

  const done = async () => {
    if (await finishFocus('done')) leave();
  };

  const ended = sessions.filter((s) => s.endedAt !== undefined).at(-1);
  const result = ended ? resultFor(ended) : null;

  return (
    <View
      style={[
        styles.fill,
        { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}>
      <Screen>
        {current ? (
          <Running
            title={current.title}
            course={current.course}
            difficulty={current.difficulty}
            elapsed={sessionTimes(current, now).activeMinutes * 60_000}
            paused={isPaused(current, now)}
            pausesLeft={pausesLeft(current)}
            pauseEndsAt={pauseEndsAt(current)}
            unlocks={current.unlocks}
            now={now}
            allowanceLeft={allowanceLeft}
            error={error}
            onUnlock={takeUnlock}
            onPause={pauseFocus}
            onResume={resumeFocus}
            onDone={done}
            onHide={leave}
          />
        ) : (
          <>
            <Text variant="title" accessibilityRole="header">
              No session is running
            </Text>
            {ended && result ? (
              <Card title="Session score">
                <Text style={styles.clock} accessibilityLabel={`Score ${Math.round(result.score)}`}>
                  {Math.round(result.score)}
                </Text>
                <Text color="textMuted">
                  {ended.title}: {result.taskMinutes} min of task time against {result.expectedMinutes} min
                  expected. {result.unlockCount} {plural(result.unlockCount, 'unlock')} taken
                  {result.distractedMinutes > 0 ? ` (${result.distractedMinutes} min)` : ''}. Difficulty{' '}
                  {formatDifficulty(ended.difficulty)}.
                </Text>
              </Card>
            ) : null}
            <Card>
              <Text color="textMuted">
                {ended?.endReason === 'submitted'
                  ? `Talon saw that ${ended.title} was submitted and ended the session.`
                  : 'Start one from the Now card on the Home tab.'}
              </Text>
              {error ? (
                <Text color="error" accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}
              <Button label="Back to Talon" onPress={leave} />
            </Card>
          </>
        )}
      </Screen>
    </View>
  );
}

function Running({
  title,
  course,
  difficulty,
  elapsed,
  paused,
  pausesLeft: pausesRemaining,
  pauseEndsAt: pauseEnds,
  unlocks,
  now,
  allowanceLeft,
  error,
  onUnlock,
  onPause,
  onResume,
  onDone,
  onHide,
}: {
  title: string;
  course: string;
  difficulty: number;
  elapsed: number;
  paused: boolean;
  pausesLeft: number;
  pauseEndsAt: number | null;
  unlocks: { startedAt: number; minutes: number }[];
  now: number;
  allowanceLeft: number;
  error: string | null;
  onUnlock: (minutes: number) => boolean;
  onPause: () => boolean;
  onResume: () => boolean;
  onDone: () => void;
  onHide: () => void;
}) {
  const taken = unlocks.reduce((sum, u) => sum + u.minutes, 0);
  const open = unlocks.find((u) => u.startedAt + u.minutes * 60_000 > now);
  const remaining = open ? open.startedAt + open.minutes * 60_000 - now : 0;

  return (
    <>
      <TextLink label="Back to Talon" onPress={onHide} />
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="label" color="textMuted">
        {course} · Difficulty {formatDifficulty(difficulty)}
      </Text>

      <Card title={paused ? 'Elapsed (paused)' : 'Elapsed'}>
        <Text
          accessibilityLabel={`${Math.floor(elapsed / 60_000)} minutes elapsed`}
          style={styles.clock}>
          {clockText(elapsed)}
        </Text>
        {paused ? (
          <Text variant="item" color="primary" accessibilityLiveRegion="polite">
            Paused. The timer is stopped and this isn&apos;t counted as a distraction.
            {pauseEnds !== null ? ` It resumes on its own in ${clockText(Math.max(0, pauseEnds - now))}.` : ''}
          </Text>
        ) : null}
        <Button
          label={paused ? 'Resume' : `Pause (${pausesRemaining} left)`}
          outline
          disabled={!paused && pausesRemaining <= 0}
          onPress={() => (paused ? onResume() : onPause())}
        />
        {!paused && pausesRemaining <= 0 ? (
          <Text variant="meta" color="textMuted">
            Both pauses are used. A session gets {MAX_PAUSES}, up to {MAX_PAUSE_MINUTES} min each.
          </Text>
        ) : null}
        <Text color="textMuted">
          {unlocks.length} {plural(unlocks.length, 'unlock')} taken ({taken} min). {allowanceLeft} of{' '}
          {DAILY_ALLOWANCE_MINUTES} min of today&apos;s allowance left.
        </Text>
      </Card>

      <Card title="Need a break from focus?">
        {open ? (
          <Text variant="item" color="primary">
            Unlocked: {clockText(remaining)} left. Back to work when it ends.
          </Text>
        ) : (
          <Text color="textMuted">
            Tap before you open a distracting app. Talon counts the minutes from the tap.
          </Text>
        )}
        <View style={styles.row}>
          {UNLOCK_CHOICES.map((minutes) => (
            <Button
              key={minutes}
              label={`Take ${minutes} min`}
              outline
              disabled={paused || Boolean(open) || allowanceLeft < minutes}
              onPress={() => onUnlock(minutes)}
            />
          ))}
        </View>
        {allowanceLeft <= 0 ? (
          <Text color="textMuted">No allowance is left today.</Text>
        ) : allowanceLeft < Math.max(...UNLOCK_CHOICES) ? (
          <Text color="textMuted">
            {allowanceLeft} min of allowance left today, so longer unlocks are off. Laptop unlocks count too.
          </Text>
        ) : null}
        {error ? (
          <Text color="error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </Card>

      <Button label="Done" onPress={onDone} />

      <Text variant="meta" color="textMuted">
        Pause for a clean offline break, like a meal or a walk. Paused time isn&apos;t counted. Locking or
        switching off your phone counts as focused. Talon doesn&apos;t need to stay open.
        During this test it&apos;s the honor system: nothing is blocked, so tap Take min before you
        open a distracting app.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clock: { fontFamily: fonts.display, fontSize: 44, lineHeight: 52, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
