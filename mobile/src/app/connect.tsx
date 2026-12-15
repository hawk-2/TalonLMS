import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConnectionCheck } from '@/components/connection-check';
import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen, TextLink } from '@/components/ui';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** The startup menu: pick a saved Blackbaud username or add one, then sign in. */
export default function ConnectScreen() {
  const store = useStore();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { usernames, lastUsername } = store;
  const [resetting, setResetting] = useState(false);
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
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <Screen>
        <Text color="primary" style={styles.wordmark}>
          talon.
        </Text>
        <Text variant="title" accessibilityRole="header">
          Sign in to Blackbaud
        </Text>
        <Text color="textMuted">
          Choose who is signing in. Talon remembers your username on this phone.
        </Text>

        <Card title={usernames.length ? 'Your usernames' : 'Your school username'}>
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
          {needsTeamCode ? (
            <TextField
              label="Team code"
              hint="Ask whoever set up Talon for your team."
              onChange={(value) => {
                team.current = value;
              }}
            />
          ) : null}
          <Button label="Continue to sign-in" onPress={next} />
        </Card>

        {error ? (
          <Text color="error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Text variant="subtitle" color="textMuted">
          Talon does not submit assignments to Blackbaud or change grades. Your sign-in stays on
          this phone.
        </Text>
        <ConnectionCheck />
        <TextLink
          label={resetting ? 'Clearing' : 'Having trouble? Reset Talon on this phone'}
          onPress={() => {
            setResetting(true);
            void store.resetAll().finally(() => {
              setResetting(false);
              setSelected('');
              setAdding(true);
              setError('Talon was reset. Add your username to start again.');
            });
          }}
        />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  wordmark: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32 },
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
