import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clockText, useNow } from '@/components/focus/use-now';
import { Text } from '@/components/text';
import { Button, Card, Screen, TextLink } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { DAILY_ALLOWANCE_MINUTES } from '@/data/focus-types';
import { plural } from '@/data/logic';
import { fonts, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const UNLOCK_CHOICES = [5, 10, 15];

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** The running focus session, shown full screen over the tabs. */
export default function FocusScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { current, sessions, allowanceLeft, error, takeUnlock, finishFocus } = useFocus();
  const now = useNow(1000);

  const done = async () => {
    if (await finishFocus('done')) leave();
  };

  const ended = sessions.filter((s) => s.endedAt !== undefined).at(-1);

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
            elapsed={now - current.startedAt}
            unlocks={current.unlocks}
            now={now}
            allowanceLeft={allowanceLeft}
            error={error}
            onUnlock={takeUnlock}
            onDone={done}
            onHide={leave}
          />
        ) : (
          <>
            <Text variant="title" accessibilityRole="header">
              No session is running
            </Text>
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
  elapsed,
  unlocks,
  now,
  allowanceLeft,
  error,
  onUnlock,
  onDone,
  onHide,
}: {
  title: string;
  course: string;
  elapsed: number;
  unlocks: { startedAt: number; minutes: number }[];
  now: number;
  allowanceLeft: number;
  error: string | null;
  onUnlock: (minutes: number) => boolean;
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
        {course}
      </Text>

      <Card title="Elapsed">
        <Text
          accessibilityLabel={`${Math.floor(elapsed / 60_000)} minutes elapsed`}
          style={styles.clock}>
          {clockText(elapsed)}
        </Text>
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
              disabled={Boolean(open) || allowanceLeft < minutes}
              onPress={() => onUnlock(minutes)}
            />
          ))}
        </View>
        {allowanceLeft <= 0 ? <Text color="textMuted">No allowance is left today.</Text> : null}
        {error ? (
          <Text color="error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </Card>

      <Button label="Done" onPress={onDone} />

      <Text variant="meta" color="textMuted">
        Locking or switching off your phone counts as focused. Talon doesn&apos;t need to stay open.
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
