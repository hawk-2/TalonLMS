import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { AppUpdates } from '@/components/app-updates';
import { ConnectionCheck } from '@/components/connection-check';
import { FocusSettings } from '@/components/focus/focus-settings';
import { ForgetBrowserSession } from '@/components/forget-browser';
import { syncLabel } from '@/components/data-states';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen } from '@/components/ui';
import { courses, plural } from '@/data/logic';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';

export default function SettingsScreen() {
  const scheme = useColorScheme();
  const store = useStore();
  const { sources, account, lastUsername } = store;
  const classes = courses(store.assignments);
  const [signingOut, setSigningOut] = useState(false);

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Settings
      </Text>
      <Card title="Blackbaud account">
        <Text variant="item">{lastUsername ? `Signed in as ${lastUsername}` : 'Signed in'}</Text>
        <Text variant="meta" color={account.blackbaud ? 'textMuted' : 'error'}>
          {account.blackbaud
            ? 'Talon renews the sign-in when it expires.'
            : 'The sign-in has expired. Sign in again.'}
        </Text>
        <View style={styles.row}>
          <Button
            label="Sign in again"
            outline
            onPress={() =>
              lastUsername
                ? router.push({ pathname: '/sign-in', params: { username: lastUsername } })
                : router.push('/connect')
            }
          />
          <Button
            label="Sign out"
            outline
            disabled={signingOut}
            onPress={() => setSigningOut(true)}
          />
        </View>
      </Card>

      {signingOut ? (
        <ForgetBrowserSession
          onDone={() => {
            store.disconnect();
            router.replace('/connect');
          }}
        />
      ) : null}

      <Card title="Your classes">
        {classes.length ? (
          classes.map((c, index) => (
            <View key={c.name} style={styles.source}>
              {index > 0 ? <Divider /> : null}
              <Text variant="item">{c.name}</Text>
              <Text variant="meta" color="textMuted">
                {c.sources.join(' and ')} · {c.count} {plural(c.count, 'assignment')}
              </Text>
            </View>
          ))
        ) : (
          <Text color="textMuted">No classes have been read yet.</Text>
        )}
      </Card>

      <Text variant="heading" accessibilityRole="header">
        Connected sources
      </Text>
      <Text variant="subtitle" color="textMuted">
        {store.hosted
          ? "Read through your team's Talon service."
          : 'Read through the Talon gateway on this computer.'}
      </Text>
      <Card>
        {sources.length ? (
          sources.map((s, index) => (
            <View key={s.id} style={styles.source}>
              {index > 0 ? <Divider /> : null}
              <Text variant="item">{s.name}</Text>
              <Text variant="meta" color={s.ok ? 'textMuted' : 'error'}>
                {s.ok
                  ? `Synced ${syncLabel(s.syncedAt)}`
                  : s.reason === 'permission'
                    ? `Permission required. Cached work stays visible from ${syncLabel(s.syncedAt)}.`
                    : `Could not refresh. Last successful sync: ${syncLabel(s.syncedAt)}.`}
              </Text>
            </View>
          ))
        ) : (
          <Text color="textMuted">Nothing has been read yet.</Text>
        )}
        <Text variant="meta" color="textMuted">
          A failed refresh does not mean schoolwork is completed or missing.
        </Text>
        <Button label="Refresh" outline onPress={store.refresh} />
      </Card>

      <FocusSettings />

      <Card title="Appearance">
        <Text color="textMuted">
          Follows your device: {scheme === 'dark' ? 'dark' : 'light'} theme.
        </Text>
      </Card>
      <ConnectionCheck />
      <AppUpdates />
      <Button label="Back to overview" outline onPress={() => router.navigate('/')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md },
  source: { gap: space.xs },
});
