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
import { CONVERSATION_TITLES, REPLIES, SAMPLE_QUESTIONS } from '@/data/chat';
import { replyFor } from '@/data/intelligence';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

// The header sits outside this view's layout, so the keyboard offset has to add it.
const HEADER_HEIGHT = 57;
/** The only class the design's sample replies are about. */
const SAMPLE_COURSE = 'Physics';

const back = () => router.dismissTo('/chat');

export function ChatThread({ course }: { course: string }) {
  const { mode, chats, setChat } = useStore();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [showSources, setShowSources] = useState(false);
  const [typed, setTyped] = useState(false);
  // The field owns its text. Writing state back into it can drop keystrokes on a busy device.
  const draft = useRef('');
  const input = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const asked = useRef(false);
  const messages = chats[course] ?? [];
  const sample = course === SAMPLE_COURSE;

  if (mode !== 'demo') {
    return (
      <Screen>
        <TextLink label="All classes" onPress={back} />
        <Text variant="title" accessibilityRole="header">
          {course}
        </Text>
        <Card title="Not available for your classes">
          <Text color="textMuted">No AI is connected to Talon yet.</Text>
        </Card>
      </Screen>
    );
  }

  if (showSources) return <Sources onBack={() => setShowSources(false)} />;

  const send = (text: string) => {
    const question = text.trim();
    if (!question) return;
    asked.current = true;
    setChat(course, [
      ...messages,
      { id: (messages.at(-1)?.id ?? 0) + 1, question, reply: replyFor(question) },
    ]);
    draft.current = '';
    setTyped(false);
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
        // Follow new replies, but open a saved conversation at its start.
        onContentSizeChange={() => {
          if (asked.current) scroll.current?.scrollToEnd({ animated: true });
        }}>
        <TextLink label="All classes" onPress={back} />
        <Text variant="title" accessibilityRole="header">
          {course}
        </Text>
        <Text variant="subtitle" color="textMuted">
          {CONVERSATION_TITLES[course] ?? 'New conversation'}
        </Text>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Chip label="Read-only" />
          </View>
          {sample ? (
            <Button label="Sources (1)" outline onPress={() => setShowSources(true)} />
          ) : null}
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
            {(sample ? REPLIES[m.reply] : REPLIES.unknown).map((block) => (
              <Text key={block.text} style={block.strong ? styles.speaker : undefined}>
                {block.text}
              </Text>
            ))}
          </Fragment>
        ))}

        {sample ? (
          <>
            <Text variant="meta" color="textMuted" style={styles.speaker}>
              Sample questions
            </Text>
            {SAMPLE_QUESTIONS.map((q) => (
              <TextLink key={q} label={q} onPress={() => send(q)} />
            ))}
          </>
        ) : (
          <Text color="textMuted">The demo only has sample replies for Physics.</Text>
        )}
      </ScrollView>

      <View
        style={[styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.divider }]}>
        <View style={styles.row}>
          <TextInput
            accessibilityLabel={`Question about ${course}`}
            placeholder="Ask a study question…"
            placeholderTextColor={colors.textMuted}
            ref={input}
            onChangeText={(text) => {
              draft.current = text;
              setTyped(!!text.trim());
            }}
            onSubmitEditing={(e) => send(e.nativeEvent.text)}
            returnKeyType="send"
            maxLength={500}
            style={[styles.input, { borderColor: colors.divider, color: colors.text }]}
          />
          <Button label="Send" onPress={() => send(draft.current)} disabled={!typed} />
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
      <TextLink label="Back to the chat" onPress={onBack} />
      <Text variant="title" accessibilityRole="header">
        Course context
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

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  thread: { padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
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
