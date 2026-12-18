import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { oldRecordsSince } from '@/data/refresh';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';

import { SoaringHawk } from './scene/hawk';
import { Text } from './text';
import { Button, Screen } from './ui';

type Area = 'home' | 'classroom';

const HEADING: Record<Area, string> = { home: 'Tonight', classroom: 'Classes' };

/** Shows the loading or error state for an area in place of its content. */
export function DataGate({ area, children }: { area: Area; children: ReactNode }) {
  const { status, refresh, signInNeeded } = useStore();
  const { width, height } = useWindowDimensions();
  if (status === 'ready') return children;
  const sceneHeight = Math.round(height * 0.36);
  return (
    <Screen>
      <View style={[styles.scene, { height: sceneHeight }]}>
        <SoaringHawk size={Math.min(width * 0.56, sceneHeight * 0.74)} />
      </View>
      {status === 'loading' ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading your classes" style={styles.state}>
          <Text variant="hero">{HEADING[area]}</Text>
          <Text>Loading your classes…</Text>
        </View>
      ) : signInNeeded ? (
        <View style={styles.state}>
          <Text variant="hero" accessibilityRole="header">Sign in again</Text>
          <Text>Your Blackbaud sign-in ran out, so Talon can’t load your classes.</Text>
          <Button label="Go to Settings" full onPress={() => router.navigate('/settings')} />
        </View>
      ) : (
        <View style={styles.state}>
          <Text variant="hero" accessibilityRole="header">Can’t load your classes</Text>
          <Text>Talon hasn’t seen your assignments yet, so check Blackbaud for anything due. It keeps trying on its own.</Text>
          <Button label="Try again" full onPress={refresh} />
        </View>
      )}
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
  }).replace(/[AP]M/, (period) => period.toLowerCase());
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
    <Text variant="meta">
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
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={styles.state}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      <Text>{detail}</Text>
      {action && onPress ? <Button label={action} outline onPress={onPress} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { gap: space.md },
  scene: { justifyContent: 'center', alignItems: 'center' },
});
