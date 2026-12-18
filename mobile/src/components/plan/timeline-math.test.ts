import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { clamp, minutesToPoints, pointsToMinutes, resolveDrop, snap, timeLabel, timeValue, nextDate, resolveResize, belongsToEvening, slotTimes, eveningOffset, rangeLabel } from './timeline-math.ts';

test('scale, snapping and bounds', () => {
  assert.equal(minutesToPoints(30, 76), 38);
  assert.equal(pointsToMinutes(38, 76), 30);
  assert.equal(snap(13), 15);
  assert.equal(clamp(4, 5, 10), 5);
  assert.equal(clamp(12, 5, 10), 10);
});
test('nearest free slot, touching edges and no space', () => {
  assert.deepEqual(resolveDrop(60, 30, { start: 0, end: 120 }, [{ start: 50, end: 80 }]), { start: 80, end: 110 });
  assert.deepEqual(resolveDrop(20, 5, { start: 0, end: 40 }, [{ start: 0, end: 20 }]), { start: 20, end: 35 });
  assert.equal(resolveDrop(0, 30, { start: 0, end: 20 }, []), null);
});
test('midnight cannot be crossed', () => {
  assert.deepEqual(resolveDrop(1430, 30, { start: 1400, end: 1500 }, []), { start: 1440, end: 1470 });
  assert.equal(resolveDrop(1435, 30, { start: 1430, end: 1460 }, []), null);
  assert.equal(timeValue(1445), '00:05');
  assert.equal(timeLabel(1440), '12:00 am');
  assert.equal(nextDate('2024-02-29'), '2024-03-01');
});

test('keeps a suggested block’s exact length when snapping its start', () => {
  assert.deepEqual(resolveDrop(913, 42, { start: 900, end: 1020 }, []), { start: 915, end: 957 });
});

test('clamps to the five minute grid, breaks ties earlier, and handles unordered busy spans', () => {
  const window = { start: 3, end: 103 };
  assert.deepEqual(resolveDrop(-30, 15, window, []), { start: 5, end: 20 });
  assert.deepEqual(resolveDrop(200, 15, window, []), { start: 85, end: 100 });
  assert.deepEqual(resolveDrop(40, 15, window, [{ start: 70, end: 90 }, { start: 40, end: 55 }]), { start: 25, end: 40 });
  assert.equal(resolveDrop(40, 15, window, [{ start: 0, end: 95 }]), null);
  assert.equal(resolveDrop(NaN, 15, window, []), null);
});

test('resizing keeps the top anchored and respects other blocks, minimum length and midnight', () => {
  const window = { start: 900, end: 1530 };
  const block = { start: 920, end: 962 };
  assert.deepEqual(resolveResize(block, 7, window, []), { start: 920, end: 967 });
  assert.deepEqual(resolveResize(block, 40, window, [{ start: 970, end: 990 }]), { start: 920, end: 967 });
  assert.deepEqual(resolveResize(block, -40, window, []), { start: 920, end: 935 });
  assert.equal(resolveResize(block, -40, window, [{ start: 930, end: 990 }]), null);
  assert.deepEqual(resolveResize({ start: 1420, end: 1435 }, 15, window, []), { start: 1420, end: 1440 });
});

test('assigns next morning work to the preceding evening and preserves a midnight endpoint', () => {
  assert.ok(belongsToEvening('2026-12-19', '07:59', '2026-12-18'));
  assert.ok(!belongsToEvening('2026-12-19', '08:00', '2026-12-18'));
  assert.ok(!belongsToEvening('2026-12-18', '07:59', '2026-12-18'));
  assert.equal(eveningOffset('2026-12-19', '2026-12-18', '01:25'), 1525);
  assert.deepEqual(slotTimes('2026-12-18', { start: 1425, end: 1440 }), {
    date: '2026-12-18', start: '23:45', end: '00:00',
  });
  assert.deepEqual(slotTimes('2026-12-18', { start: 1440, end: 1455 }), {
    date: '2026-12-19', start: '00:00', end: '00:15',
  });
  assert.equal(rangeLabel({ start: 1425, end: 1440 }), '11:45 pm to 12:00 am');
});
