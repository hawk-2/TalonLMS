import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { View } from 'react-native';
import { space } from '@/theme/tokens';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';

/** Lets a tester pull the latest changes without a cable. Hidden where updates don't run. */
export function AppUpdates() {
  const { isUpdatePending } = Updates.useUpdates();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);


  const check = async () => {
    if (isUpdatePending) { setMessage('Update ready. It opens next time you start Talon.'); return; }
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
    <View style={{ gap: space.sm }}><Text variant="heading" accessibilityRole="header">About</Text>
      <Text>Talon {releaseLabel(Constants.expoConfig?.version)}</Text>
      {Updates.updateId ? (
        <Text variant="meta" color="textMuted">
          Update {Updates.updateId.slice(0, 8)}, runtime {Updates.runtimeVersion ?? 'unknown'}
        </Text>
      ) : null}
      {isUpdatePending ? <Text>Update ready. It opens next time you start Talon.</Text> : message ? <Text accessibilityRole="alert">{message}</Text> : null}
      {Updates.isEnabled ? <Button label={busy ? 'Checking' : 'Check for updates'} outline onPress={check} disabled={busy} /> : null}
    </View>
  );
}

/** The release this update came from, as tagged in the repository. */
const releaseLabel = (version?: string) => (version ? `v${version}` : 'version unknown');
