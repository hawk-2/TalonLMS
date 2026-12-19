import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { verdict } from '@/data/connection-check';
import { useConnectionStatus } from '@/data/connection-status';
import { space } from '@/theme/tokens';
import { GATEWAY } from '@/data/store';

const host = GATEWAY.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/**
 * Says what the background connection check found, but only when it found a problem. A screen
 * that just saw a request fail passes `attempted` to show it anyway and run a fresh check.
 */
export function ConnectionCheck({ attempted = false }: { attempted?: boolean }) {
  const { probes, running, failed, recheck } = useConnectionStatus();
  const asked = useRef(false);

  useEffect(() => {
    if (!attempted) {
      asked.current = false;
      return;
    }
    if (asked.current || Platform.OS === 'web') return;
    asked.current = true;
    void recheck();
    // recheck is stable for the life of the app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempted]);

  // A browser blocks these cross-site requests, so the result there would mean nothing.
  if (Platform.OS === 'web') return null;
  if (!failed && !attempted) return null;

  return (
    <View style={{ gap: space.sm }}><Text variant="heading" accessibilityRole="header">Connection check</Text>
      <Text variant="meta" color="textMuted">
        Talon talks to {host}. This tried it, Expo and the internet from the app itself.
      </Text>
      {probes && !(attempted && running) ? (
        <View accessibilityRole="alert">
          {probes.map((p) => (
            <Text key={p.id} color={p.ok ? 'text' : 'error'}>
              {p.label}: {p.ok ? 'reachable' : 'not reachable'} ({p.detail}, {p.ms} ms)
            </Text>
          ))}
          <Text variant="label">{verdict(probes)}</Text>
        </View>
      ) : null}
      <Button label={running ? 'Checking' : 'Check again'} outline onPress={() => void recheck()} disabled={running} />
    </View>
  );
}
