import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { timeLabel } from '@/data/logic';
import { useStore } from '@/data/store';
import { addAttachment, checkStatus, fileDetail, linkProblem, removeAttachment, submit } from '@/data/submission';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from './text';
import { Button, Card, Chip, TextLink } from './ui';

const STATE_LABELS = { draft: 'Draft', unconfirmed: 'Unconfirmed', submitted: 'Submitted' };

export function SubmissionCard() {
  const colors = useColors();
  const { submission, setSubmission, offline, resets } = useStore();
  const [adding, setAdding] = useState<'link' | 'text' | null>(null);
  const [entry, setEntry] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const { state, attachments } = submission;
  const draft = state === 'draft';
  const online = !offline;

  const open = (kind: 'link' | 'text') => {
    setAdding(adding === kind ? null : kind);
    setEntry('');
    setError(null);
    setSaved(false);
  };

  const pickFile = async () => {
    setError(null);
    setSaved(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: false });
      if (result.canceled) return;
      const file = result.assets[0];
      setSubmission((s) =>
        addAttachment(s, { kind: 'file', name: file.name, detail: fileDetail(file.name, file.size) }),
      );
    } catch {
      setError('That file couldn’t be opened. Try another one.');
    }
  };

  const addEntry = () => {
    const value = entry.trim();
    const problem =
      adding === 'link' ? linkProblem(value) : value ? null : 'Write something first.';
    if (problem) return setError(problem);
    setSubmission((s) =>
      addAttachment(
        s,
        adding === 'link'
          ? { kind: 'link', name: value, detail: 'Link' }
          : { kind: 'text', name: value, detail: 'Text' },
      ),
    );
    setAdding(null);
    setEntry('');
    setError(null);
  };

  const field = [styles.input, { borderColor: colors.outline, color: colors.text }];

  return (
    <Card title="Your submission">
      <Chip label={STATE_LABELS[state]} />
      {state === 'submitted' ? (
        <Text variant="subtitle" color="textMuted">
          Received at {timeLabel(submission.receivedAt!)} • Attempt 1
        </Text>
      ) : null}

      {attachments.map((a) => (
        <View key={a.id} style={styles.attachment}>
          <View style={styles.flex}>
            <Text variant="item" numberOfLines={2}>
              {a.name}
            </Text>
            <Text variant="meta" color="textMuted">
              {a.detail} • {state === 'submitted' ? 'Submitted' : 'Ready'}
            </Text>
          </View>
          {draft ? (
            <TextLink
              label="Remove"
              onPress={() => setSubmission((s) => removeAttachment(s, a.id))}
            />
          ) : null}
        </View>
      ))}
      {!attachments.length ? (
        <Text color="textMuted">Nothing attached yet. Add work before submitting.</Text>
      ) : null}

      {state === 'submitted' ? (
        <>
          {submission.comment ? <Text>{submission.comment}</Text> : null}
          <Text variant="subtitle" color="textMuted">
            Receipt {submission.receipt} • Awaiting review
          </Text>
        </>
      ) : null}

      {draft ? (
        <>
          <View style={styles.row}>
            <Button label="Add file" outline onPress={pickFile} />
            <Button label="Add link" outline onPress={() => open('link')} />
            <Button label="Add text" outline onPress={() => open('text')} />
          </View>
          {error && !adding ? (
            <Text variant="subtitle" color="error" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          {adding ? (
            <>
              <TextInput
                accessibilityLabel={adding === 'link' ? 'Link address' : 'Text to attach'}
                placeholder={adding === 'link' ? 'https://…' : 'Write your answer…'}
                placeholderTextColor={colors.textMuted}
                key={adding}
                defaultValue=""
                onChangeText={setEntry}
                autoFocus
                autoCapitalize={adding === 'link' ? 'none' : 'sentences'}
                autoCorrect={adding === 'text'}
                keyboardType={adding === 'link' ? 'url' : 'default'}
                multiline={adding === 'text'}
                maxLength={adding === 'link' ? 2000 : 5000}
                style={[field, adding === 'text' && styles.multiline]}
              />
              <Button label={adding === 'link' ? 'Attach link' : 'Attach text'} outline onPress={addEntry} />
            </>
          ) : null}
          {error ? (
            <Text variant="subtitle" color="error" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <TextInput
            accessibilityLabel="Comment for your teacher"
            placeholder="Optional comment…"
            placeholderTextColor={colors.textMuted}
            key={resets}
            defaultValue={submission.comment}
            onChangeText={(comment) => {
              setSaved(false);
              setSubmission((s) => ({ ...s, comment }));
            }}
            maxLength={1000}
            style={field}
          />
        </>
      ) : null}

      {submission.notice ? (
        <Text variant="subtitle" accessibilityLiveRegion="polite">
          {submission.notice}
        </Text>
      ) : null}

      {state === 'unconfirmed' ? (
        <View accessibilityLiveRegion="polite">
          <Text variant="label" color="error">
            No receipt received. Draft retained.
          </Text>
          <Text variant="subtitle" color="textMuted">
            Check status before retrying.
          </Text>
        </View>
      ) : null}

      {state !== 'submitted' ? (
        <>
          <View style={styles.row}>
            {draft ? (
              <Button
                label="Submit"
                disabled={!attachments.length}
                onPress={() => {
                  setSaved(false);
                  setAdding(null);
                  setSubmission((s) => submit(s, { online }));
                }}
              />
            ) : (
              <Button label="Check status" onPress={() => setSubmission((s) => checkStatus(s, { online }))} />
            )}
            <Button label="Save draft" outline onPress={() => setSaved(true)} />
          </View>
          <Text variant="meta" color="textMuted">
            {saved ? 'Draft saved on this device until the app closes. ' : ''}
            Saving a draft does not submit your work.
          </Text>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
});
