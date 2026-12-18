import { Stack } from 'expo-router';

import { palette } from '@/theme/tokens';

export default function PlannerLayout() {
  return (
    <Stack screenOptions={{
      headerShown: false,
      animation: 'none',
      contentStyle: { backgroundColor: 'transparent' },
    }}>
      <Stack.Screen name="new" options={{ contentStyle: { backgroundColor: palette.dark.background } }} />
    </Stack>
  );
}
