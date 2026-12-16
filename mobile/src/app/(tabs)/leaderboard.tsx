import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/data-states';
import { Text } from '@/components/text';
import { Button, Card, Divider } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { MIN_RANKED_T0, type LeaderboardRow } from '@/data/focus-types';
import { plural } from '@/data/logic';
import { fonts, radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

export default function LeaderboardScreen() {
  const colors = useColors();
  const { leaderboard, leaderboardLoading, leaderboardError, refreshLeaderboard, group } = useFocus();
  const [pulling, setPulling] = useState(false);

  // The board loads when the tab opens and again each time you come back to it.
  useFocusEffect(
    useCallback(() => {
      void refreshLeaderboard();
    }, [refreshLeaderboard]),
  );

  const pull = async () => {
    setPulling(true);
    try {
      await refreshLeaderboard();
    } finally {
      setPulling(false);
    }
  };

  const loadingFirst = leaderboardLoading && !leaderboard;
  const rows = leaderboard?.rows ?? [];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.screen}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} />}>
      <Text variant="title" accessibilityRole="header">
        Leaderboard
      </Text>
      <Text variant="subtitle" color="textMuted">
        Today in {group}. The board resets at midnight. You need {MIN_RANKED_T0} minutes of work to
        rank.
      </Text>

      {leaderboardError ? (
        <Card>
          <Text variant="heading" color="error" accessibilityRole="header">
            The leaderboard could not load
          </Text>
          <Text color="textMuted">{leaderboardError}</Text>
          <Button label="Try again" outline onPress={() => void refreshLeaderboard()} />
        </Card>
      ) : null}

      {loadingFirst ? (
        <Card>
          <Text variant="item" accessibilityLiveRegion="polite">
            Loading today&apos;s board…
          </Text>
          {[0, 1, 2].map((row) => (
            <View key={row} style={styles.skeleton}>
              <View style={[styles.bar, styles.long, { backgroundColor: colors.divider }]} />
              <View style={[styles.bar, styles.short, { backgroundColor: colors.divider }]} />
            </View>
          ))}
        </Card>
      ) : null}

      {leaderboard && rows.length === 0 && !leaderboardError ? (
        <EmptyState
          title="No one has finished a session today"
          detail="Start a focus block from the Home tab. Finished sessions show up here."
          action="Refresh"
          onPress={() => void refreshLeaderboard()}
        />
      ) : null}

      {rows.length ? (
        <Card>
          {rows.map((row, index) => (
            <View key={`${row.rank}-${row.name}`} style={styles.entry}>
              {index > 0 ? <Divider /> : null}
              <Entry row={row} pending={leaderboard?.formulasPending ?? false} />
            </View>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}

function ratingText(row: LeaderboardRow, pending: boolean) {
  if (pending) return 'Score pending';
  if (row.rating === null) return row.qualifies ? 'Score pending' : 'Not ranked yet';
  return String(Math.round(row.rating));
}

function Entry({ row, pending }: { row: LeaderboardRow; pending: boolean }) {
  const colors = useColors();
  const me = Boolean(row.isMe);
  const ink = me ? 'onSelected' : 'text';
  const quiet = me ? 'onSelected' : 'textMuted';
  const rating = ratingText(row, pending);
  const details = [
    row.focusPercent === null ? null : `Focus ${Math.round(row.focusPercent)}%`,
    `${row.minutesWorked} ${plural(row.minutesWorked, 'minute')} worked`,
    `${row.streak} ${plural(row.streak, 'day')} streak`,
  ].filter(Boolean);

  return (
    <View
      accessible
      accessibilityLabel={`Rank ${row.rank}, ${me ? 'you, ' : ''}${row.name}, ${rating}. ${details.join(', ')}`}
      style={[styles.row, me && { backgroundColor: colors.selected }]}>
      <Text variant="heading" color={ink} style={styles.rank}>
        {row.rank}
      </Text>
      <View style={styles.who}>
        <Text variant="item" color={ink} numberOfLines={1}>
          {row.name}
          {me ? ' (you)' : ''}
        </Text>
        <Text variant="meta" color={quiet}>
          {details.join(' · ')}
        </Text>
      </View>
      <Text variant="label" color={ink} style={styles.rating}>
        {rating}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.lg, gap: space.md },
  entry: { gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.card,
  },
  rank: { width: 28, textAlign: 'center' },
  who: { flex: 1, gap: space.xs },
  rating: { fontFamily: fonts.bold, textAlign: 'right', maxWidth: 96 },
  skeleton: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  bar: { height: 8, borderRadius: 4 },
  long: { flex: 2 },
  short: { flex: 1 },
});
