import * as DocumentPicker from 'expo-document-picker';
import type { LucideIcon } from 'lucide-react-native';
import ArrowUp from 'lucide-react-native/icons/arrow-up';
import Check from 'lucide-react-native/icons/check';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import FileText from 'lucide-react-native/icons/file-text';
import Layers from 'lucide-react-native/icons/layers';
import Megaphone from 'lucide-react-native/icons/megaphone';
import Paperclip from 'lucide-react-native/icons/paperclip';
import Plus from 'lucide-react-native/icons/plus';
import Square from 'lucide-react-native/icons/square';
import StickyNote from 'lucide-react-native/icons/sticky-note';
import X from 'lucide-react-native/icons/x';
import { useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from 'react-native';

import { TextField } from '@/components/fields';
import { Text } from '@/components/text';
import { Button, Divider, TextLink } from '@/components/ui';
import {
  addPin,
  announcementPin,
  assignmentPin,
  contextLabel,
  filePin,
  MAX_PINS,
  notePin,
  removePin,
  selectedCourses,
  toggleCourse,
  allClasses,
  type ChatContext,
  type Pin,
} from '@/data/chat-context';
import { sortByDue } from '@/data/logic';
import type { Announcement, Assignment } from '@/data/types';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

type Panel = null | 'context' | 'add';
type AddStep = 'menu' | 'assignment' | 'announcement' | 'note';

const PIN_ICON: Record<Pin['kind'], LucideIcon> = {
  assignment: FileText,
  announcement: Megaphone,
  note: StickyNote,
  file: Paperclip,
};

/** A square touch target holding one icon. */
function IconButton({
  Icon,
  label,
  onPress,
  filled,
  disabled,
  expanded,
}: {
  Icon: LucideIcon;
  label: string;
  onPress: () => void;
  filled?: boolean;
  disabled?: boolean;
  /** Whether the panel this button opens is showing. */
  expanded?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        filled
          ? { backgroundColor: colors.primary, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 }
          : { opacity: pressed ? 0.6 : 1 },
      ]}>
      <Icon size={22} color={filled ? colors.onPrimary : colors.text} strokeWidth={2} />
    </Pressable>
  );
}

/**
 * A bordered panel above the message box. Its list scrolls inside a height tied to the screen,
 * so many classes or assignments can't push it past the top, and the footer stays in view.
 */
function PanelFrame({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  return (
    <View style={[styles.panel, { borderColor: colors.outline }]}>
      <ScrollView
        style={{ maxHeight: Math.max(160, Math.min(340, height * 0.38)) }}
        contentContainerStyle={styles.panelList}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled>
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

export function ChatComposer({
  classes,
  context,
  onContext,
  assignments,
  announcements,
  today,
  waiting,
  onSend,
  footnote,
}: {
  classes: string[];
  context: ChatContext;
  onContext: (context: ChatContext) => void;
  assignments: Assignment[];
  announcements: Announcement[];
  today: string;
  waiting: boolean;
  onSend: (text: string) => void;
  footnote: string;
}) {
  const colors = useColors();
  const [panel, setPanel] = useState<Panel>(null);
  const [step, setStep] = useState<AddStep>('menu');
  const [typed, setTyped] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The field owns its text. Writing state back into it can drop keystrokes on a busy device.
  const draft = useRef('');
  const note = useRef('');
  const input = useRef<TextInputInstance>(null);

  const chosen = selectedCourses(context, classes);
  const inScope = (course: string) => !course || chosen.includes(course);
  const pinsFull = context.pins.length >= MAX_PINS;

  const send = () => {
    const text = draft.current.trim();
    if (!text || waiting) return;
    onSend(text);
    draft.current = '';
    setTyped(false);
    input.current?.clear();
    setPanel(null);
  };

  const pin = (next: Pin) => {
    onContext(addPin(context, next));
    setPanel(null);
    setNotice(null);
  };

  const attach = async () => {
    setNotice(null);
    if (pinsFull) return setNotice(`Remove something first. Up to ${MAX_PINS} items can be added.`);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'text/markdown', 'text/csv'],
        copyToCacheDirectory: true,
      });
      const file = result.canceled ? undefined : result.assets[0];
      if (!file) return;
      const text = await (await fetch(file.uri)).text();
      if (!text.trim()) return setNotice('That file is empty.');
      const made = filePin(file.name, text, `${Date.now()}`);
      pin(made.pin);
      if (made.clipped) setNotice('Only the first 4,000 characters of that file are used.');
    } catch {
      setNotice('Talon could not read that file. Text files only for now.');
    }
  };

  const openAdd = () => {
    setStep('menu');
    setPanel(panel === 'add' ? null : 'add');
  };

  const assignmentsInScope = sortByDue(assignments.filter((a) => inScope(a.course))).slice(0, 30);
  const announcementsInScope = announcements.filter((n) => inScope(n.course)).slice(0, 30);

  return (
    <View style={[styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.divider }]}>
      {panel === 'context' ? (
        <PanelFrame footer={<Button label="Done" outline onPress={() => setPanel(null)} />}>
          <Text variant="label">Context</Text>
          <Text variant="meta" color="textMuted">
            Smart Chat only reads the classes you choose.
          </Text>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: context.all }}
            onPress={() => onContext(allClasses(context))}
            style={styles.option}>
            <Text style={styles.flex}>All classes</Text>
            {context.all ? <Check size={20} color={colors.primary} /> : null}
          </Pressable>
          <Divider />
          {classes.length === 0 ? <Text color="textMuted">No classes yet.</Text> : null}
          {classes.map((name) => {
            const on = chosen.includes(name);
            return (
              <Pressable
                key={name}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => onContext(toggleCourse(context, name, classes))}
                style={styles.option}>
                <View style={[styles.box, { borderColor: on ? colors.primary : colors.outline }]}>
                  {on ? <Check size={16} color={colors.primary} strokeWidth={3} /> : <Square size={0} />}
                </View>
                <Text style={styles.flex} numberOfLines={2}>
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </PanelFrame>
      ) : null}

      {panel === 'add' ? (
        <PanelFrame>
          {step === 'menu' ? (
            <>
              <Text variant="label">Add to this chat</Text>
              {(
                [
                  ['assignment', FileText, 'An assignment'],
                  ['announcement', Megaphone, 'An announcement'],
                  ['note', StickyNote, 'A note of your own'],
                ] as const
              ).map(([key, Icon, label]) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  disabled={pinsFull}
                  onPress={() => {
                    // The note field opens empty every time, so the draft it submits must too.
                    if (key === 'note') note.current = '';
                    setStep(key);
                  }}
                  style={[styles.option, pinsFull && { opacity: 0.4 }]}>
                  <Icon size={20} color={colors.text} />
                  <Text style={styles.flex}>{label}</Text>
                </Pressable>
              ))}
              {pinsFull ? (
                <Text variant="meta" color="textMuted">
                  Remove something first. Up to {MAX_PINS} items can be added.
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <TextLink label="Back" onPress={() => setStep('menu')} />
              {step === 'assignment' ? (
                assignmentsInScope.length ? (
                  assignmentsInScope.map((a) => (
                    <Pressable
                      key={a.id}
                      accessibilityRole="button"
                      onPress={() => pin(assignmentPin(a, today))}
                      style={styles.option}>
                      <FileText size={20} color={colors.text} />
                      <View style={styles.flex}>
                        <Text numberOfLines={1}>{a.title}</Text>
                        <Text variant="meta" color="textMuted">
                          {a.course}
                        </Text>
                      </View>
                    </Pressable>
                  ))
                ) : (
                  <Text color="textMuted">No assignments in the chosen classes.</Text>
                )
              ) : null}
              {step === 'announcement' ? (
                announcementsInScope.length ? (
                  announcementsInScope.map((n) => (
                    <Pressable
                      key={n.id}
                      accessibilityRole="button"
                      onPress={() => pin(announcementPin(n))}
                      style={styles.option}>
                      <Megaphone size={20} color={colors.text} />
                      <View style={styles.flex}>
                        <Text numberOfLines={2}>{n.text}</Text>
                        <Text variant="meta" color="textMuted">
                          {n.course}
                        </Text>
                      </View>
                    </Pressable>
                  ))
                ) : (
                  <Text color="textMuted">No announcements in the chosen classes.</Text>
                )
              ) : null}
              {step === 'note' ? (
                <>
                  <TextField
                    label="Your note"
                    hint="Anything you want Smart Chat to keep in mind."
                    multiline
                    onChange={(value) => {
                      note.current = value;
                    }}
                  />
                  <Button
                    label="Add note"
                    onPress={() => {
                      if (!note.current.trim()) return;
                      pin(notePin(note.current, `${Date.now()}`));
                      note.current = '';
                    }}
                  />
                </>
              ) : null}
            </>
          )}
        </PanelFrame>
      ) : null}

      {context.pins.length ? (
        <View style={styles.chips}>
          {context.pins.map((p) => {
            const Icon = PIN_ICON[p.kind];
            return (
              <View key={p.id} style={[styles.pin, { backgroundColor: colors.divider }]}>
                <Icon size={14} color={colors.text} />
                <Text variant="meta" numberOfLines={1} style={styles.pinText}>
                  {p.title}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${p.title}`}
                  // The icon is 14pt, so 15 on each side gives a 44pt target.
                  hitSlop={15}
                  onPress={() => onContext(removePin(context, p.id))}>
                  <X size={14} color={colors.text} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Ask a study question"
          placeholder="Ask a study question…"
          placeholderTextColor={colors.textMuted}
          ref={input}
          onChangeText={(text) => {
            draft.current = text;
            setTyped(!!text.trim());
          }}
          onSubmitEditing={send}
          returnKeyType="send"
          maxLength={500}
          style={[styles.input, { borderColor: colors.divider, color: colors.text }]}
        />
        <IconButton Icon={ArrowUp} label="Send" onPress={send} filled disabled={!typed || waiting} />
      </View>

      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Context: ${contextLabel(context, classes)}`}
          accessibilityState={{ expanded: panel === 'context' }}
          onPress={() => setPanel(panel === 'context' ? null : 'context')}
          style={[styles.contextButton, { borderColor: colors.outline }]}>
          <Layers size={18} color={colors.primary} />
          <Text variant="label" color="primary" numberOfLines={1} style={styles.contextLabel}>
            {contextLabel(context, classes)}
          </Text>
          <ChevronUp
            size={16}
            color={colors.primary}
            style={{ transform: [{ rotate: panel === 'context' ? '180deg' : '0deg' }] }}
          />
        </Pressable>
        <View style={styles.flex} />
        <IconButton Icon={Paperclip} label="Attach a text file" onPress={attach} />
        <IconButton Icon={Plus} label="Add context" onPress={openAdd} expanded={panel === 'add'} />
      </View>

      {notice ? (
        <Text variant="meta" color="error" accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
      <Text variant="meta" color="textMuted">
        {footnote}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  composer: { borderTopWidth: 1, padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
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
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextButton: {
    minHeight: 44,
    maxWidth: '62%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
  },
  contextLabel: { flexShrink: 1 },
  panel: { borderWidth: 1, borderRadius: radius.card, padding: space.md, gap: space.sm },
  panelList: { gap: space.sm },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.md },
  box: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pin: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderRadius: radius.control,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  pinText: { flexShrink: 1, maxWidth: 200 },
});
