import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Sunrise, useSunriseHeight } from '@/components/scene/sunrise';
import { HEAVY, FADE } from '@/theme/motion';

import { ConnectionCheck } from '@/components/connection-check';
import { Sheet } from '@/components/motion/sheet';
import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Divider, Screen, TextLink } from '@/components/ui';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** The startup menu: pick a saved Blackbaud username or add one, then sign in. */
export default function ConnectScreen() {
  const store = useStore();
  const colors = useColors();
  const sunrise = useSunriseHeight();
  const motion = useSharedValue(0);
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => { motion.set(reduce ? 0 : 32); motion.set(reduce ? withTiming(0, FADE) : withSpring(0, HEAVY)); }, [step, motion, reduce]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: motion.get() }] }));
  const { usernames, lastUsername } = store;
  const [resetting, setResetting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [selected, setSelected] = useState(lastUsername);
  const [adding, setAdding] = useState(usernames.length === 0);
  const [error, setError] = useState<string | null>(null);
  const typed = useRef('');
  const team = useRef(store.account.teamCode);
  const needsTeamCode = !store.teamCodeBuiltIn && !store.account.teamCode;

  const next = () => {
    const name = (adding ? typed.current : selected).trim();
    if (!name) return setError('Choose a username or add one.');
    if (/\s/.test(name) || name.includes('@')) {
      return setError('Use the part of your school email before the @.');
    }
    if (needsTeamCode && step === 0) { setError(null); setStep(1); return; }
    const code = needsTeamCode ? team.current.trim() : store.account.teamCode;
    if (!code && store.hosted) return setError('Enter the team code.');
    setError(null);
    // A typed code is saved only after the service accepts it, so a typo can't get stuck.
    router.push({
      pathname: '/sign-in',
      params: needsTeamCode ? { username: name, team: code } : { username: name },
    });
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Screen scene={<Sunrise />} sceneHeight={sunrise}>
        <Text color="primary" style={styles.wordmark}>talon</Text>
        <Text variant="heading">Sign in with your school account to see tonight&apos;s homework.</Text>
        <Animated.View style={slide}>
        <View style={styles.form}>{usernames.length ? <Text variant="heading" accessibilityRole="header">Your usernames</Text> : null}
          <View style={step !== 0 && styles.hidden}>
          {usernames.map((name, index) => {
            const on = !adding && name === selected;
            return (
              <View key={name} style={styles.entry}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.row}>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={name}
                    onPress={() => {
                      setSelected(name);
                      setAdding(false);
                    }}
                    style={[styles.option, on && { backgroundColor: colors.selected }]}>
                    <Text color={on ? 'onSelected' : 'text'}>{name}</Text>
                  </Pressable>
                  <TextLink
                    label="Forget"
                    onPress={() => {
                      store.forgetUsername(name);
                      if (name === selected) setSelected('');
                      if (usernames.length === 1) setAdding(true);
                    }}
                  />
                </View>
              </View>
            );
          })}
          {usernames.length ? (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: adding }}
              onPress={() => setAdding(true)}
              style={[styles.option, adding && { backgroundColor: colors.selected }]}>
              <Text color={adding ? 'onSelected' : 'text'}>Add another username</Text>
            </Pressable>
          ) : null}
          {adding ? (
            <TextField
              label="School username"
              hint="The part before the @ in your school email."
              onChange={(value) => {
                typed.current = value;
              }}
            />
          ) : null}
          </View>
          {needsTeamCode && step === 1 ? (
            <TextField
              label="Team code"
              hint="Ask whoever set up Talon for your team."
              onChange={(value) => {
                team.current = value;
              }}
            />
          ) : null}
          {step === 1 ? <TextLink label="Back" onPress={() => setStep(0)} /> : null}
          <Button label="Continue" full onPress={next} />
        </View>
        </Animated.View>

        {error ? (
          <Text color="error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Text variant="subtitle" color="textMuted">
          Talon does not submit assignments to Blackbaud or change grades. Your sign-in stays on {Platform.OS === 'web' ? 'this browser' : 'this phone'}.
        </Text>
        <ConnectionCheck />
        <TextLink label="Having trouble? Reset Talon" onPress={() => setConfirming(true)} />
      </Screen>
      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Reset Talon?">
        <Text color="textMuted">
          This clears your usernames, sign-in and saved work from this {Platform.OS === 'web' ? 'browser' : 'phone'}. Blackbaud keeps your
          assignments and grades.
        </Text>
        <Button
          label={resetting ? 'Clearing' : 'Reset'}
          full
          disabled={resetting}
          onPress={() => {
            setResetting(true);
            void store.resetAll().finally(() => {
              setResetting(false);
              setConfirming(false);
              setSelected('');
              setAdding(true);
              setError('Talon was reset. Add your username to start again.');
            });
          }}
        />
        <Button label="Cancel" outline full onPress={() => setConfirming(false)} />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  form: { gap: space.sm },
  hidden: { display: 'none' },
  wordmark: { fontFamily: fonts.display, fontSize: 36, lineHeight: 44 },
  entry: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  option: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.card,
  },
});
