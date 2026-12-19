import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { TextField } from '@/components/fields';
import { Sheet } from '@/components/motion/sheet';
import { Text } from '@/components/text';
import { Button, Divider } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { timeLabel } from '@/data/logic';
import { otherPlaces, WEEKDAYS, type Places, type Weekday } from '@/data/travel';
import { palette, space } from '@/theme/tokens';

/** Talon also runs in a browser, where there is no phone to speak of. */
const DEVICE = Platform.OS === 'web' ? 'this browser' : 'this phone';
const MINUTES = Array.from({ length: 37 }, (_, i) => i * 5);
/** When school can end: 11 am to 6 pm. */
const END_TIMES = Array.from({ length: 29 }, (_, i) => 11 * 60 + i * 15);
const DAY_NAMES: Record<Weekday, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' };
const pad = (n: number) => String(n).padStart(2, '0');
const time = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const minutesLabel = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`);
const endLabel = (value: string | null) => (value ? timeLabel(value) : 'No school');

type Opened =
  | { kind: 'home' }
  | { kind: 'school' }
  | /** Which figure to change: the commute, the default, or one place by its key. */
  { kind: 'minutes'; target: 'commute' | 'other' | string; title: string }
  | { kind: 'days' }
  /** One weekday, or all five at once. */
  | { kind: 'time'; day: Weekday | 'all' };

/**
 * "Getting around": home, school and how long trips take, so the planner leaves room to get
 * places. Addresses stay on this phone. Shows without a phone calendar too, so school end
 * still sets when the day's work starts.
 */
export function PlacesSettings() {
  const { places, setPlaces, calendar } = useFocus();
  // What the sheet shows stays put while it slides away, so it doesn't empty on the way down.
  const [sheet, setShown] = useState<Opened | null>(null);
  const [open, setOpen] = useState(false);
  const setSheet = (next: Opened) => { setShown(next); setOpen(true); };
  const typed = useRef('');
  const close = () => setOpen(false);
  const openName = (kind: 'home' | 'school') => {
    // Saving without typing keeps what was there.
    typed.current = places[kind];
    setSheet({ kind });
  };

  const saveName = (field: 'home' | 'school') => {
    setPlaces({ ...places, [field]: typed.current.trim() });
    close();
  };
  const setMinutes = (target: 'commute' | 'other' | string, minutes: number) => {
    if (target === 'commute' || target === 'other') setPlaces({ ...places, [target]: minutes });
    else setPlaces({ ...places, saved: { ...places.saved, [target]: minutes } });
    close();
  };
  const setEnd = (day: Weekday | 'all', value: string | null) => {
    const schoolEnd = { ...places.schoolEnd };
    for (const weekday of day === 'all' ? WEEKDAYS : [day]) schoolEnd[weekday] = value;
    setPlaces({ ...places, schoolEnd });
    // Back to the week, so the other days can be set too.
    setSheet({ kind: 'days' });
  };

  const reading = calendar.on;
  const nearby = reading ? otherPlaces(calendar.week, places) : [];
  const minutesOf = (target: 'commute' | 'other' | string) => (target === 'commute' || target === 'other' ? places[target] : places.saved[target] ?? places.other);

  return (
    <View style={{ gap: space.sm }}><Text variant="heading" accessibilityRole="header">Getting around</Text>
      <Text color="textMuted">Talon leaves time to get where you’re going. Addresses stay on {DEVICE}.</Text>
      <Row label="Home" value={places.home || 'Not set'} onPress={() => openName('home')} />
      <Divider />
      <Row label="School" value={places.school || 'Not set'} onPress={() => openName('school')} />
      <Divider />
      <Row label="Getting to school" value={minutesLabel(places.commute)} onPress={() => setSheet({ kind: 'minutes', target: 'commute', title: 'Getting to school' })} />
      <Divider />
      <Row label="Other places" value={minutesLabel(places.other)} onPress={() => setSheet({ kind: 'minutes', target: 'other', title: 'Other places' })} />
      <Divider />
      <Row label="School ends" value={WEEKDAYS.every((day) => places.schoolEnd[day] === places.schoolEnd.mon) ? endLabel(places.schoolEnd.mon) : 'Varies by day'} onPress={() => setSheet({ kind: 'days' })} />
      {/* A browser has no phone calendar to turn on. */}
      {calendar.access !== 'unsupported' || reading ? <><Divider /><Text variant="item">Places this week</Text></> : null}
      {calendar.access === 'unsupported' && !reading ? null : !reading ? (
        <Text color="textMuted">Turn on your calendar to see the places in your events.</Text>
      ) : nearby.length ? (
        nearby.map((place) => (
          <Row key={place.key} label={place.name} value={minutesLabel(minutesOf(place.key))} onPress={() => setSheet({ kind: 'minutes', target: place.key, title: place.name })} />
        ))
      ) : (
        <Text color="textMuted">No other places in the next 7 days.</Text>
      )}

      <Sheet open={open && sheet?.kind === 'home'} onClose={close} title="Home">
        <TextField label="Home" hint={`A name or address. It never leaves ${DEVICE}.`} defaultValue={places.home} placeholder="12 Oak Street" onChange={(text) => { typed.current = text; }} />
        <Button label="Save" onPress={() => saveName('home')} />
      </Sheet>
      <Sheet open={open && sheet?.kind === 'school'} onClose={close} title="School">
        <TextField label="School" hint={`A name or address. It never leaves ${DEVICE}.`} defaultValue={places.school} placeholder="Lincoln High School" onChange={(text) => { typed.current = text; }} />
        <Button label="Save" onPress={() => saveName('school')} />
      </Sheet>
      <Sheet open={open && sheet?.kind === 'minutes'} onClose={close} title={sheet?.kind === 'minutes' ? sheet.title : ''}>
        {sheet?.kind === 'minutes' ? MINUTES.map((value) => <Row key={value} plain label={minutesLabel(value)} value={minutesOf(sheet.target) === value ? '✓' : undefined} onPress={() => setMinutes(sheet.target, value)} />) : null}
      </Sheet>
      {/* One sheet for the week and the times: an iPhone can't open a sheet while another closes. */}
      <Sheet open={open && (sheet?.kind === 'days' || sheet?.kind === 'time')} onClose={close} title={sheet?.kind !== 'time' ? 'School ends' : sheet.day === 'all' ? 'Every weekday' : DAY_NAMES[sheet.day]}>
        {sheet?.kind === 'days' ? <>
        <Row plain label="Same time every weekday" value={endOf(places, 'all') === undefined ? 'Pick a time' : endLabel(endOf(places, 'all') ?? null)} onPress={() => setSheet({ kind: 'time', day: 'all' })} />
        <Divider />
        {WEEKDAYS.map((day) => <Row key={day} label={DAY_NAMES[day]} value={endLabel(places.schoolEnd[day])} onPress={() => setSheet({ kind: 'time', day })} />)}
        </> : null}
        {sheet?.kind === 'time' ? (
          <>
            <Row plain label="No school" value={endOf(places, sheet.day) === null ? '✓' : undefined} onPress={() => setEnd(sheet.day, null)} />
            {END_TIMES.map((value) => <Row key={value} plain label={timeLabel(time(value))} value={endOf(places, sheet.day) === time(value) ? '✓' : undefined} onPress={() => setEnd(sheet.day, time(value))} />)}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

/** The time a weekday, or all of them together, ends school: null with no school, undefined when they differ. */
function endOf(places: Places, day: Weekday | 'all'): string | null | undefined {
  const times = new Set((day === 'all' ? WEEKDAYS : [day]).map((weekday) => places.schoolEnd[weekday]));
  return times.size === 1 ? [...times][0] : undefined;
}

function Row({ label, value, plain, onPress }: { label: string; value?: string; /** Leaves out the arrow, for a choice in a list. */ plain?: boolean; onPress?: () => void }) {
  const content = (
    <>
      <Text style={styles.label}>{label}</Text>
      {value ? <Text color="textMuted">{value}</Text> : null}
      {onPress && !plain ? <ChevronRight size={18} color={palette.dark.textMuted} /> : null}
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={value && value !== '✓' ? `${label}: ${value}` : label} accessibilityState={{ selected: value === '✓' }} onPress={onPress} style={styles.row}>{content}</Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const styles = StyleSheet.create({ row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md }, label: { flex: 1 } });
