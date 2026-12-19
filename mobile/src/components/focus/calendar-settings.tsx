import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { FIRM, FADE } from '@/theme/motion';
import { useColors } from '@/theme/use-colors';

import { Text } from '@/components/text';
import { Button } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { space } from '@/theme/tokens';
import { plural } from '@/data/logic';

/**
 * Lets the planner work around the student's calendar. Hidden on builds without calendar
 * support and in the browser, where there is no phone calendar to read.
 */
export function CalendarSettings() {
  const { calendar, setCalendarOn } = useFocus();
  const [busy, setBusy] = useState(false);
  const colors = useColors();
  const reduce = useReducedMotion();
  const position = useSharedValue(calendar.on ? 1 : 0);
  useEffect(() => { position.set(reduce ? withTiming(calendar.on ? 1 : 0, FADE) : withSpring(calendar.on ? 1 : 0, FIRM)); }, [calendar.on, position, reduce]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: position.get() * 20 }] }));
  if (calendar.access === 'unsupported') return null;

  const turn = async (next: boolean) => {
    setBusy(true);
    try {
      await setCalendarOn(next);
    } finally {
      setBusy(false);
    }
  };

  const refused = calendar.access === 'denied';
  const today = calendar.spans.length;

  return (
    <View style={{ gap: space.sm }}><Text variant="heading" accessibilityRole="header">Calendar</Text>
      <Text color="textMuted">
        Talon plans study time around the events in your phone&apos;s calendar, including Google or
        Outlook calendars added to it. Your events stay on this phone.
      </Text>
      <Pressable accessibilityRole="switch" accessibilityLabel="Plan around my calendar" accessibilityState={{ checked: calendar.on, disabled: busy }} disabled={busy} onPress={() => refused && !calendar.on ? void Linking.openSettings() : void turn(!calendar.on)} style={styles.row}>
        <Text style={styles.label}>Use calendar</Text>
        <View style={[styles.track, { backgroundColor: calendar.on ? colors.primary : colors.raised }]}><Animated.View style={[styles.thumb, { backgroundColor: calendar.on ? colors.onPrimary : colors.textMuted }, thumb]} /></View>
      </Pressable>
      {calendar.on ? (
        <>
          <Text>
            On. {today ? `${today} ${plural(today, 'event')} today ${today === 1 ? 'is' : 'are'} kept free.` : 'No events today.'}
          </Text>
          {calendar.error ? <Text color="error">{calendar.error}</Text> : null}

        </>
      ) : refused ? (
        <>
          <Text color="textMuted">
            Calendar access is off for Talon. Turn on Full Access under Talon → Calendars in the Settings app.
          </Text>
          <Button label="Open Settings" outline onPress={() => void Linking.openSettings()} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { minHeight: 52, flexDirection: 'row', alignItems: 'center' }, label: { flex: 1 }, track: { width: 48, height: 28, borderRadius: 14, justifyContent: 'center', padding: 4 }, thumb: { width: 20, height: 20, borderRadius: 10 } });
