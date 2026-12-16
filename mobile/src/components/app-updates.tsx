import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useState } from 'react';

import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';

/** Lets a tester pull the latest changes without a cable. Hidden where updates don't run. */
export function AppUpdates() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!Updates.isEnabled) return null;

  const check = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        setMessage('Talon is up to date.');
        return;
      }
      setMessage('Downloading the update. Talon will restart.');
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch (error) {
      // The code says whether the phone was offline or the update service refused it.
      const code = error instanceof Error && 'code' in error ? String(error.code) : 'unknown';
      setMessage(`Couldn't check for updates (${code}). Try again with a good connection.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="App updates">
      <Text>Talon {releaseLabel(Constants.expoConfig?.version)}</Text>
      <Text variant="meta" color="textMuted">
        {Updates.updateId ? `Update ${Updates.updateId.slice(0, 8)}` : 'No update installed yet'}, runtime{' '}
        {Updates.runtimeVersion ?? 'unknown'}.
      </Text>
      {message ? <Text accessibilityRole="alert">{message}</Text> : null}
      <Button label={busy ? 'Checking' : 'Check for updates'} outline onPress={check} disabled={busy} />
    </Card>
  );
}

/** The release this update came from, as tagged in the repository. */
const releaseLabel = (version?: string) => (version ? `v${version}` : 'version unknown');
