import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { IntelligenceNav } from '@/components/intelligence/nav';
import { slotLabel } from '@/components/intelligence/plan';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen } from '@/components/ui';
import { assignments, DEMO_TODAY, proposals } from '@/data/demo';
import { planItems, shortestBreak } from '@/data/intelligence';
import { saveStamp } from '@/data/planner';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

export default function ReviewPlanScreen() {
  const colors = useColors();
  const { blocks, estimates, addBlock } = useStore();
  const [skipped, setSkipped] = useState<string[]>([]);
  const items = planItems(proposals, blocks, estimates, assignments);
  const fresh = items.filter((i) => i.status === 'new');
  const chosen = fresh.filter((i) => !skipped.includes(i.assignmentId));
  const planned = items.length - items.filter((i) => i.status !== 'planned').length;
  const gap = shortestBreak(items);
  const untimed = assignments.filter(
    (a) => fresh.some((i) => i.assignmentId === a.id) && a.due && !a.due.time,
  );

  const toggle = (id: string) =>
    setSkipped((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );

  const toPlan = () => router.dismissTo({ pathname: '/intelligence', params: { view: 'plan' } });

  const save = () => {
    if (!chosen.length) return;
    chosen.forEach(({ assignmentId, date, start, end }) =>
      addBlock({ assignmentId, date, start, end }),
    );
    toPlan();
    router.navigate({
      pathname: '/planner',
      params: {
        view: 'week',
        date: DEMO_TODAY,
        added: saveStamp(),
        count: String(chosen.length),
      },
    });
  };

  return (
    <>
      <IntelligenceNav view="plan" />
      <Screen>
        <Text variant="title" accessibilityRole="header">
          Review proposed plan
        </Text>
        <Text color="textMuted">
          {fresh.length} new {fresh.length === 1 ? 'block' : 'blocks'} • {planned} retained
        </Text>
        <Card>
          {items.map((item, index) => {
            const on = item.status === 'new' && !skipped.includes(item.assignmentId);
            return (
              <Fragment key={item.assignmentId}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.row}>
                  <View style={styles.text}>
                    <Text variant="item">{item.title}</Text>
                    <Text variant="meta" color="textMuted">
                      {slotLabel(item)}
                    </Text>
                    {item.problem ? (
                      <Text variant="meta" color="error">
                        {item.problem}
                      </Text>
                    ) : null}
                  </View>
                  {item.status === 'new' ? (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Include ${item.title}`}
                      accessibilityState={{ checked: on }}
                      onPress={() => toggle(item.assignmentId)}
                      style={[
                        styles.toggle,
                        { borderColor: colors.outline },
                        on && { backgroundColor: colors.selected, borderColor: colors.selected },
                      ]}>
                      <Text
                        variant="meta"
                        color={on ? 'onSelected' : 'text'}
                        style={{ fontFamily: fonts.medium }}>
                        {on ? 'Included' : 'Include'}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text variant="meta" color="textMuted">
                      {item.status === 'planned' ? 'Retained' : 'Clashes'}
                    </Text>
                  )}
                </View>
              </Fragment>
            );
          })}
        </Card>
        <Card title="Scheduler checks">
          <Text variant="subtitle" color="textMuted">
            Suggested blocks don’t overlap saved ones.
            {gap === null ? '' : ` Shortest break between blocks: ${gap} min.`}
          </Text>
          {untimed.map((a) => (
            <Text key={a.id} variant="subtitle" color="textMuted">
              {a.course} due time unknown. Verify it in the LMS.
            </Text>
          ))}
        </Card>
        <Button label="Save selected blocks" onPress={save} disabled={!chosen.length} />
        <Button label="Cancel" outline onPress={toPlan} />
        <Text variant="meta" color="textMuted">
          Only Talon study blocks change. No LMS submission or grade changes.
        </Text>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  text: { flex: 1, gap: space.xs },
  toggle: {
    minHeight: 44,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderRadius: radius.control,
  },
});
