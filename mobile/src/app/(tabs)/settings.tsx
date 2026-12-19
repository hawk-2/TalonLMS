import { router } from 'expo-router';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppUpdates } from '@/components/app-updates';
import { ConnectionCheck } from '@/components/connection-check';
import { CalendarSettings } from '@/components/focus/calendar-settings';
import { PlacesSettings } from '@/components/focus/places-settings';
import { FocusSettings } from '@/components/focus/focus-settings';
import { ForgetBrowserSession } from '@/components/forget-browser';
import { Sheet } from '@/components/motion/sheet';
import { syncLabel } from '@/components/data-states';
import { Text } from '@/components/text';
import { Button, Divider, Page } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { courses, plural } from '@/data/logic';
import { useStore } from '@/data/store';
import { palette, space } from '@/theme/tokens';

const times = Array.from({ length: 23 }, (_, i) => {
  const minutes = (21 * 60 + i * 30) % (24 * 60);
  const hour = Math.floor(minutes / 60);
  return { value: `${String(hour).padStart(2, '0')}:${minutes % 60 ? '30' : '00'}`, label: `${hour % 12 || 12}${minutes % 60 ? ':30' : ''} ${hour < 12 ? 'am' : 'pm'}` };
});

export default function SettingsScreen() {
  const store = useStore();
  const { bedtime, setBedtime, displayName } = useFocus();
  const { sources, lastUsername } = store;
  // The store says so once a silent re-sign-in couldn't fix it. Until that lands, fall back to the saved sign-in.
  const signInNeeded = (store as { signInNeeded?: boolean }).signInNeeded ?? !store.account.blackbaud;
  const refreshFailed = sources.some((source) => !source.ok);
  const classes = courses(store.assignments);
  const [signingOut, setSigningOut] = useState(false);
  const [sheet, setSheet] = useState<'you' | 'classes' | 'planning' | 'signout' | null>(null);
  return (
    <Page heading={<Text variant="hero" accessibilityRole="header">Settings</Text>}>
      <View style={styles.groups}>
      <View style={styles.group}><Text variant="heading" accessibilityRole="header">You</Text>
        <Row label="Display name" value={displayName} onPress={() => setSheet('you')} />
        <Divider />
        <Row label="Plan until" value={times.find((time) => time.value === bedtime)?.label ?? bedtime} onPress={() => setSheet('planning')} />
      </View>
      <CalendarSettings />
      <PlacesSettings />
      <View style={styles.group}><Text variant="heading" accessibilityRole="header">School</Text>
        <Row label="Blackbaud username" value={lastUsername || 'Your account'} />
        {signInNeeded ? <Text color="error" accessibilityRole="alert">Blackbaud needs you to sign in again.</Text> : null}
        {signInNeeded ? <Row label="Sign in again" onPress={() => lastUsername ? router.push({ pathname: '/sign-in', params: { username: lastUsername } }) : router.push('/connect')} /> : null}
        <Divider />
        <Row label="Classes" value={refreshFailed ? 'Refresh needed' : String(classes.length)} onPress={() => setSheet('classes')} />
        <Divider />
        <Row label="Sign out" warn onPress={() => setSheet('signout')} />
      </View>
      <ConnectionCheck />
      <AppUpdates />
      </View>
      <Sheet open={sheet === 'you'} onClose={() => setSheet(null)} title="You"><FocusSettings /></Sheet>
      <Sheet open={sheet === 'planning'} onClose={() => setSheet(null)} title="Plan until">
        {times.map((time) => <Row key={time.value} plain label={time.label} value={time.value === bedtime ? '✓' : undefined} onPress={() => { setBedtime(time.value); setSheet(null); }} />)}
      </Sheet>
      <Sheet open={sheet === 'signout'} onClose={() => setSheet(null)} title="Sign out?">
        <Text color="textMuted">Sign out of Blackbaud on this phone?</Text>
        <Button label="Sign out" disabled={signingOut} onPress={() => { setSheet(null); setSigningOut(true); }} />
        <Button label="Cancel" outline onPress={() => setSheet(null)} />
      </Sheet>
      {signingOut ? <ForgetBrowserSession onDone={() => { store.disconnect(); router.replace('/connect'); }} /> : null}
      <Sheet open={sheet === 'classes'} onClose={() => setSheet(null)} title="Classes and sources">
        {classes.length ? classes.map((c) => <View key={c.name} style={styles.source}><Text variant="item">{c.name}</Text><Text variant="meta" color="textMuted">{c.sources.join(' and ')}, {c.count} {plural(c.count, 'assignment')}</Text></View>) : <Text color="textMuted">No classes have been read yet.</Text>}
        <Divider />
        {sources.length ? sources.map((s) => <View key={s.id} style={styles.source}><Text variant="item">{s.name}</Text><Text variant="meta" color={s.ok ? 'textMuted' : 'error'}>{s.ok ? `Synced ${syncLabel(s.syncedAt)}` : s.reason === 'permission' ? `Permission required. Cached work stays visible from ${syncLabel(s.syncedAt)}.` : `Could not refresh. Last successful sync: ${syncLabel(s.syncedAt)}.`}</Text></View>) : <Text color="textMuted">Nothing has been read yet.</Text>}
        {refreshFailed ? <Text variant="meta" color="textMuted">A failed refresh does not mean schoolwork is completed or missing.</Text> : null}
        <Button label="Refresh" outline onPress={store.refresh} />
      </Sheet>
    </Page>
  );
}

function Row({ label, value, warn, plain, onPress }: { label: string; value?: string; warn?: boolean; /** Leaves out the arrow, for a choice in a list. */ plain?: boolean; onPress?: () => void }) {
  const content = <><Text color={warn ? 'ember' : 'text'} style={styles.label}>{label}</Text>{value ? <Text color="textMuted">{value}</Text> : null}{onPress && !plain && !warn ? <ChevronRight size={18} color={palette.dark.textMuted} /> : null}</>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}: ${value}` : label} onPress={onPress} style={styles.row}>{content}</Pressable> : <View style={styles.row}>{content}</View>;
}
const styles = StyleSheet.create({ groups: { gap: space.xxxl }, group: { gap: space.sm }, row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md }, label: { flex: 1 }, source: { gap: space.xs } });
