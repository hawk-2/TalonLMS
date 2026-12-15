import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { DataGate } from '@/components/data-states';
import { Analysis } from '@/components/intelligence/analysis';
import { Chat } from '@/components/intelligence/chat';
import { IntelligenceNav, type IntelligenceView } from '@/components/intelligence/nav';
import { Plan } from '@/components/intelligence/plan';
import { Button } from '@/components/ui';
import { Assistant } from '@/components/intelligence/assistant';
import { openingMessages } from '@/data/chat';
import { useStore } from '@/data/store';

export default function IntelligenceScreen() {
  const { view = 'analysis' } = useLocalSearchParams<{ view?: IntelligenceView }>();
  // Held here so the conversation survives switching to Analysis or Plan.
  const [messages, setMessages] = useState(openingMessages);
  const [server, setServer] = useState(false);
  const { mode } = useStore();

  return (
    <>
      <IntelligenceNav view={view} />
      {view === 'chat' && mode === 'demo' && (
        <Button
          outline
          label={server ? 'Show sample conversation' : 'Use Talon server'}
          onPress={() => setServer(!server)}
        />
      )}
      {view === 'chat' ? (
        // The sample chat is about the demo lab, so it isn't offered for real classes.
        mode === 'demo' && !server ? (
          <Chat messages={messages} setMessages={setMessages} />
        ) : (
          <Assistant key={mode} />
        )
      ) : (
        <DataGate area="intelligence">{view === 'plan' ? <Plan /> : <Analysis />}</DataGate>
      )}
    </>
  );
}
