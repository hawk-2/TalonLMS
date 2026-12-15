import { router } from 'expo-router';
import { Pressable, StyleSheet, Switch, useColorScheme, View } from 'react-native';

import { syncLabel } from '@/components/data-states';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen } from '@/components/ui';
import { courses, plural } from '@/data/logic';
import type { DemoState } from '@/data/snapshot';
import { useStore } from '@/data/store';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const STATES: { value: DemoState; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Nothing upcoming' },
  { value: 'stale', label: 'Google Classroom out of date' },
  { value: 'error', label: 'Nothing loads' },
];

export default function SettingsScreen() {
  const scheme = useColorScheme();
  const colors = useColors();
  const store = useStore();
  const { mode, sources, demoState } = store;
  const classes = courses(store.assignments);

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Settings
      </Text>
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
        {mode === 'demo'
          ? 'Demo records. No account is connected.'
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
                  ? mode === 'demo'
                    ? 'Demo data'
                    : `Synced ${syncLabel(s.syncedAt)}`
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
        {mode === 'live' ? (
          <View style={styles.row}>
            <Button label="Refresh" outline onPress={store.refresh} />
            <Button
              label="Disconnect"
              outline
              onPress={() => {
                store.disconnect();
                router.replace('/connect');
              }}
            />
          </View>
        ) : (
          <Button label="Connect real classes" outline onPress={() => router.push('/connect')} />
        )}
      </Card>

      {mode === 'demo' ? (
        <Card title="Demo controls">
          <View style={styles.row}>
            <Text style={styles.flex}>Lose the connection when turning work in</Text>
            <Switch
              accessibilityLabel="Lose the connection when turning work in"
              value={store.offline}
              onValueChange={store.setOffline}
            />
          </View>
          <Divider />
          <Text variant="label">Show the app as</Text>
          {STATES.map((state) => {
            const selected = state.value === demoState;
            return (
              <Pressable
                key={state.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => store.setDemoState(state.value)}
                style={[styles.option, selected && { backgroundColor: colors.selected }]}>
                <Text color={selected ? 'onSelected' : 'text'}>{state.label}</Text>
              </Pressable>
            );
          })}
          <Button label="Reset demo data" outline onPress={store.resetDemo} />
        </Card>
      ) : null}

      <Card title="Appearance">
        <Text color="textMuted">
          Follows your device: {scheme === 'dark' ? 'dark' : 'light'} theme.
        </Text>
      </Card>
      <Button label="Back to overview" outline onPress={() => router.navigate('/')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md },
  source: { gap: space.xs },
  option: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.card,
  },
});
