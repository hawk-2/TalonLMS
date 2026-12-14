import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Analysis } from '@/components/intelligence/analysis';
import { Chat } from '@/components/intelligence/chat';
import { IntelligenceNav, type IntelligenceView } from '@/components/intelligence/nav';
import { Plan } from '@/components/intelligence/plan';
import { openingMessages } from '@/data/chat';

export default function IntelligenceScreen() {
  const { view = 'analysis' } = useLocalSearchParams<{ view?: IntelligenceView }>();
  // Held here so the conversation survives switching to Analysis or Plan.
  const [messages, setMessages] = useState(openingMessages);

  return (
    <>
      <IntelligenceNav view={view} />
      {view === 'plan' ? (
        <Plan />
      ) : view === 'chat' ? (
        <Chat messages={messages} setMessages={setMessages} />
      ) : (
        <Analysis />
      )}
    </>
  );
}
