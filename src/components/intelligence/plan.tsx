import { router } from 'expo-router';
import { Fragment } from 'react';

import { EmptyState } from '@/components/data-states';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen } from '@/components/ui';
import { planItems } from '@/data/intelligence';
import { countWord, plural, timeRange } from '@/data/logic';
import { longDate } from '@/data/planner';
import { useStore } from '@/data/store';

export const slotLabel = (item: { date: string; start: string; end: string }) =>
  `${longDate(item.date).slice(0, 3)}, ${timeRange(item.start, item.end)}`;

const listed = (names: string[]) =>
  names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export function Plan() {
  const { assignments, blocks, estimates, proposals, today } = useStore();
  const items = planItems(proposals, blocks, estimates, assignments);
  const fresh = items.filter((i) => i.status === 'new').length;
  const sources = [...new Set(assignments.map((a) => a.source))];
  if (!items.length) {
    return (
      <Screen>
        <EmptyState
          title="No plan to suggest"
          detail="When upcoming assignments are available, Talon can propose study blocks based on deadlines."
          action="View assignments"
          onPress={() => router.navigate('/classroom')}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        Suggested study plan
      </Text>
      <Text color="textMuted">
        {countWord(items.length)} {plural(items.length, 'assignment')}, ordered by known deadlines
      </Text>
      <Card>
        {items.map((item, index) => (
          <Fragment key={item.assignmentId}>
            {index > 0 ? <Divider /> : null}
            <Text variant="item">{item.title}</Text>
            <Text variant="label" color="primary">
              {slotLabel(item)}
            </Text>
            <Text variant="meta" color={item.problem ? 'error' : 'textMuted'}>
              {item.status === 'planned'
                ? 'Already planned.'
                : (item.problem ?? item.note)}
            </Text>
          </Fragment>
        ))}
      </Card>
      <Card title="Source assignments">
        <Text variant="meta" color="textMuted">
          From {listed(sources)}. Estimates only. No LMS changes.
        </Text>
      </Card>
      {fresh ? (
        <Button
          label={`Review ${fresh} new ${plural(fresh, 'block')}`}
          onPress={() => router.push('/intelligence/review')}
        />
      ) : (
        <Button
          label="View planner"
          onPress={() =>
            router.navigate({
              pathname: '/planner',
              params: { view: 'week', date: today },
            })
          }
        />
      )}
    </Screen>
  );
}
