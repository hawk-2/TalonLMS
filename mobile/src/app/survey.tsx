import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Card, Screen, TextLink } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import type { SurveyAnswers } from '@/data/focus-types';
import { dateHeading } from '@/data/logic';
import { completeAnswers, emptyDraft, MAX_SURVEY_TEXT, type SurveyDraft } from '@/data/survey';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

type Option<T> = { value: T; label: string };

const SESSIONS: Option<SurveyAnswers['sessions']>[] = [
  { value: '0', label: '0' },
  { value: '1', label: '1' },
  { value: '2-3', label: '2–3' },
  { value: '4+', label: '4+' },
];
const ESTIMATE: Option<SurveyAnswers['estimate']>[] = [
  { value: 'much-shorter', label: 'Much shorter' },
  { value: 'bit-short', label: 'A bit short' },
  { value: 'about-right', label: 'About right' },
  { value: 'bit-long', label: 'A bit long' },
  { value: 'much-longer', label: 'Much longer' },
];
const HONESTY: Option<SurveyAnswers['honesty']>[] = [
  { value: 'always', label: 'Always' },
  { value: 'mostly', label: 'Mostly' },
  { value: 'sometimes', label: 'Sometimes' },
  { value: 'rarely', label: 'Rarely' },
];
const PUSH: Option<SurveyAnswers['push']>[] = [1, 2, 3, 4, 5].map((n) => ({
  value: n as SurveyAnswers['push'],
  label: String(n),
}));

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** The mock competition's survey, shown full screen over the tabs. */
export default function SurveyScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { surveyCycle, submitSurvey } = useFocus();
  // The day is fixed when the survey opens, so it can't change under the student at midnight.
  const [cycle] = useState(surveyCycle);
  const [choices, setChoices] = useState<SurveyDraft>(emptyDraft);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<'sent' | 'queued' | null>(null);

  // The text boxes keep their own text, so typing here never feeds back into them.
  const answers = completeAnswers(choices);

  const send = async () => {
    const ready = completeAnswers(choices);
    if (!ready || sending) return;
    setSending(true);
    const sent = await submitSurvey(cycle, ready);
    setSending(false);
    setResult(sent ? 'sent' : 'queued');
  };

  const typed = (key: 'fair' | 'timing' | 'confusing' | 'change') => (value: string) =>
    setChoices((current) => ({ ...current, [key]: value }));

  return (
    <View
      style={[
        styles.fill,
        { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}>
      <Screen>
        <TextLink label={result ? 'Close' : 'Back to Talon'} onPress={leave} />
        <Text variant="title" accessibilityRole="header">
          How did last night go?
        </Text>
        {result ? (
          <Card>
            <Text variant="heading" accessibilityLiveRegion="polite">
              Thanks. We&apos;ll ship fixes before the next round.
            </Text>
            {result === 'queued' ? (
              <Text color="textMuted">
                Talon couldn&apos;t reach its service, so your answers are kept on this phone and go out
                next time you open the app.
              </Text>
            ) : null}
            <Button label="Close" onPress={leave} />
          </Card>
        ) : (
          <>
            <Text color="textMuted">About {dateHeading(cycle)}. It takes about 3 minutes.</Text>

            <Card>
              <Choice
                label="How many Talon sessions did you do yesterday?"
                options={SESSIONS}
                value={choices.sessions}
                onChange={(sessions) => setChoices({ ...choices, sessions })}
              />
            </Card>
            <Card>
              <Choice
                label="How close was Talon's time estimate to how long the work took?"
                options={ESTIMATE}
                value={choices.estimate}
                onChange={(estimate) => setChoices({ ...choices, estimate })}
              />
            </Card>
            <Card>
              <TextField
                label="Did your score feel fair? Why or why not?"
                multiline
                onChange={typed('fair')}
              />
            </Card>
            <Card>
              <Choice
                label="Did you tap Take 5/10/15 every time you used your phone for something else?"
                note="This answer is anonymous."
                options={HONESTY}
                value={choices.honesty}
                onChange={(honesty) => setChoices({ ...choices, honesty })}
              />
            </Card>
            <Card>
              <Choice
                label="How much did the leaderboard push you to keep working?"
                note="1 is not at all, 5 is a lot."
                options={PUSH}
                value={choices.push}
                onChange={(push) => setChoices({ ...choices, push })}
              />
            </Card>
            <Card>
              <TextField
                label="Did Talon plan your work at times that suited you?"
                multiline
                onChange={typed('timing')}
              />
            </Card>
            <Card>
              <TextField label="What was confusing or broken?" multiline onChange={typed('confusing')} />
            </Card>
            <Card>
              <TextField
                label="If you could change one thing before tonight, what would it be?"
                multiline
                onChange={typed('change')}
              />
            </Card>

            <Text variant="meta" color="textMuted">
              Pick an answer for each multiple-choice question. Written answers are optional, up to{' '}
              {MAX_SURVEY_TEXT} characters.
            </Text>
            <Button label={sending ? 'Sending' : 'Send'} disabled={!answers || sending} onPress={send} />
          </>
        )}
      </Screen>
    </View>
  );
}

function Choice<T extends string | number>({
  label,
  note,
  options,
  value,
  onChange,
}: {
  label: string;
  note?: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.field} accessibilityRole="radiogroup">
      <Text variant="subtitle" style={{ fontFamily: fonts.medium }}>
        {label}
      </Text>
      {note ? (
        <Text variant="meta" color="textMuted">
          {note}
        </Text>
      ) : null}
      <View style={styles.options}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(o.value)}
              style={[
                styles.option,
                { borderColor: selected ? colors.primary : colors.outline },
                selected && { backgroundColor: colors.selected },
              ]}>
              <Text color={selected ? 'onSelected' : 'text'} style={selected ? { fontFamily: fonts.bold } : undefined}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  field: { gap: space.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  option: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderRadius: radius.control,
  },
});
