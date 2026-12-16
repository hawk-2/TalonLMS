import { router } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatBlocks } from '@/components/chat-blocks';
import { ChatComposer } from '@/components/chat-composer';
import { Text } from '@/components/text';
import { Button, Card, Chip, Screen, TextLink } from '@/components/ui';
import { AccountError, askChat, updateAssignmentProgress, type Progress } from '@/data/account';
import { readBlocks, type Block } from '@/data/blocks';
import { CONVERSATION_TITLES, REPLIES, SAMPLE_QUESTIONS } from '@/data/chat';
import { selectedCourses } from '@/data/chat-context';
import { toRequestMessages, type LiveMessage } from '@/data/chat-live';
import { chatFocus, citedFrom, workspaceFor } from '@/data/chat-workspace';
import { replyFor } from '@/data/intelligence';
import { courses } from '@/data/logic';
import { getDeviceId } from '@/data/secure';
import { GATEWAY, useStore } from '@/data/store';
import { LIVE_THREAD, useChatHistory } from '@/data/use-chat-history';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

// The header sits outside this view's layout, so the keyboard offset has to add it.
const HEADER_HEIGHT = 57;
/** The demo's sample replies are about this one class. */
const DEMO_THREAD = 'Physics';
const progressLabels: Record<Progress, string> = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  completed: 'Completed',
};
type Proposal = { id: string; title: string; course: string; next: Progress };

/** One conversation for everything. Which classes it reads is chosen under the message box. */
export function ChatThread() {
  const {
    mode,
    chats,
    setChat,
    liveChats,
    updateLiveChat,
    chatContext,
    setChatContext,
    assignments,
    announcements,
    materials,
    today,
    account,
    capabilities,
    refresh,
  } = useStore();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [showSources, setShowSources] = useState(false);
  const [proposal, setProposal] = useState<Proposal | undefined>();
  const [savingProgress, setSavingProgress] = useState(false);
  const [notice, setNotice] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const asked = useRef(false);
  const history = useChatHistory({ restore: true });
  // A reply that finishes later is saved with the classes chosen by then.
  const latestContext = useRef(chatContext);
  useEffect(() => {
    latestContext.current = chatContext;
  }, [chatContext]);
  // Another chat was opened, or this one was cleared: a proposal belonged to the old one.
  const [shownChat, setShownChat] = useState(history.openId);
  if (shownChat !== history.openId) {
    setShownChat(history.openId);
    setProposal(undefined);
    setNotice('');
  }

  const live = mode === 'live';
  const classes = courses(assignments).map((c) => c.name);
  const liveMessages = liveChats[LIVE_THREAD] ?? [];
  const demoMessages = chats[DEMO_THREAD] ?? [];
  const waiting = liveMessages.some((m) => !m.answer && !m.error);

  if (showSources && !live) return <Sources onBack={() => setShowSources(false)} />;

  const patch = (id: number, change: Partial<LiveMessage>) =>
    updateLiveChat(LIVE_THREAD, (all) => all.map((m) => (m.id === id ? { ...m, ...change } : m)));

  const sendLive = async (text: string, earlier?: LiveMessage[]) => {
    const question = text.trim();
    if (!question || waiting || savingProgress) return;
    setProposal(undefined);
    setNotice('');
    const id = (liveMessages.at(-1)?.id ?? 0) + 1;
    // The chosen classes and pins go along as records the model's tools can read. The model asks
    // for what it needs, so only that reaches its prompt.
    const prepared = workspaceFor(
      chatContext,
      classes,
      assignments,
      announcements,
      today,
      chatFocus(chatContext, classes, assignments, question),
      materials,
    );
    const before = earlier ?? liveMessages;
    const chatId = history.chatIdFor(liveMessages);
    asked.current = true;
    updateLiveChat(LIVE_THREAD, (all) => [...all, { id, question, sources: [] }]);
    // A finished or failed turn is saved with the chat it belongs to. Nothing is saved while waiting.
    const finish = (change: Partial<LiveMessage>) => {
      patch(id, change);
      void history
        .save(chatId, [...before, { id, question, sources: [], ...change }], latestContext.current)
        .then((saved) => {
          if (!saved) setNotice((current) => current || 'This chat could not be saved on this phone.');
        });
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const deviceId = await getDeviceId();
      const answer = await askChat(
        fetch,
        GATEWAY,
        account.teamCode,
        deviceId,
        toRequestMessages(before, question),
        prepared.workspace,
        controller.signal,
      );
      // Assignment cards open the assignment they were built from.
      const blocks = readBlocks(answer.blocks).map((b) =>
        b.type === 'assignments'
          ? { ...b, items: b.items.map((i) => ({ ...i, ref: prepared.refs[i.id]?.ref })) }
          : b,
      );
      const actions = blocks.filter((b): b is Block & { type: 'progress-change' } => b.type === 'progress-change');
      let nextProposal: Proposal | undefined;
      if (actions.length === 1 && capabilities.updateProgress) {
        const action = actions[0];
        const assignment = assignments.find((a) => a.id === prepared.refs[action.id]?.ref && a.id.startsWith('corvus:'));
        if (assignment) nextProposal = { id: assignment.id, title: assignment.title, course: assignment.course, next: action.progress };
      }
      if (nextProposal) {
        setProposal(nextProposal);
        setNotice('Review the proposed progress change below. Nothing has been changed yet.');
      } else if (actions.length) {
        setNotice('No progress change is available for review. Choose a supported Blackbaud assignment in your chat context.');
      }
      finish({
        answer: actions.length && !nextProposal
          ? 'I can propose assignment progress changes, but I could not find a supported Blackbaud assignment to change. Choose the assignment in chat context and ask again.'
          : answer.reply,
        blocks: blocks.filter((b) => b.type !== 'progress-change'),
        sources: citedFrom(answer.sources, prepared.refs),
      });
    } catch (caught) {
      finish({
        error:
          caught instanceof AccountError
            ? caught.message
            : 'The study helper took too long or is unavailable. Try again.',
      });
    } finally {
      clearTimeout(timer);
    }
  };

  const retry = (message: LiveMessage) => {
    const rest = liveMessages.filter((m) => m.id !== message.id);
    updateLiveChat(LIVE_THREAD, () => rest);
    void sendLive(message.question, rest);
  };

  const sendDemo = (text: string) => {
    const question = text.trim();
    if (!question) return;
    asked.current = true;
    setChat(DEMO_THREAD, [
      ...demoMessages,
      { id: (demoMessages.at(-1)?.id ?? 0) + 1, question, reply: replyFor(question) },
    ]);
  };

  const send = (text: string) => (live ? void sendLive(text) : sendDemo(text));

  const confirmProgress = async () => {
    if (!proposal || savingProgress) return;
    setSavingProgress(true);
    setNotice('');
    try {
      const result = await updateAssignmentProgress(fetch, GATEWAY, account, proposal.id, proposal.next);
      if (result.progress !== proposal.next) throw new Error('Blackbaud did not confirm the requested status.');
      await refresh();
      setNotice(`${proposal.title} updated to ${progressLabels[proposal.next]}.`);
      setProposal(undefined);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not update assignment progress.');
    } finally {
      setSavingProgress(false);
    }
  };
  const scopeNote = live
    ? `Reading: ${selectedCourses(chatContext, classes).join(', ') || 'no classes'}`
    : CONVERSATION_TITLES[DEMO_THREAD];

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
        <Text variant="title" accessibilityRole="header">
          Smart Chat
        </Text>
        <Text variant="subtitle" color="textMuted" numberOfLines={2}>
          {scopeNote}
        </Text>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Chip label="Read-only" />
          </View>
          {!live ? <Button label="Sources (1)" outline onPress={() => setShowSources(true)} /> : null}
        </View>
        {live ? (
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button
                label={history.chats.length ? `Past chats (${history.chats.length})` : 'Past chats'}
                outline
                onPress={() => router.navigate('/chat/history')}
              />
            </View>
            <View style={styles.flex}>
              <Button
                label="New chat"
                outline
                disabled={!history.started || waiting || savingProgress}
                onPress={() => {
                  setProposal(undefined);
                  setNotice('');
                  asked.current = false;
                  history.startNew();
                }}
              />
            </View>
          </View>
        ) : null}

        {live ? (
          <>
            {liveMessages.length === 0 ? (
              <Card>
                <Text color="textMuted">
                  Ask about an assignment, or what to work on first. Choose which classes Smart Chat
                  reads under the message box. Talon sends your question and the few records it needs
                  to the Talon service, which asks an AI model.
                </Text>
              </Card>
            ) : (
              liveMessages.map((m) => (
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
                  {m.answer ? (
                    <>
                      {/* A reply without blocks (an older service) still gets its markdown drawn. */}
                      <ChatBlocks blocks={m.blocks?.length ? m.blocks : [{ type: 'text', text: m.answer }]} />
                      {m.sources.map((source) =>
                        source.ref ? (
                          <TextLink
                            key={source.id}
                            label={`[${source.id}] ${source.title}`}
                            onPress={() =>
                              router.navigate({
                                pathname: '/classroom/[id]',
                                params: { id: source.ref as string },
                              })
                            }
                          />
                        ) : (
                          <Text key={source.id} variant="meta" color="textMuted">
                            [{source.id}] {source.title}
                          </Text>
                        ),
                      )}
                    </>
                  ) : m.error ? (
                    <>
                      <Text color="error" accessibilityRole="alert">
                        {m.error}
                      </Text>
                      <TextLink label="Try again" onPress={() => retry(m)} />
                    </>
                  ) : (
                    <Text color="textMuted" accessibilityLiveRegion="polite">
                      Thinking…
                    </Text>
                  )}
                </Fragment>
              ))
            )}
            {proposal ? (
              <Card title="Review progress change">
                <Text>{proposal.title} · {proposal.course}</Text>
                <Text color="textMuted">Requested status: {progressLabels[proposal.next]}</Text>
                <Text color="textMuted">Talon will only update this after you confirm.</Text>
                <Button label={savingProgress ? 'Saving…' : 'Confirm progress change'} disabled={savingProgress} onPress={() => void confirmProgress()} />
                <Button label="Cancel" outline disabled={savingProgress} onPress={() => setProposal(undefined)} />
              </Card>
            ) : null}
            {notice ? <Text color="textMuted" accessibilityRole="status">{notice}</Text> : null}
          </>
        ) : (
          <>
            {demoMessages.map((m) => (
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
              </Fragment>
            ))}
            <Text variant="meta" color="textMuted" style={styles.speaker}>
              Sample questions
            </Text>
            {SAMPLE_QUESTIONS.map((q) => (
              <TextLink key={q} label={q} onPress={() => send(q)} />
            ))}
          </>
        )}
      </ScrollView>

      <ChatComposer
        classes={classes}
        context={chatContext}
        onContext={setChatContext}
        assignments={assignments}
        announcements={announcements}
        today={today}
        waiting={waiting}
        onSend={send}
        footnote={
          live
            ? 'AI answers can be wrong. Check them against your class materials.'
            : 'Sample replies. No AI is connected.'
        }
      />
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
});
