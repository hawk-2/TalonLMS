import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import Calendar from 'lucide-react-native/icons/calendar';
import FileText from 'lucide-react-native/icons/file-text';
import House from 'lucide-react-native/icons/house';
import MessageSquare from 'lucide-react-native/icons/message-square';
import Settings from 'lucide-react-native/icons/settings';
import Trophy from 'lucide-react-native/icons/trophy';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';


import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from './text';

export function Header() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: insets.top + space.sm,
          backgroundColor: colors.surface,
          borderBottomColor: colors.divider,
        },
      ]}>
      <Text color="primary" style={styles.wordmark}>
        talon.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Settings"
        onPress={() => router.navigate('/settings')}
        style={styles.settings}>
        <Settings size={24} color={colors.text} />
        <Text variant="meta" color="textMuted">
          Sources
        </Text>
      </Pressable>
    </View>
  );
}

const TABS: { name: string; label: string; Icon: typeof House; description?: string }[] = [
  { name: 'index', label: 'Home', Icon: House },
  { name: 'classroom', label: 'Classroom', Icon: FileText },
  { name: 'planner', label: 'Plan', Icon: Calendar },
  { name: 'chat', label: 'Chat', Icon: MessageSquare },
  { name: 'leaderboard', label: 'Board', Icon: Trophy, description: 'Leaderboard' },
];

export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index].name;
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabBar,
        { backgroundColor: colors.surface, paddingBottom: insets.bottom + space.sm },
      ]}>
      {TABS.map(({ name, label, Icon, description }) => {
        const selected = current === name;
        const color = selected ? 'onSelected' : 'text';
        const route = state.routes.find((r) => r.name === name);
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={description ?? label}
            accessibilityState={{ selected }}
            onPress={() => route && navigateToTab(route.key)}
            style={[styles.tab, selected && { backgroundColor: colors.selected }]}>
            <Icon size={24} color={colors[color]} />
            <Text
              color={color}
              style={styles.tabLabel}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    borderBottomWidth: 1,
  },
  wordmark: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32 },
  settings: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  tabBar: { flexDirection: 'row', gap: space.xs, paddingHorizontal: space.sm, paddingTop: space.sm },
  tab: {
    flex: 1,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.control,
  },
  tabLabel: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 17 },
});
