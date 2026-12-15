import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AgendaRow } from '@/components/agenda-row';
import { DataGate, EmptyState } from '@/components/data-states';
import { PlannerNav, type PlannerView } from '@/components/planner-nav';
import { Text } from '@/components/text';
import { Button, Card, Divider, Screen, TextLink } from '@/components/ui';
import { planItems } from '@/data/intelligence';
import { countWord, needsStudyBlock, timeRange } from '@/data/logic';
import { agendaFor, longDate, weekDays, weekLabel } from '@/data/planner';
import { useStore } from '@/data/store';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

export default function PlannerScreen() {
  const params = useLocalSearchParams<{
    view?: PlannerView;
    date?: string;
    added?: string;
    count?: string;
  }>();
  const added = Number(params.count ?? 1);
  const view = params.view ?? 'week';
  // Only days in the demo week can be selected; anything else falls back to today.
  const { today } = useStore();
  const days = weekDays(today);
  const date = days.some((d) => d.date === params.date) ? params.date! : today;
  // The confirmation is shown once: leaving the screen dismisses it.
  const [seen, setSeen] = useState<string>();
  useFocusEffect(useCallback(() => () => setSeen(params.added), [params.added]));

  return (
    <>
      <PlannerNav view={view} date={date} />
      <DataGate area="planner">
      <Screen>
        <Text variant="title" accessibilityRole="header">
          Planner
        </Text>
        <Text variant="subtitle" color="textMuted">
          {weekLabel(today)}
        </Text>
        {params.added && params.added !== seen ? (
          <Text variant="label" color="primary" accessibilityLiveRegion="polite">
            {added > 1 ? `${countWord(added)} study blocks added` : 'Study block added'}
          </Text>
        ) : null}
        {view === 'list' ? <WeekList /> : <Week date={date} />}
      </Screen>
      </DataGate>
    </>
  );
}

function Week({ date }: { date: string }) {
  const colors = useColors();
  const { assignments, blocks, estimates, proposals, today } = useStore();
  const entries = agendaFor(date, blocks, assignments);
  const suggested = planItems(proposals, blocks, estimates, assignments);
  const days = weekDays(today);
  const emptyWeek = !blocks.some((b) => days.some((d) => d.date === b.date));
  const waiting = needsStudyBlock(assignments, blocks, today);

  return (
    <>
      <View style={styles.days}>
        {weekDays(today).map((d) => {
          const selected = d.date === date;
          return (
            <Pressable
              key={d.date}
              accessibilityRole="button"
              accessibilityLabel={longDate(d.date)}
              accessibilityState={{ selected }}
              onPress={() => router.setParams({ date: d.date, added: undefined })}
              style={[styles.day, selected && { backgroundColor: colors.selected }]}>
              <Text variant="meta" color="textMuted">
                {d.letter}
              </Text>
              <Text variant="label" color={selected ? 'onSelected' : 'text'}>
                {d.number}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Card title={longDate(date)}>
        {entries.length ? (
          entries.map((entry) => (
            <Fragment key={entry.key}>
              <AgendaRow entry={entry} />
              <Divider />
            </Fragment>
          ))
        ) : (
          <Text color="textMuted">Nothing scheduled.</Text>
        )}
        {/* An empty week has its own card with this action. */}
        {emptyWeek ? null : (
          <Button
            label="New study block"
            onPress={() => router.push({ pathname: '/planner/new', params: { date } })}
          />
        )}
      </Card>

      {!emptyWeek ? null : (
        <EmptyState
          title="No study blocks scheduled"
          detail="Your assignment deadlines still appear. Add a study block when you have time to work."
          action="New study block"
          onPress={() => router.push({ pathname: '/planner/new', params: { date } })}
        />
      )}

      {waiting.length ? (
        <Card title="Unscheduled work">
          {waiting.map((a) => {
            const slot = suggested.find((i) => i.assignmentId === a.id && i.status === 'new');
            return (
              <Fragment key={a.id}>
                <Text variant="subtitle" color="textMuted">
                  {a.title}.{slot ? ` Suggested ${timeRange(slot.start, slot.end)}.` : ''}
                </Text>
                <TextLink
                  label={slot ? 'Review suggestion' : 'Choose a time'}
                  onPress={() =>
                    slot
                      ? router.navigate('/intelligence/review')
                      : router.push({
                          pathname: '/planner/new',
                          params: { assignment: a.id, date: today },
                        })
                  }
                />
              </Fragment>
            );
          })}
        </Card>
      ) : null}
    </>
  );
}

function WeekList() {
  const { assignments, blocks, today } = useStore();
  const entries = weekDays(today).flatMap((d) => agendaFor(d.date, blocks, assignments));

  return (
    <Card>
      {entries.length ? (
        entries.map((entry, index) => (
          <Fragment key={entry.key}>
            {index === 0 || entries[index - 1].date !== entry.date ? (
              <Text variant="item" accessibilityRole="header" style={styles.listDay}>
                {longDate(entry.date)}
              </Text>
            ) : (
              <Divider />
            )}
            <AgendaRow entry={entry} />
          </Fragment>
        ))
      ) : (
        <Text color="textMuted">Nothing scheduled this week.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', gap: space.xs },
  day: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.card,
  },
  listDay: { fontFamily: fonts.bold, paddingTop: space.sm },
});
