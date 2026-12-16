import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text as Plain, View } from 'react-native';

import { Diagram } from '@/components/chat-diagram';
import { Text } from '@/components/text';
import { cardFacts, type Block, type Card } from '@/data/blocks';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** Draws one reply as widgets. */
export function ChatBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <View style={styles.stack}>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} />
      ))}
    </View>
  );
}

/** Text with **bold**, `code` and "- " bullets. Anything else shows as written. */
function Rich({ text }: { text: string }) {
  const lines = text.replace(/^#{1,6}\s+/gm, '').replace(/^\s*[-*]\s+/gm, '• ');
  return (
    <Text selectable>
      {lines.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <Plain key={i} style={styles.bold}>
            {part.slice(2, -2)}
          </Plain>
        ) : part.startsWith('`') && part.endsWith('`') ? (
          <Plain key={i} style={styles.bold}>
            {part.slice(1, -1)}
          </Plain>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

function BlockView({ block }: { block: Block }) {
  const colors = useColors();
  const panel = [styles.panel, { backgroundColor: colors.surface, borderColor: colors.divider }];
  const rule = { borderColor: colors.divider };
  const heading = 'title' in block && block.title ? <Text variant="item">{block.title}</Text> : null;

  switch (block.type) {
    case 'text':
      return <Rich text={block.text} />;
    case 'callout':
      return (
        <View
          style={[
            styles.panel,
            { backgroundColor: colors.selected, borderColor: block.tone === 'warning' ? colors.error : colors.selected },
          ]}>
          <Text variant="meta" color="onSelected" style={styles.bold}>
            {block.tone === 'warning' ? 'Watch out' : block.tone === 'tip' ? 'Tip' : 'Note'}
          </Text>
          <Text color="onSelected" selectable>
            {block.text}
          </Text>
        </View>
      );
    case 'assignments':
      return (
        <View style={styles.stack}>
          {block.note ? <Rich text={block.note} /> : null}
          {block.items.map((item) => (
            <AssignmentCard key={item.id} item={item} />
          ))}
        </View>
      );
    case 'checklist':
      return (
        <View style={panel}>
          {heading}
          {block.items.map((item, i) => (
            <Tick key={i} label={item} />
          ))}
        </View>
      );
    case 'steps':
    case 'timeline': {
      const rows =
        block.type === 'steps'
          ? block.items.map((s, i) => ({ mark: `${i + 1}`, title: s.title, detail: s.detail }))
          : block.items.map((s) => ({ mark: s.when, title: s.label, detail: undefined }));
      return (
        <View style={panel}>
          {heading}
          {rows.map((row, i) => (
            <View key={i} style={styles.line}>
              <Text color="primary" style={[styles.bold, block.type === 'timeline' ? styles.when : styles.mark]}>
                {row.mark}
              </Text>
              <View style={styles.flex}>
                <Text>{row.title}</Text>
                {row.detail ? (
                  <Text variant="meta" color="textMuted">
                    {row.detail}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      );
    }
    case 'table':
      return (
        <View style={panel}>
          {heading}
          <ScrollView horizontal>
            <View>
              {[block.columns, ...block.rows].map((row, r) => (
                <View key={r} style={[styles.tableRow, rule]}>
                  {row.map((cell, c) => (
                    <Text key={c} variant="meta" style={[styles.cell, r === 0 && styles.bold]}>
                      {cell}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      );
    case 'diagram':
      return (
        <View style={panel}>
          {heading}
          <Diagram nodes={block.nodes} edges={block.edges} />
        </View>
      );
    case 'formula':
      return (
        <View style={panel}>
          {heading}
          <Text variant="subtitle" selectable style={styles.center}>
            {block.expression}
          </Text>
          {block.note ? (
            <Text variant="meta" color="textMuted">
              {block.note}
            </Text>
          ) : null}
        </View>
      );
    case 'progress-change':
      return null;
  }
}

function Tick({ label }: { label: string }) {
  const colors = useColors();
  const [done, setDone] = useState(false);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      onPress={() => setDone(!done)}
      style={styles.tick}>
      <View style={[styles.box, { borderColor: colors.primary, backgroundColor: done ? colors.primary : 'transparent' }]}>
        {done ? (
          <Text variant="meta" color="onPrimary" style={styles.bold}>
            ✓
          </Text>
        ) : null}
      </View>
      <Text color={done ? 'textMuted' : 'text'} style={[styles.flex, done && styles.done]}>
        {label}
      </Text>
    </Pressable>
  );
}

function AssignmentCard({ item }: { item: Card }) {
  const colors = useColors();
  const { today } = useStore();
  const facts = cardFacts(item, today);
  return (
    <Pressable
      accessibilityRole={item.ref ? 'button' : undefined}
      disabled={!item.ref}
      onPress={() => router.navigate({ pathname: '/classroom/[id]', params: { id: item.ref as string } })}
      style={({ pressed }) => [
        styles.panel,
        { backgroundColor: pressed ? colors.selected : colors.surface, borderColor: colors.divider },
      ]}>
      <Text variant="meta" color="textMuted" numberOfLines={1}>
        {item.course}
      </Text>
      <Text variant="item">{item.title}</Text>
      <Text variant="meta" color="textMuted">
        {facts}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.sm },
  panel: { borderWidth: 1, borderRadius: radius.card, padding: space.md, gap: space.sm },
  bold: { fontFamily: fonts.bold },
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', gap: space.sm },
  mark: { width: 22 },
  when: { width: 84 },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.xs },
  cell: { width: 120, paddingRight: space.sm },
  center: { textAlign: 'center' },
  tick: { flexDirection: 'row', gap: space.sm, minHeight: 32, alignItems: 'center' },
  done: { textDecorationLine: 'line-through' },
  box: { width: 20, height: 20, borderWidth: 1.5, borderRadius: space.xs, alignItems: 'center', justifyContent: 'center' },
});
