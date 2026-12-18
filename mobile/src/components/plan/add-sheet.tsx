import { useState } from 'react';

import { SelectField, TextField } from '@/components/fields';
import { Sheet } from '@/components/motion/sheet';
import { Text } from '@/components/text';
import { durationText } from '@/data/night';
import { useStore } from '@/data/store';

import { SheetButton, Stepper } from './block-sheet';
import { MIN_LENGTH, resolveDrop, slotTimes, STEP, timeLabel, type Span } from './timeline-math';

const MAX_LENGTH = 240;

type Props = {
  open: boolean;
  date: string;
  initialAssignment?: string;
  window: Span;
  busy: Span[];
  estimate: (id: string) => number;
  /** The minute to offer first. */
  opening: number;
  onClose: () => void;
};

export function AddSheet({ open, date, initialAssignment = '', window, busy, estimate, opening, onClose }: Props) {
  const { assignments, addBlock } = useStore();
  const openAssignments = assignments.filter((assignment) => assignment.status === 'open');
  const first = openAssignments.some(({ id }) => id === initialAssignment) ? initialAssignment : '';
  const [assignment, setAssignment] = useState(first);
  const [title, setTitle] = useState('');
  const [length, setLength] = useState(() => estimate(first));
  const [start, setStart] = useState(() => {
    const wanted = estimate(first);
    // The nearest gap can be one that has already passed, so look from the opening time on first.
    const ahead = resolveDrop(opening, wanted, { start: opening, end: window.end }, busy);
    return (ahead ?? resolveDrop(opening, wanted, window, busy))?.start ?? opening;
  });
  const [error, setError] = useState('');
  const slot = resolveDrop(start, length, window, busy);

  const move = (direction: 1 | -1) => {
    const desired = (slot?.start ?? start) + direction * 15;
    const next = resolveDrop(desired, length, {
      start: direction > 0 ? Math.max(window.start, desired) : window.start,
      end: direction < 0 ? Math.min(window.end, desired + length) : window.end,
    }, busy);
    if (next) setStart(next.start);
    setError(next ? '' : `There is no room any ${direction > 0 ? 'later' : 'earlier'}.`);
  };
  const resize = (change: number) => {
    setLength((current) => Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, current + change)));
    setError('');
  };

  const save = () => {
    if (!assignment && !title.trim()) {
      setError('Add a title or choose an assignment.');
      return;
    }
    if (!slot) {
      setError('There is no room for this block.');
      return;
    }
    addBlock({
      ...slotTimes(date, slot),
      ...(assignment ? { assignmentId: assignment } : { title: title.trim() }),
    });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add a block">
      <SelectField
        label="Assignment"
        value={assignment}
        onChange={(id) => {
          setAssignment(id);
          setLength(estimate(id));
          setError('');
        }}
        options={[
          { value: '', label: 'Something else' },
          ...openAssignments.map(({ id, title: label }) => ({ value: id, label })),
        ]}
      />
      {!assignment ? <TextField label="Title" defaultValue={title} onChange={setTitle} /> : null}
      <Stepper
        label="Start"
        value={timeLabel(slot?.start ?? start)}
        less="Earlier"
        more="Later"
        active={open}
        onLess={() => move(-1)}
        onMore={() => move(1)}
      />
      <Stepper
        label="Length"
        value={durationText(length)}
        less="Shorter"
        more="Longer"
        active={open}
        onLess={() => resize(-STEP)}
        onMore={() => resize(STEP)}
      />
      {error ? <Text color="error" accessibilityRole="alert">{error}</Text> : null}
      {!slot && !error ? <Text color="error" accessibilityRole="alert">There is no room for this block.</Text> : null}
      <SheetButton label="Add block" onPress={save} primary />
    </Sheet>
  );
}
