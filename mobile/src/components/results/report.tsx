import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import type { useFocus } from '@/data/focus-store';
import { durationText, nightReport, type Night } from '@/data/night';
import { palette, radius, space } from '@/theme/tokens';

type DailyReport = ReturnType<typeof useFocus>['report'];

const BONUS = 'You tried it, so last night’s score got 5% extra.';

function sentenceKey(line: string) {
  return line.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function uniqueCopy(text: string | null, seen: Set<string>) {
  const copy = text?.replace(/'/g, '’').replace(/\s*—\s*/g, ', ').replace(/!+/g, '.').trim();
  return copy?.split(/(?<=[.!?])\s+/u).filter((sentence) => {
    const key = sentenceKey(sentence);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(' ') ?? '';
}

export function NightReport({
  night,
  report,
  earnedBonus,
  acceptSuggestion,
}: {
  night: Night;
  report: DailyReport;
  earnedBonus: boolean;
  acceptSuggestion: () => void;
}) {
  const local = nightReport(night);
  const title = local.headline.includes(durationText(night.minutes)) ? 'Last night’s report' : local.headline;
  const seen = new Set([sentenceKey(title), sentenceKey(BONUS)]);
  const win = uniqueCopy(report?.win ?? local.win, seen);
  const experiment = earnedBonus && report?.experiment === 'You tried the experiment.' ? null : report?.experiment;
  const result = uniqueCopy(experiment ?? null, seen);
  const tonight = uniqueCopy(report ? report.tonight : local.tonight, seen);
  const kind = report?.suggestion?.kind;
  const changesPlan = kind === 'more-time' || kind === 'split' || kind === 'stop-earlier';

  return (
    <View style={styles.report}>
      <Text variant="title" accessibilityRole="header">{title}</Text>
      {win ? <Text>{win}</Text> : null}
      {result ? <Text>{result}</Text> : null}
      {earnedBonus ? <Text variant="label" color="primary">{BONUS}</Text> : null}
      {tonight ? (
        <View style={styles.tonight}>
          <Text variant="heading" accessibilityRole="header">Tonight</Text>
          <Text>{tonight}</Text>
          {changesPlan && !report?.accepted ? (
            <Button label="Add it to tonight’s plan" onPress={acceptSuggestion} outline />
          ) : null}
          {changesPlan && report?.accepted ? (
            <Text variant="meta" color="textMuted" accessibilityRole="status">Added to tonight’s plan</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  report: { gap: space.lg },
  tonight: { gap: space.sm, marginTop: space.sm, padding: space.lg, borderRadius: radius.card, backgroundColor: palette.dark.surface },
});
