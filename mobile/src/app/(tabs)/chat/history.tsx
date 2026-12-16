import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Card, Chip, Screen, TextLink } from '@/components/ui';
import { chatTitle, type Conversation } from '@/data/chat-history';
import { useChatHistory } from '@/data/use-chat-history';
import { space } from '@/theme/tokens';

const when = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const count = (chat: Conversation) =>
  `${chat.turns.length} ${chat.turns.length === 1 ? 'question' : 'questions'}`;

export default function ChatHistoryScreen() {
  const { chats, openId, waiting, open, remove } = useChatHistory();

  const choose = (chat: Conversation) => {
    open(chat);
    router.navigate('/chat');
  };

  const confirmDelete = (chat: Conversation) =>
    Alert.alert('Delete this chat?', `"${chatTitle(chat)}" will be removed from this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          remove(chat.id).catch(() =>
            Alert.alert('Could not delete this chat', 'Talon could not change the saved chats. Try again.'),
          ),
      },
    ]);

  return (
    <Screen>
      <TextLink label="Back to the chat" onPress={() => router.navigate('/chat')} />
      <Text variant="title" accessibilityRole="header">
        Past chats
      </Text>
      {waiting ? (
        <Text color="textMuted" accessibilityRole="status">
          Wait for the reply to finish before opening another chat.
        </Text>
      ) : null}
      {chats.length === 0 ? (
        <Card>
          <Text color="textMuted">No saved chats yet. Chats you finish are kept on this phone.</Text>
        </Card>
      ) : (
        chats.map((chat) => (
          <Card key={chat.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open chat: ${chatTitle(chat)}`}
              accessibilityState={{ disabled: waiting }}
              disabled={waiting}
              onPress={() => choose(chat)}
              style={styles.open}>
              <Text variant="item" numberOfLines={2}>
                {chatTitle(chat)}
              </Text>
              <Text variant="meta" color="textMuted">
                {when(chat.updatedAt)} • {count(chat)}
              </Text>
            </Pressable>
            <View style={styles.row}>
              <View style={styles.flex}>{chat.id === openId ? <Chip label="Open now" /> : null}</View>
              <TextLink label="Delete" onPress={() => confirmDelete(chat)} />
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  open: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
});
