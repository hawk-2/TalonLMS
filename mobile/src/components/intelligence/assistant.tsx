import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { askTalon, type AdapterId, type AssistantReply } from '../../../lmspec/assist';
import { Text } from '@/components/text';
import { Button, Card, Screen } from '@/components/ui';
import { schoolAuthorization } from '@/data/transport';
import { useColors } from '@/theme/use-colors';

export function Assistant() {
  const colors = useColors();
  const [token, setToken] = useState('');
  const [question, setQuestion] = useState('');
  const [context, setContext] = useState<AdapterId>();
  const [history, setHistory] = useState<(AssistantReply & { question: string })[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const origin = process.env.EXPO_PUBLIC_TALON_URL ?? 'http://127.0.0.1:8790';
  async function send() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const reply = await askTalon(
        origin,
        token,
        question,
        context ? { id: context, authorization: await schoolAuthorization(context) } : undefined,
      );
      setHistory((rows) => [...rows, { ...reply, question }]);
      setQuestion('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send question.');
    } finally {
      setPending(false);
    }
  }
  const input = {
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: 12,
    padding: 12,
    color: colors.text,
  };
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Smart Chat
      </Text>
      <Card title="Talon server">
        <Text variant="meta">{origin}</Text>
        <TextInput
          accessibilityLabel="Talon token"
          placeholder="Talon token"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoCorrect={false}
          autoCapitalize="none"
          editable={!pending}
          value={token}
          onChangeText={(value) => {
            setHistory([]);
            setToken(value);
            setContext(undefined);
          }}
          style={input}
        />
      </Card>
      {history.map((row, i) => (
        <Card key={i} title={row.question}>
          <Text selectable>{row.answer}</Text>
          <Text variant="meta">
            {row.provider} · {row.count} assignments
          </Text>
        </Card>
      ))}
      <Card title="Course context">
        <Text>
          Optional. Talon uses your current credential to read the chosen adapter. The model
          receives your question and assignment titles, courses, deadlines and statuses.
        </Text>
        <View style={{ gap: 8 }}>
          {(['corvus', 'merlin'] as const).map((id) => (
            <Button
              key={id}
              disabled={pending}
              outline={context !== id}
              label={
                (context === id ? 'Remove ' : 'Include ') +
                (id === 'corvus' ? 'Blackbaud' : 'Google Classroom')
              }
              onPress={() => setContext(context === id ? undefined : id)}
            />
          ))}
        </View>
        <TextInput
          accessibilityLabel="Study question"
          placeholder="Ask a study question…"
          placeholderTextColor={colors.textMuted}
          style={input}
          multiline
          maxLength={2000}
          value={question}
          editable={!pending}
          onChangeText={setQuestion}
        />
        {error ? <Text accessibilityRole="alert">{error}</Text> : null}
        <Button
          label={pending ? 'Sending…' : 'Send'}
          disabled={pending || !question.trim() || !token.trim()}
          onPress={send}
        />
        <Button
          outline
          label="Clear chat and sign out"
          disabled={pending}
          onPress={() => {
            setHistory([]);
            setToken('');
            setQuestion('');
            setContext(undefined);
            setError('');
          }}
        />
      </Card>
    </Screen>
  );
}
