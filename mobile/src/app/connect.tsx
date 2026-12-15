import { router } from 'expo-router';
import { useState } from 'react';
import { available, saveTokens } from '@/data/transport';
import { Platform, TextInput, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Button, Card, Divider, Screen } from '@/components/ui';
import { useStore } from '@/data/store';
import { fonts, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const PLATFORMS = [
  { name: 'Google Classroom', detail: 'Through Merlin: classes, assignments, announcements.' },
  { name: 'Blackbaud', detail: 'Through Corvus: classes and schoolwork.' },
];

export default function ConnectScreen() {
  const { connect, useDemo: startDemo } = useStore();
  const [tokens, setTokens] = useState(['', '']);
  const [error, setError] = useState(false);
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const enter = (start: () => void) => {
    start();
    router.replace('/');
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <Screen>
        <Text color="primary" style={styles.wordmark}>
          talon.
        </Text>
        <Text variant="title" accessibilityRole="header">
          Connect your classes
        </Text>
        <Text color="textMuted">
          {Platform.OS === 'web'
            ? available
              ? 'Connect directly using gRPC-Web. Tokens last for this browser session.'
              : 'No browser-compatible adapters configured. Use demo data or the native app.'
            : 'Connect directly to Merlin and Corvus via gRPC. Leave tokens blank for fixture servers.'}
        </Text>
        <Card>
          {PLATFORMS.map((p, index) => (
            <View key={p.name} style={styles.platform}>
              {index > 0 ? <Divider /> : null}
              <Text variant="item">{p.name}</Text>
              <Text variant="meta" color="textMuted">
                {p.detail}
              </Text>
              {available && (
                <TextInput
                  accessibilityLabel={p.name + ' adapter token'}
                  placeholder={index === 0 ? 'Google access token' : 'Blackbaud session'}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{ color: colors.text, padding: 12 }}
                  value={tokens[index]}
                  onChangeText={(value) =>
                    setTokens((old) => old.map((t, i) => (i === index ? value : t)))
                  }
                />
              )}
            </View>
          ))}
          {error && <Text>Could not save credentials securely.</Text>}
          {available && (
            <Button
              label="Connect"
              outline
              onPress={async () => {
                try {
                  await saveTokens(tokens);
                  enter(connect);
                } catch {
                  setError(true);
                }
              }}
            />
          )}
        </Card>
        <Text variant="subtitle" color="textMuted">
          Talon does not submit assignments to these platforms or change grades.
        </Text>
        <Button label="Use demo data" onPress={() => enter(startDemo)} />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  wordmark: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32 },
  platform: { gap: space.xs },
});
