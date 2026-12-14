import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { DataGate } from '@/components/data-states';
import { Analysis } from '@/components/intelligence/analysis';
import { Chat } from '@/components/intelligence/chat';
import { IntelligenceNav, type IntelligenceView } from '@/components/intelligence/nav';
import { Plan } from '@/components/intelligence/plan';
import { Text } from '@/components/text';
import { Card, Screen } from '@/components/ui';
import { openingMessages } from '@/data/chat';
import { useStore } from '@/data/store';

export default function IntelligenceScreen() {
  const { view = 'analysis' } = useLocalSearchParams<{ view?: IntelligenceView }>();
  // Held here so the conversation survives switching to Analysis or Plan.
  const [messages, setMessages] = useState(openingMessages);
  const { mode } = useStore();

  return (
    <>
      <IntelligenceNav view={view} />
      {view === 'chat' ? (
        // The sample chat is about the demo lab, so it isn't offered for real classes.
        mode === 'demo' ? (
          <Chat messages={messages} setMessages={setMessages} />
        ) : (
          <Screen>
            <Text variant="title" accessibilityRole="header">
              Smart Chat
            </Text>
            <Card title="Not available for your classes">
              <Text color="textMuted">No AI is connected to Talon yet.</Text>
            </Card>
          </Screen>
        )
      ) : (
        <DataGate area="intelligence">{view === 'plan' ? <Plan /> : <Analysis />}</DataGate>
      )}
    </>
  );
}
