import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { Text } from './text';

export function Screen({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.screen}
      // Keeps fields and their buttons usable while the keyboard is up.
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      {title ? (
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** Marks something not yet looked at. */
export function Dot() {
  const colors = useColors();
  return <View accessibilityLabel="New" style={[styles.dot, { backgroundColor: colors.primary }]} />;
}

export function Chip({ label }: { label: string }) {
  const colors = useColors();
  return (
    <View style={[styles.chip, { backgroundColor: colors.divider }]}>
      <Text variant="meta" style={{ fontFamily: fonts.medium }}>
        {label}
      </Text>
    </View>
  );
}

export function Divider() {
  const colors = useColors();
  return <View style={{ height: 1, backgroundColor: colors.divider }} />;
}

export function Button({
  label,
  onPress,
  outline,
  disabled,
}: {
  label: string;
  onPress: () => void;
  outline?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        disabled && styles.disabled,
        outline
          ? { borderWidth: 1, borderColor: colors.primary, opacity: pressed ? 0.7 : 1 }
          : { backgroundColor: pressed ? colors.primaryPressed : colors.primary },
      ]}>
      <Text variant="label" color={outline ? 'primary' : 'onPrimary'}>
        {label}
      </Text>
    </Pressable>
  );
}

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={styles.link}>
      <Text variant="label" color="primary">
        {label}
      </Text>
    </Pressable>
  );
}

/** The underlined two-way switch under the header. */
export function SubNav<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; dot?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.subNav, { backgroundColor: colors.surface }]} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={styles.subNavItem}>
            <View style={styles.subNavLabel}>
              <Text
                variant="subtitle"
                color={selected ? 'primary' : 'text'}
                style={selected ? { fontFamily: fonts.bold } : undefined}>
                {option.label}
              </Text>
              {option.dot ? <Dot /> : null}
            </View>
            <View
              style={[
                styles.underline,
                { backgroundColor: selected ? colors.primary : 'transparent' },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.lg, gap: space.md },
  card: { borderWidth: 1, borderRadius: radius.card, padding: space.md, gap: space.sm },
  button: {
    minHeight: 48,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.control,
  },
  chip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: space.md, paddingVertical: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  disabled: { opacity: 0.5 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  subNav: { flexDirection: 'row', paddingHorizontal: space.lg, gap: space.xs },
  subNavLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subNavItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'flex-end' },
  underline: { height: 2, alignSelf: 'stretch', marginHorizontal: space.sm, marginTop: 7 },
});
