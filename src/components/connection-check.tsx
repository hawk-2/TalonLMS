import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { runConnectionCheck, verdict, type Probe } from '@/data/connection-check';
import { GATEWAY } from '@/data/store';

const host = GATEWAY.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** Tries the Talon service, Expo and the internet from the app itself, and says which one fails. */
export function ConnectionCheck() {
  const [probes, setProbes] = useState<Probe[] | null>(null);
  const [running, setRunning] = useState(false);
  // A browser blocks these cross-site requests, so the result there would mean nothing.
  if (Platform.OS === 'web') return null;

  const run = async () => {
    setRunning(true);
    setProbes(null);
    try {
      setProbes(await runConnectionCheck(fetch, GATEWAY));
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card title="Connection check">
      <Text variant="meta" color="textMuted">
        Talon talks to {host}. This tries it, Expo and the internet from the app itself.
      </Text>
      {probes ? (
        <View accessibilityRole="alert">
          {probes.map((p) => (
            <Text key={p.id} color={p.ok ? 'text' : 'error'}>
              {p.label}: {p.ok ? 'reachable' : 'not reachable'} ({p.detail}, {p.ms} ms)
            </Text>
          ))}
          <Text variant="label">{verdict(probes)}</Text>
        </View>
      ) : null}
      <Button label={running ? 'Checking' : 'Check connection'} outline onPress={run} disabled={running} />
    </Card>
  );
}
