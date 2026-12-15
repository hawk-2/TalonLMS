import { router } from 'expo-router';
import { Fragment, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { Button, Card, Chip, Screen, TextLink } from '@/components/ui';
import { OTHER_CONVERSATIONS, REPLIES, SAMPLE_QUESTIONS, type Message } from '@/data/chat';
import { replyFor } from '@/data/intelligence';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

type Panel = 'thread' | 'sources' | 'history';

// The header sits outside this view's layout, so the keyboard offset has to add it.
const HEADER_HEIGHT = 57;

export function Chat({
  messages,
  setMessages,
}: {
  messages: Message[];
  setMessages: (messages: Message[]) => void;
}) {
  const [panel, setPanel] = useState<Panel>('thread');
  const back = () => setPanel('thread');

  if (panel === 'sources') return <Sources onBack={back} />;
  if (panel === 'history') {
    return (
      <History
        onBack={back}
        onNew={() => {
          setMessages([]);
          back();
        }}
      />
    );
  }
  return <Thread messages={messages} setMessages={setMessages} onPanel={setPanel} />;
}

function Thread({
  messages,
  setMessages,
  onPanel,
}: {
  messages: Message[];
  setMessages: (messages: Message[]) => void;
  onPanel: (panel: Panel) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const asked = useRef(false);
  // The field owns its text. Writing state back into it can drop keystrokes on a busy device.
  const input = useRef<TextInputInstance>(null);

  const send = (text: string) => {
    const question = text.trim();
    if (!question) return;
    asked.current = true;
    setMessages([...messages, { id: (messages.at(-1)?.id ?? 0) + 1, question, reply: replyFor(question) }]);
    setDraft('');
    input.current?.clear();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.fill, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={insets.top + HEADER_HEIGHT}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.thread}
        keyboardShouldPersistTaps="handled"
        // Follow new replies, but open the sample conversation at its start.
        onContentSizeChange={() => {
          if (asked.current) scroll.current?.scrollToEnd({ animated: true });
        }}>
        <View style={styles.titleRow}>
          <Text variant="title" accessibilityRole="header" style={styles.flex}>
            Smart Chat
          </Text>
          <Button label="Chats" outline onPress={() => onPanel('history')} />
        </View>
        <Text variant="subtitle" color="textMuted">
          Physics / Energy transfer lab
        </Text>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <Chip label="Read-only" />
          </View>
          <Button label="Sources (1)" outline onPress={() => onPanel('sources')} />
        </View>

        {messages.map((m) => (
          <Fragment key={m.id}>
            <Text variant="meta" style={styles.speaker}>
              You
            </Text>
            <View style={[styles.question, { backgroundColor: colors.selected }]}>
              <Text color="onSelected">{m.question}</Text>
            </View>
            <Text variant="meta" style={styles.speaker}>
              Smart Chat
            </Text>
            {REPLIES[m.reply].map((block) => (
              <Text key={block.text} style={block.strong ? styles.speaker : undefined}>
                {block.text}
              </Text>
            ))}
            {m.reply === 'study' || m.reply === 'unavailable' ? (
              <TextLink label="View sources" onPress={() => onPanel('sources')} />
            ) : null}
          </Fragment>
        ))}

        <Text variant="meta" color="textMuted" style={styles.speaker}>
          Sample questions
        </Text>
        {SAMPLE_QUESTIONS.map((q) => (
          <TextLink key={q} label={q} onPress={() => send(q)} />
        ))}
      </ScrollView>

      <View style={[styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.divider }]}>
        <View style={styles.titleRow}>
          <TextInput
            accessibilityLabel="Study question"
            placeholder="Ask a study question…"
            placeholderTextColor={colors.textMuted}
            ref={input}
            onChangeText={setDraft}
            onSubmitEditing={(e) => send(e.nativeEvent.text)}
            returnKeyType="send"
            maxLength={500}
            style={[styles.input, { borderColor: colors.divider, color: colors.text }]}
          />
          <Button label="Send" onPress={() => send(draft)} disabled={!draft.trim()} />
        </View>
        <Text variant="meta" color="textMuted">
          Sample replies. No AI is connected.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

function Sources({ onBack }: { onBack: () => void }) {
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Course context
      </Text>
      <Button label="Back" outline onPress={onBack} />
      <Text variant="subtitle" color="textMuted">
        Physics / Energy transfer lab
      </Text>
      <Card title="Physics">
        <Text color="textMuted">Only your authorized course materials are included.</Text>
      </Card>
      <Card>
        <Text variant="item">[1] Lab report: energy transfer</Text>
        <Text variant="meta" color="textMuted">
          Assignment instructions • Talon native LMS
        </Text>
        <TextLink
          label="View assignment"
          onPress={() =>
            router.navigate({ pathname: '/classroom/[id]', params: { id: 'lab-report' } })
          }
        />
      </Card>
      <Card title="Rubric unavailable">
        <Text color="textMuted">Check grading requirements in the original LMS.</Text>
      </Card>
      <Text variant="meta" color="textMuted">
        No submissions, grade changes or access to other students’ records.
      </Text>
    </Screen>
  );
}

function History({ onBack, onNew }: { onBack: () => void; onNew: () => void }) {
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Conversations
      </Text>
      <Button label="Back" outline onPress={onBack} />
      <Text variant="subtitle" color="textMuted">
        Your study conversations
      </Text>
      <Button label="New chat" onPress={onNew} />
      <Card>
        <TextLink label="Energy transfer lab" onPress={onBack} />
        <Text variant="meta" color="textMuted">
          Physics • Current chat
        </Text>
      </Card>
      {OTHER_CONVERSATIONS.map((c) => (
        <Card key={c.title}>
          <Text variant="item">{c.title}</Text>
          <Text variant="meta" color="textMuted">
            {c.course} • Not in this demo
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  thread: { padding: space.lg, gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  speaker: { fontFamily: fonts.bold },
  question: { borderRadius: radius.card, padding: space.md },
  composer: { borderTopWidth: 1, padding: space.md, gap: space.sm },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: space.md,
    fontFamily: fonts.body,
    fontSize: 14,
  },
});
