import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/text';
import { Card, Screen } from '@/components/ui';
import { CONVERSATION_TITLES } from '@/data/chat';
import { courses } from '@/data/logic';
import { useStore } from '@/data/store';
import { space } from '@/theme/tokens';

export default function ChatsScreen() {
  const { assignments, chats, mode } = useStore();
  const classes = courses(assignments);

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Chat
      </Text>
      <Text variant="subtitle" color="textMuted">
        {mode === 'demo' ? 'One conversation per class.' : 'No AI is connected to Talon yet.'}
      </Text>
      {classes.length ? null : <Text color="textMuted">No classes to chat about yet.</Text>}
      {classes.map((c) => {
        const last = chats[c.name]?.at(-1);
        return (
          <Card key={c.name}>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/chat/[course]', params: { course: c.name } })}
              style={styles.row}>
              <Text variant="heading">{c.name}</Text>
              <Text variant="label" color="primary">
                {(mode === 'demo' && CONVERSATION_TITLES[c.name]) || 'New conversation'}
              </Text>
              <Text variant="meta" color="textMuted" numberOfLines={1}>
                {last ? last.question : 'No messages yet'}
              </Text>
            </Pressable>
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.xs, minHeight: 44 },
});
