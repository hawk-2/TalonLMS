import { router } from 'expo-router';
import { useColorScheme } from 'react-native';

import { Text } from '@/components/text';
import { Button, Card, Divider, Screen } from '@/components/ui';

export default function SettingsScreen() {
  const scheme = useColorScheme();
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Settings
      </Text>
      <Text variant="subtitle" color="textMuted">
        Manage your connected sources.
      </Text>
      <Card>
        <Text variant="item">Google Classroom</Text>
        <Text variant="meta" color="textMuted">
          Merlin. Demo data, not connected.
        </Text>
        <Divider />
        <Text variant="item">Blackbaud</Text>
        <Text variant="meta" color="textMuted">
          Corvus. Demo data, not connected.
        </Text>
      </Card>
      <Card title="Appearance">
        <Text color="textMuted">
          Follows your device: {scheme === 'dark' ? 'dark' : 'light'} theme.
        </Text>
      </Card>
      <Button label="Back to overview" outline onPress={() => router.navigate('/')} />
    </Screen>
  );
}
