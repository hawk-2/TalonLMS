import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import X from 'lucide-react-native/icons/x';

import { Land } from '@/components/motion/land';
import { Press } from '@/components/motion/press';
import { Flight } from '@/components/results/flight';
import { NightFeather } from '@/components/results/night-feather';
import { Ready } from '@/components/results/ready';
import { NightReport } from '@/components/results/report';
import { Wing } from '@/components/results/wing';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { recentNights, summarizeNight } from '@/data/night';
import { PREVIEW } from '@/data/preview';
import { lastClosedRound } from '@/data/rounds';
import { useStore } from '@/data/store';
import { palette, space } from '@/theme/tokens';

const colors = palette.dark;

export default function Results() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { courses } = useStore();
  const { sessions, leaderboard, lastBoard, report, acceptSuggestion } = useFocus();
  const [now] = useState(() => Date.now());
  const [featherVisible, setFeatherVisible] = useState(false);
  const viewport = useRef({ offset: 0, height: 0, section: null as number | null, art: null as number | null, shown: false });
  const round = useMemo(() => lastClosedRound(now), [now]);
  const night = useMemo(() => summarizeNight(round, sessions, now), [round, sessions, now]);
  const nights = useMemo(() => recentNights(sessions, now, 7), [sessions, now]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  if (!night) {
    return (
      <View style={[styles.empty, { paddingTop: insets.top + space.xl }]}>
        <Text variant="title" accessibilityRole="header">No work last night</Text>
        <Button label="Close" onPress={close} />
      </View>
    );
  }

  const finalBoard = lastBoard?.round === round.id && lastBoard.final ? lastBoard : null;
  const matchingBoard = leaderboard && (PREVIEW || leaderboard.date === round.id) ? leaderboard : null;
  const board = finalBoard?.rows.some((row) => row.isMe) ? finalBoard : matchingBoard;
  const me = board?.rows.find((row) => row.isMe);
  const earnedBonus = Boolean(me?.bonus ?? (PREVIEW && me?.qualifies && report?.tried));

  function revealFeather() {
    const view = viewport.current;
    if (view.shown || view.section === null || view.art === null) return;
    const top = view.section + view.art;
    if (top < view.offset + view.height && top + 380 > view.offset) {
      view.shown = true;
      setFeatherVisible(true);
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onLayout={({ nativeEvent }) => {
          viewport.current.height = nativeEvent.layout.height;
          revealFeather();
        }}
        onScroll={({ nativeEvent }) => {
          viewport.current.offset = nativeEvent.contentOffset.y;
          revealFeather();
        }}
        scrollEventThrottle={32}>
        <Land order={0}>
          <Flight night={night} rows={me ? board?.rows ?? [] : []} top={insets.top + space.lg} />
        </Land>
        <View
          onLayout={({ nativeEvent }) => {
            viewport.current.section = nativeEvent.layout.y;
            revealFeather();
          }}
          style={[styles.section, styles.feather]}>
          <NightFeather
            night={night}
            courses={courses}
            visible={featherVisible}
            onArtLayout={({ nativeEvent }) => {
              viewport.current.art = nativeEvent.layout.y;
              revealFeather();
            }}
          />
        </View>
        <View style={[styles.section, styles.report]}>
          <NightReport night={night} report={report} earnedBonus={earnedBonus} acceptSuggestion={acceptSuggestion} />
        </View>
        <View style={[styles.section, styles.wing]}>
          <Wing nights={nights} streak={night.streak} courses={courses} />
        </View>
        <Ready now={now} onTonight={() => router.dismissTo('/')} />
      </ScrollView>
      <Press
        accessibilityRole="button"
        accessibilityLabel="Close results"
        onPress={close}
        style={[styles.close, { top: insets.top + space.sm }]}>
        <View style={styles.closeTarget}>
          <X aria-hidden color={colors.text} size={22} />
        </View>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  empty: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.xl, gap: space.xl },
  section: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: space.xl },
  feather: { gap: space.lg, paddingTop: space.xxxl },
  report: { paddingTop: space.xxxl },
  wing: { paddingVertical: space.xxxl },
  close: { position: 'absolute', right: space.lg, borderRadius: 22, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.divider },
  closeTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
