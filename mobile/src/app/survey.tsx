import { router, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Land } from '@/components/motion/land';
import { Sheet } from '@/components/motion/sheet';
import { Press } from '@/components/motion/press';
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
  const [step, setStep] = useState(0);
  const [back, setBack] = useState(false);
  const [sending, setSending] = useState(false);
  const navigation = useNavigation();
  const [pending, setPending] = useState<Parameters<typeof navigation.dispatch>[0] | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<'sent' | 'queued' | null>(null);

  const answered = Object.values(choices).some((value) => value !== undefined && value !== '');
  usePreventRemove(answered && !result && !confirmed, ({ data }) => setPending(data.action));
  useEffect(() => { if (confirmed && pending) navigation.dispatch(pending); }, [confirmed, pending, navigation]);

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
              Thanks for sharing.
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

            <View style={styles.count}>
            <View accessibilityLabel={`Question ${step + 1} of 8`} style={[styles.progress, { backgroundColor: colors.raised }]}><View style={{ width: `${((step + 1) / 8) * 100}%`, height: 4, backgroundColor: colors.primary }} /></View>
            <Text variant="label" color="textMuted" accessible={false} aria-hidden>{step + 1} of 8</Text>
            </View>
            <Land key={step} order={0} from={back ? 'left' : 'right'}>
            {step === 0 ? <Choice label="How many Talon sessions did you do yesterday?" options={SESSIONS} value={choices.sessions} onChange={(sessions) => setChoices({ ...choices, sessions })} /> : null}
            {step === 1 ? <Choice label="How close was Talon's time estimate to how long the work took?" options={ESTIMATE} value={choices.estimate} onChange={(estimate) => setChoices({ ...choices, estimate })} /> : null}
            {step === 2 ? <Choice label="Did you tap Unlock before using your phone for something else?" note="This answer is anonymous." options={HONESTY} value={choices.honesty} onChange={(honesty) => setChoices({ ...choices, honesty })} /> : null}
            {step === 3 ? <Choice label="How much did the leaderboard push you to keep working?" note="1 is not at all, 5 is a lot." options={PUSH} value={choices.push} onChange={(push) => setChoices({ ...choices, push })} /> : null}
            {step === 4 ? <TextField key="fair" label="Did your score feel fair? Why or why not?" multiline defaultValue={choices.fair} onChange={typed('fair')} /> : null}
            {step === 5 ? <TextField key="timing" label="Did Talon plan your work at times that suited you?" multiline defaultValue={choices.timing} onChange={typed('timing')} /> : null}
            {step === 6 ? <TextField key="confusing" label="What was confusing or broken?" multiline defaultValue={choices.confusing} onChange={typed('confusing')} /> : null}
            {step === 7 ? <TextField key="change" label="If you could change one thing before tonight, what would it be?" multiline defaultValue={choices.change} onChange={typed('change')} /> : null}
            {step >= 4 ? <Text variant="meta" color="textMuted">Written answers are optional, up to {MAX_SURVEY_TEXT} characters.</Text> : null}
            </Land>
            <View style={styles.navigation}>
              {step > 0 ? <Button label="Back" outline onPress={() => { setBack(true); setStep(step - 1); }} /> : null}
              {step < 7 ? <View style={styles.next}><Button label="Next" full disabled={step === 0 ? !choices.sessions : step === 1 ? !choices.estimate : step === 2 ? !choices.honesty : step === 3 ? !choices.push : false} onPress={() => { setBack(false); setStep(step + 1); }} /></View> : <View style={styles.next}><Button full label={sending ? 'Sending' : 'Send'} disabled={!answers || sending} onPress={send} /></View>}
            </View>
          </>
        )}
      </Screen>
      <Sheet open={pending !== null && !confirmed} onClose={() => setPending(null)} title="Leave the survey?">
        <Text>Your answers won&apos;t be saved.</Text>
        <Button label="Keep going" full onPress={() => setPending(null)} />
        <Button label="Leave" outline full onPress={() => setConfirmed(true)} />
      </Sheet>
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
  // One or two characters each, so they fit side by side.
  const short = options.every((o) => o.label.length <= 3);
  return (
    <View style={styles.field} accessibilityRole="radiogroup">
      <Text variant="heading">
        {label}
      </Text>
      {note ? (
        <Text variant="meta" color="textMuted">
          {note}
        </Text>
      ) : null}
      <View style={[styles.options, short && styles.across]}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Press
              key={String(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(o.value)}
              style={[
                styles.option,
                short && styles.short,
                { borderColor: selected ? colors.primary : colors.outline },
                selected && { backgroundColor: colors.selected },
              ]}>
              <Text color={selected ? 'onSelected' : 'text'} style={selected ? { fontFamily: fonts.bold } : undefined}>
                {o.label}
              </Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  field: { gap: space.sm },
  options: { gap: space.sm, paddingTop: space.sm },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.sm },
  progress: { flex: 1, height: 4, overflow: 'hidden', borderRadius: 2 },
  across: { flexDirection: 'row' },
  short: { flex: 1, alignItems: 'center' },
  next: { flex: 1 },
  navigation: { marginTop: space.lg, flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  option: {
    minHeight: 56,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderRadius: radius.control,
  },
});
