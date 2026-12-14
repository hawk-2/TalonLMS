import { Tabs } from 'expo-router/js-tabs';

import { Header, TabBar } from '@/components/chrome';

export default function TabsLayout() {
  return (
    <>
      <Header />
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="classroom" />
        <Tabs.Screen name="planner" />
        <Tabs.Screen name="intelligence" />
        <Tabs.Screen name="settings" />
      </Tabs>
    </>
  );
}
