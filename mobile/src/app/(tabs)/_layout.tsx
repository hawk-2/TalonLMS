import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { Header, TabBar } from '@/components/chrome';
import { useStore } from '@/data/store';

export default function TabsLayout() {
  const { onboarded } = useStore();
  if (!onboarded) return <Redirect href="/connect" />;

  return (
    <>
      <Header />
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="classroom" />
        <Tabs.Screen name="planner" />
        <Tabs.Screen name="chat" />
        <Tabs.Screen name="leaderboard" />
        <Tabs.Screen name="settings" />
      </Tabs>
    </>
  );
}
