import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from './text';

function Label({ children }: { children: string }) {
  return (
    <Text variant="subtitle" style={{ fontFamily: fonts.medium }}>
      {children}
    </Text>
  );
}

/** A field that opens its choices in place, so it needs no native picker. */
export function SelectField({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? 'Choose one';
  const box = { backgroundColor: colors.surface, borderColor: colors.outline };

  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current}`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(!open)}
        style={[styles.box, box, disabled && { opacity: 0.5 }]}>
        <Text>{current}</Text>
      </Pressable>
      {open && !disabled ? (
        <View style={[styles.menu, box]}>
          {options.map((o) => (
            <Pressable
              key={o.value}
              accessibilityRole="button"
              accessibilityState={{ selected: o.value === value }}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              style={[styles.option, o.value === value && { backgroundColor: colors.selected }]}>
              <Text color={o.value === value ? 'onSelected' : 'text'}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A text box that keeps its own text. Typing never round-trips through React state, because
 * that dropped characters on iOS. A new `resetKey` replaces the text with `defaultValue`.
 */
export function TextField({
  label,
  hint,
  defaultValue,
  onChange,
  placeholder,
  multiline,
  resetKey,
}: {
  label: string;
  hint?: string;
  defaultValue?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  resetKey?: number;
}) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      {hint ? (
        <Text variant="meta" color="textMuted">
          {hint}
        </Text>
      ) : null}
      <TextInput
        key={resetKey}
        accessibilityLabel={label}
        defaultValue={defaultValue}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        multiline={multiline}
        style={[
          styles.box,
          styles.input,
          multiline && styles.multiline,
          { backgroundColor: colors.surface, borderColor: colors.outline, color: colors.text },
        ]}
      />
    </View>
  );
}

export function TimeField({
  label,
  value,
  onChange,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={[styles.field, styles.half]}>
      <Label>{label}</Label>
      <TextInput
        accessibilityLabel={`${label} time`}
        defaultValue={value}
        onChangeText={onChange}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={10}
        style={[
          styles.box,
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: invalid ? colors.error : colors.outline,
            color: colors.text,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  half: { flex: 1 },
  box: {
    minHeight: 48,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  input: { fontFamily: fonts.body, fontSize: 14, minWidth: 0 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  menu: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  option: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md },
});
