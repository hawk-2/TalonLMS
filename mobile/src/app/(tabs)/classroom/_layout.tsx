import { Stack } from 'expo-router';

/** An assignment opened from another tab gets the class list underneath, so going back lands there. */
export const unstable_settings = { anchor: 'index' };

export default function ClassroomLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}
