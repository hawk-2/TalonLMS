import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { oldRecordsSince } from '@/data/refresh';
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
    detail: 'Nothing has been read yet, so no work is shown as done or missing. Talon keeps trying.',
    retry: 'Try again',
  },
  classroom: {
    loading: 'Refreshing assignments…',
    title: 'Assignments could not load',
    detail: 'Nothing has been read yet. Do not treat missing records as completed. Talon keeps trying.',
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
  const { status, refresh, signInNeeded } = useStore();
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
            {signInNeeded
              ? 'Your Blackbaud sign-in ran out. Sign in again from Settings to load your classes.'
              : copy.detail}
          </Text>
          {signInNeeded ? null : <Button label={copy.retry} outline onPress={refresh} />}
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

const currentTime = () => Date.now();

/**
 * One muted line for records that are genuinely old (six hours or more since a source last
 * read). A refresh that just hasn't landed yet says nothing: Talon retries quietly and the
 * saved records stay up.
 */
export function StaleNotice() {
  const { sources, signInNeeded } = useStore();
  const since = oldRecordsSince(sources, currentTime());
  if (!since) return null;
  return (
    <Text variant="meta" color="textMuted">
      Last updated {syncLabel(since)}.{' '}
      {signInNeeded ? 'Sign in again in Settings to refresh.' : 'Talon keeps trying.'}
    </Text>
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
