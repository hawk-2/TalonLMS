import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { staleSources } from '@/data/snapshot';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from './text';
import { Button, Card, Screen } from './ui';

type Area = 'home' | 'classroom' | 'planner' | 'intelligence';

const COPY: Record<Area, { loading: string; title: string; detail: string; retry: string }> = {
  home: {
    loading: 'Refreshing assignments…',
    title: 'Your classes could not load',
    detail: 'Nothing has been read yet, so no work is shown as done or missing.',
    retry: 'Try again',
  },
  classroom: {
    loading: 'Refreshing assignments…',
    title: 'Assignments could not load',
    detail: 'Nothing has been read yet. Do not treat missing records as completed.',
    retry: 'Retry sync',
  },
  planner: {
    loading: 'Loading study blocks…',
    title: 'Planner could not load',
    detail: 'Your schedule is unavailable. No free time is suggested until it can be checked.',
    retry: 'Retry loading',
  },
  intelligence: {
    loading: 'Checking assignments and study blocks…',
    title: 'Study plan unavailable',
    detail: 'The assignments or schedule could not be read. Saved blocks are kept.',
    retry: 'Try again',
  },
};

/** Shows the loading or error state for an area in place of its content. */
export function DataGate({ area, children }: { area: Area; children: ReactNode }) {
  const { status, mode, refresh } = useStore();
  const colors = useColors();
  if (status === 'ready') return children;
  const copy = COPY[area];
  return (
    <Screen>
      {status === 'loading' ? (
        <Card>
          <Text variant="item" accessibilityLiveRegion="polite">
            {copy.loading}
          </Text>
          {[0, 1, 2].map((row) => (
            <View key={row} style={styles.row}>
              <View style={[styles.bar, styles.long, { backgroundColor: colors.divider }]} />
              <View style={[styles.bar, styles.short, { backgroundColor: colors.divider }]} />
            </View>
          ))}
        </Card>
      ) : (
        <Card>
          <Text variant="heading" color="error" accessibilityRole="header">
            {copy.title}
          </Text>
          <Text color="textMuted">
            {copy.detail}
            {mode === 'live' ? ' Check the adapter connection and credentials.' : ''}
          </Text>
          <Button label={copy.retry} outline onPress={refresh} />
        </Card>
      )}
      <Button label="Connected sources" outline onPress={() => router.navigate('/settings')} />
    </Screen>
  );
}

export function syncLabel(time: string | undefined) {
  if (!time) return 'never';
  return new Date(time).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Warns when a source's records are older than they look. */
export function StaleNotice() {
  const { sources, refresh, refreshError } = useStore();
  const stale = staleSources(sources);
  if (!stale.length) return null;
  return (
    <Card>
      <Text variant="heading" color="error" accessibilityRole="header">
        Assignments may be out of date
      </Text>
      {stale.map((s) => (
        <Text key={s.id} color="textMuted">
          {s.name}{' '}
          {s.reason === 'permission' ? 'needs permission' : 'could not refresh'}. Last successful
          sync: {syncLabel(s.syncedAt)}.
        </Text>
      ))}
      {refreshError ? <Text color="textMuted">{refreshError}</Text> : null}
      <Text color="textMuted">Do not treat missing records as completed.</Text>
      <Button label="Retry sync" outline onPress={refresh} />
    </Card>
  );
}

export function EmptyState({
  title,
  detail,
  action,
  onPress,
}: {
  title: string;
  detail: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      <Text color="textMuted">{detail}</Text>
      <Button label={action} outline onPress={onPress} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  bar: { height: 8, borderRadius: 4 },
  long: { flex: 2 },
  short: { flex: 1 },
});
