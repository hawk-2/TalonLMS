import { useState } from 'react';
import { Linking } from 'react-native';

import { Text } from '@/components/text';
import { Button, Card } from '@/components/ui';
import { useFocus } from '@/data/focus-store';
import { plural } from '@/data/logic';

/**
 * Lets the planner work around the student's calendar. Hidden on builds without calendar
 * support and in the browser, where there is no phone calendar to read.
 */
export function CalendarSettings() {
  const { calendar, setCalendarOn } = useFocus();
  const [busy, setBusy] = useState(false);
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
    <Card title="Calendar">
      <Text color="textMuted">
        Talon plans study time around the events in your phone&apos;s calendar, including Google or
        Outlook calendars added to it. Your events stay on this phone.
      </Text>
      {calendar.on ? (
        <>
          <Text>
            On. {today ? `${today} ${plural(today, 'event')} today ${today === 1 ? 'is' : 'are'} kept free.` : 'No events today.'}
          </Text>
          {calendar.error ? <Text color="error">{calendar.error}</Text> : null}
          <Button label="Stop using my calendar" outline disabled={busy} onPress={() => void turn(false)} />
        </>
      ) : refused ? (
        <>
          <Text color="textMuted">
            Calendar access is off for Talon. Turn on Full Access under Talon → Calendars in the Settings app.
          </Text>
          <Button label="Open Settings" outline onPress={() => void Linking.openSettings()} />
        </>
      ) : (
        <Button label="Plan around my calendar" disabled={busy} onPress={() => void turn(true)} />
      )}
    </Card>
  );
}
