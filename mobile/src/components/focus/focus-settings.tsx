import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Card, Divider } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { space } from '@/theme/tokens';

// Read as a literal so the build can inline it.
const FEEDBACK_URL = process.env.EXPO_PUBLIC_FEEDBACK_URL;

/** Display name, the install ID the browser extension pairs with, group and feedback. */
export function FocusSettings() {
  const { displayName, installId, group, setDisplayName } = useFocus();
  const typed = useRef(displayName);
  const [note, setNote] = useState<{ text: string; failed: boolean } | null>(null);

  const saveName = () => {
    if (!typed.current.trim()) {
      setNote({ text: 'Enter a name first.', failed: true });
      return;
    }
    setDisplayName(typed.current);
    setNote({ text: 'Name saved.', failed: false });
  };

  const copyId = async () => {
    try {
      await Clipboard.setStringAsync(installId);
      setNote({ text: 'Copied the install ID.', failed: false });
    } catch {
      setNote({ text: "Couldn't copy it. Press and hold the ID to select it.", failed: true });
    }
  };

  const sendFeedback = async () => {
    try {
      await WebBrowser.openBrowserAsync(FEEDBACK_URL!);
    } catch {
      setNote({ text: "Couldn't open the feedback form.", failed: true });
    }
  };

  return (
    <Card title="Focus and leaderboard">
      <TextField
        label="Display name"
        hint="Shown to your group on the leaderboard."
        defaultValue={displayName}
        onChange={(text) => {
          typed.current = text;
        }}
      />
      <Button label="Save name" outline onPress={saveName} />
      <Divider />
      <View style={styles.block}>
        <Text variant="item">Install ID</Text>
        <Text variant="meta" color="textMuted">
          The browser extension pairs with this ID.
        </Text>
        <Text selectable variant="label">
          {installId}
        </Text>
        <Button label="Copy ID" outline onPress={copyId} />
      </View>
      <Divider />
      <View style={styles.block}>
        <Text variant="item">Group</Text>
        <Text variant="label">{group}</Text>
        <Text variant="meta" color="textMuted">
          Groups hold up to 30 students and the board resets at midnight.
        </Text>
      </View>
      <Divider />
      <View style={styles.block}>
        <Text variant="item">Mock competition survey</Text>
        <Text variant="meta" color="textMuted">
          Tell us how the last round went. You can take it any time.
        </Text>
        <Button label="Take the survey" outline onPress={() => router.push('/survey')} />
      </View>
      {FEEDBACK_URL ? (
        <>
          <Divider />
          <Button label="Send feedback" outline onPress={sendFeedback} />
        </>
      ) : null}
      {note ? (
        <Text variant="meta" color={note.failed ? 'error' : 'textMuted'} accessibilityRole="alert">
          {note.text}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.xs },
});
