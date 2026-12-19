import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, RefreshControl, StyleSheet, View } from 'react-native';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import { usePullRefresh } from '@/components/use-pull-refresh';
import { useColors } from '@/theme/use-colors';
import { Press } from '@/components/motion/press';
import { Text } from '@/components/text';
import { Button, Card, Page, SubNav, TextLink } from '@/components/ui';
import { AccountError, updateAssignmentProgress } from '@/data/account';
import { classColor } from '@/data/class-colors';
import { useFocus } from '@/data/focus-store';
import { dateHeading, dueLabel, timeRange } from '@/data/logic';
import { GATEWAY, useStore } from '@/data/store';
import type { Assignment, AssignmentProgress } from '@/data/types';
import { palette, space } from '@/theme/tokens';

const progressLabels: Record<AssignmentProgress, string> = { 'not-started': 'Not started', 'in-progress': 'In progress', completed: 'Completed' };
const progressOptions = (Object.keys(progressLabels) as AssignmentProgress[]).map((value) => ({ value, label: progressLabels[value] }));
export default function AssignmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refreshing, pull } = usePullRefresh();
  const colors = useColors();
  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={colors.primary} />;
  const { assignments, blocks, today, markSeen, courses } = useStore();
  const { startFocus, error } = useFocus();
  const [expanded, setExpanded] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [long, setLong] = useState(false);
  useFocusEffect(useCallback(() => () => { if (id) markSeen([id]); }, [id, markSeen]));
  const item = assignments.find((a) => a.id === id);
  const mine = blocks.filter((b) => b.assignmentId === id).sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
  const back = (
    <Press accessibilityRole="button" accessibilityLabel="Back to classes" onPress={() => router.dismissTo('/classroom')} style={styles.back}>
      <ChevronLeft size={24} color={palette.dark.text} />
    </Press>
  );
  if (!item) {
    return (
      <Page refreshControl={refreshControl} heading={<>{back}<Text variant="title" accessibilityRole="header">That assignment isn’t here</Text></>}>
        <Text color="textMuted">It may have been removed from Blackbaud.</Text>
      </Page>
    );
  }
  const heading = (
    <>
      {back}
      <View style={styles.course}>
        <View style={[styles.chip, { backgroundColor: classColor(item.course, courses) }]} />
        <Text variant="label">{item.course}</Text>
      </View>
      <Text variant="title" accessibilityRole="header">{item.title}</Text>
      <Text>{item.due ? `Due ${dueLabel(item.due, today).replace('Today', 'today')}` : 'No due date'}</Text>
    </>
  );
  return <Page refreshControl={refreshControl} heading={heading}><View style={styles.content}>
    {item.status === 'open' ? <Button label="Start focusing" full onPress={() => { if (startFocus(item)) router.push('/focus'); }} /> : null}
    {error ? <Text color="error" accessibilityRole="alert">{error}</Text> : null}
    {item.url ? <Button label={`Open in ${item.source}`} outline full onPress={() => { if (item.url) { setLinkError(false); void Linking.openURL(item.url).catch(() => setLinkError(true)); } }} /> : null}
    {linkError ? <Text color="error" accessibilityRole="alert">Couldn&apos;t open {item.source}. Check your connection and try again.</Text> : null}
    <Progress item={item} />
    <View style={styles.section}><Text variant="heading" accessibilityRole="header">Instructions</Text><Text numberOfLines={expanded ? undefined : 10}>{item.instructions ?? 'No instructions were provided.'}</Text>{!long && item.instructions ? <Text accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden style={styles.measure} onTextLayout={(event) => { if (event.nativeEvent.lines.length > 10) setLong(true); }}>{item.instructions}</Text> : null}{long || expanded ? <Press accessibilityRole="button" accessibilityLabel={expanded ? 'Show less' : 'Read all'} onPress={() => setExpanded(!expanded)} style={styles.read}><Text variant="label" color="primary">{expanded ? 'Show less' : 'Read all'}</Text></Press> : null}</View>
    {item.resources?.length ? <View style={styles.section}><Text variant="heading" accessibilityRole="header">Resources</Text>{item.resources.map((name, index) => <Text key={`${name}-${index}`}>{name}</Text>)}</View> : null}
    {item.status === 'returned' && item.grade ? <Card title="Grade and feedback">{item.grade.display ? <Text variant="heading">{item.grade.display}</Text> : null}{item.grade.feedback ? <Text>{item.grade.feedback}</Text> : null}</Card> : null}
    <View style={styles.section}><Text variant="heading" accessibilityRole="header">Study time</Text>{mine.length ? mine.map((b) => <Text key={b.id} color="textMuted">{b.date === today ? 'Today' : dateHeading(b.date)}, {timeRange(b.start, b.end)}</Text>) : <Text color="textMuted">You haven’t picked a time.</Text>}<Button label="Put it on the plan" outline onPress={() => router.push({ pathname: '/planner/new', params: { assignment: item.id, date: mine[0]?.date ?? item.due?.date ?? today } })} /><TextLink label="View in planner" onPress={() => router.navigate({ pathname: '/planner', params: { date: mine[0]?.date ?? item.due?.date ?? today, view: 'week' } })} /></View>
  </View></Page>;
}
function Progress({ item }: { item: Assignment }) {
  const { account, capabilities, setProgress } = useStore();
  const [choice, setChoice] = useState<AssignmentProgress>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const current = item.progress;
  if (!current) return null;
  const canChange = capabilities.updateProgress === true && Boolean(account.blackbaud) && item.id.startsWith('corvus:') && item.hasStudentAssignment === true;
  const save = async (next: AssignmentProgress) => {
    if (saving || next === current) return;
    setChoice(next); setSaving(true); setMessage('Saving…');
    try { const result = await updateAssignmentProgress(fetch, GATEWAY, account, item.id, next, current); setProgress(item.id, result.progress); setChoice(undefined); setMessage('Saved'); }
    catch (caught) { setChoice(undefined); setMessage(caught instanceof AccountError ? caught.message : 'Could not save your progress.'); }
    finally { setSaving(false); }
  };
  return <View style={styles.section}><Text variant="heading" accessibilityRole="header">Your progress</Text>{canChange ? <View pointerEvents={saving ? 'none' : 'auto'}><SubNav value={choice ?? current} onChange={(value) => void save(value)} options={progressOptions} /></View> : <Text>{progressLabels[current]}</Text>}{message ? <Text variant="meta" color={message === 'Saved' || saving ? 'textMuted' : 'error'} accessibilityLiveRegion="polite">{message}</Text> : null}</View>;
}
const styles = StyleSheet.create({ content: { gap: space.xl }, course: { flexDirection: 'row', alignItems: 'center', gap: space.sm }, chip: { width: 12, height: 12, borderRadius: 3 }, back: { alignSelf: 'flex-start', minWidth: 44, minHeight: 44, justifyContent: 'center' }, section: { gap: space.sm }, measure: { position: 'absolute', opacity: 0, left: 0, right: 0 }, read: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' } });
