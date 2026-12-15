import { useLocalSearchParams } from 'expo-router';

import { ChatThread } from '@/components/chat-thread';

export default function ClassChatScreen() {
  const { course } = useLocalSearchParams<{ course: string }>();
  // A new class gets its own thread and draft.
  return <ChatThread key={course} course={course} />;
}
