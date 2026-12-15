import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AgendaRow } from '@/components/agenda-row';
import { DataGate, EmptyState } from '@/components/data-states';
import { PlannerNav, type PlannerView } from '@/components/planner-nav';
import { Text } from '@/components/text';
import { SuggestedEntry } from '@/components/suggested-entry';
import { SuggestedPlan } from '@/components/suggested-plan';
import { Button, Card, Divider, Screen, TextLink } from '@/components/ui';
import { planItems, type PlanItem } from '@/data/intelligence';
import { countWord, needsStudyBlock } from '@/data/logic';
import {
  agendaFor,
  longDate,
  saveStamp,
  weekDays,
  weekLabel,
  type AgendaEntry,
} from '@/data/planner';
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
      <DataGate area={view === 'suggested' ? 'intelligence' : 'planner'}>
      <Screen>
        <Text variant="title" accessibilityRole="header">
          {view === 'suggested' ? 'Suggested plan' : 'Plan'}
        </Text>
        <Text variant="subtitle" color="textMuted">
          {weekLabel(today)}
        </Text>
        {params.added && params.added !== seen ? (
          <Text variant="label" color="primary" accessibilityLiveRegion="polite">
            {added > 1 ? `${countWord(added)} study blocks added` : 'Study block added'}
          </Text>
        ) : null}
        {view === 'suggested' ? (
          <SuggestedPlan />
        ) : view === 'list' ? (
          <WeekList />
        ) : (
          <Week date={date} />
        )}
      </Screen>
      </DataGate>
    </>
  );
}

/** The suggestions not yet saved, and a way to save one from where it appears. */
function useSuggestions() {
  const { assignments, blocks, estimates, proposals, addBlock } = useStore();
  const fresh = planItems(proposals, blocks, estimates, assignments).filter(
    (i) => i.status === 'new',
  );
  const add = ({ assignmentId, date, start, end }: PlanItem) => {
    addBlock({ assignmentId, date, start, end });
    router.setParams({ added: saveStamp(), count: '1' });
  };
  return { fresh, add };
}

/** Saved time, deadlines and suggestions for one day, in the order they happen. */
function DayRows({
  entries,
  suggested,
  onAdd,
}: {
  entries: AgendaEntry[];
  suggested: PlanItem[];
  onAdd: (item: PlanItem) => void;
}) {
  const rows = [
    ...entries.map((entry) => ({ key: entry.key, time: entry.time ?? '99', entry, item: null })),
    ...suggested.map((item) => ({ key: item.assignmentId, time: item.start, entry: null, item })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  return rows.map((row, index) => (
    <Fragment key={row.key}>
      {index > 0 ? <Divider /> : null}
      {row.item ? (
        <SuggestedEntry item={row.item} onAdd={() => onAdd(row.item)} />
      ) : (
        <AgendaRow entry={row.entry!} />
      )}
    </Fragment>
  ));
}

function Week({ date }: { date: string }) {
  const colors = useColors();
  const { assignments, blocks, today } = useStore();
  const { fresh, add } = useSuggestions();
  const entries = agendaFor(date, blocks, assignments);
  const suggested = fresh.filter((i) => i.date === date);
  const days = weekDays(today);
  const emptyWeek = !blocks.some((b) => days.some((d) => d.date === b.date));
  // Work due today with no block and no free slot to offer.
  const stuck = needsStudyBlock(assignments, blocks, today).filter(
    (a) => !fresh.some((i) => i.assignmentId === a.id),
  );

  return (
    <>
      <View style={styles.days}>
        {days.map((d) => {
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
        {entries.length || suggested.length ? null : (
          <Text color="textMuted">Nothing scheduled.</Text>
        )}
        <DayRows entries={entries} suggested={suggested} onAdd={add} />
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

      {stuck.length ? (
        <Card title="Unscheduled work">
          {stuck.map((a) => (
            <Fragment key={a.id}>
              <Text variant="subtitle" color="textMuted">
                {a.title}.
              </Text>
              <TextLink
                label="Choose a time"
                onPress={() =>
                  router.push({
                    pathname: '/planner/new',
                    params: { assignment: a.id, date: today },
                  })
                }
              />
            </Fragment>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function WeekList() {
  const { assignments, blocks, today } = useStore();
  const { fresh, add } = useSuggestions();
  const days = weekDays(today)
    .map((d) => ({
      date: d.date,
      entries: agendaFor(d.date, blocks, assignments),
      suggested: fresh.filter((i) => i.date === d.date),
    }))
    .filter((d) => d.entries.length || d.suggested.length);

  return (
    <Card>
      {days.length ? null : <Text color="textMuted">Nothing scheduled this week.</Text>}
      {days.map((day) => (
        <Fragment key={day.date}>
          <Text variant="item" accessibilityRole="header" style={styles.listDay}>
            {longDate(day.date)}
          </Text>
          <DayRows entries={day.entries} suggested={day.suggested} onAdd={add} />
        </Fragment>
      ))}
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
