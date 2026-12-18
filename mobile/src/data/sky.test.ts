import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SKY_KEYS, SKY_STOPS, SUNRISE_MINUTE, SUNSET_MINUTE, skyAt, veilFor, wrapMinute } from './sky.ts';

const HEX = /^#[0-9a-f]{6}$/;

test('every stop is a sky with hex colors, and asking for its minute gives it back', () => {
  assert.equal(SKY_STOPS.length, SKY_KEYS.length);
  let last = -1;
  for (const stop of SKY_STOPS) {
    assert.ok(stop.minute > last, 'stops are in order');
    last = stop.minute;
    for (const color of [stop.sky.top, stop.sky.middle, stop.sky.bottom]) assert.match(color, HEX);
    assert.deepEqual(skyAt(stop.minute), stop.sky);
  }
});

test('minutes wrap around midnight', () => {
  assert.equal(wrapMinute(-10), 1430);
  assert.equal(wrapMinute(1450), 10);
  assert.equal(wrapMinute(1440), 0);
  assert.deepEqual(skyAt(-1440 * 3 + 777), skyAt(777));
  // Just before and just after midnight are nearly the same sky.
  assert.notEqual(skyAt(0).top, skyAt(60).top);
});

type Rgb = [number, number, number];

test('colors change in a straight line between two keyframes', () => {
  const hex = ([r, g, b]: Rgb) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const blend = (from: Rgb, to: Rgb, share: number): Rgb => [
    Math.round(from[0] + (to[0] - from[0]) * share),
    Math.round(from[1] + (to[1] - from[1]) * share),
    Math.round(from[2] + (to[2] - from[2]) * share),
  ];
  // 6:50 am to 8:00 am is 70 minutes.
  const early = SKY_KEYS[2];
  const late = SKY_KEYS[3];
  const third = skyAt(early.minute + 15);
  assert.equal(third.top, hex(blend(early.top, late.top, 15 / 70)));
  assert.equal(third.bottom, hex(blend(early.bottom, late.bottom, 15 / 70)));
  const twoThirds = skyAt(early.minute + 30);
  assert.equal(twoThirds.top, hex(blend(early.top, late.top, 30 / 70)));
  assert.notEqual(twoThirds.top, third.top);
});

test('the middle band sits between the top and the bottom', () => {
  const { top, middle, bottom } = skyAt(17 * 60);
  const channel = (color: string, at: number) => parseInt(color.slice(1 + at * 2, 3 + at * 2), 16);
  for (let i = 0; i < 3; i += 1) {
    const t = channel(top, i);
    const b = channel(bottom, i);
    const expected = Math.round(t + (b - t) * 0.38);
    assert.equal(channel(middle, i), expected);
  }
});

test('noon is the same clear blue as 3 pm', () => {
  const noon = skyAt(12 * 60);
  const three = skyAt(15 * 60);
  assert.equal(noon.top, three.top);
  assert.equal(noon.middle, three.middle);
  assert.equal(noon.bottom, three.bottom);
  assert.equal(noon.night, 0);
  assert.ok(noon.sun !== null && noon.sun > 0.99);
});

test('the sun is up from 7:15 am to 4:30 pm and the moon the rest of the day', () => {
  assert.equal(skyAt(SUNRISE_MINUTE).sun, null);
  assert.equal(skyAt(SUNSET_MINUTE).sun, null);
  assert.notEqual(skyAt(SUNRISE_MINUTE + 1).sun, null);
  assert.notEqual(skyAt(SUNSET_MINUTE - 1).sun, null);

  assert.equal(skyAt(SUNRISE_MINUTE).moon, 0);
  // The moon is highest in the middle of the dark, a little before midnight.
  assert.ok(skyAt(23 * 60 + 52).moon !== null && (skyAt(23 * 60 + 52).moon as number) > 0.99);
  assert.equal(skyAt(SUNSET_MINUTE).moon, 0);
  assert.equal(skyAt(12 * 60).moon, null);
  assert.equal(skyAt(23 * 60).sun, null);
});

test('stars are out at night and gone by day', () => {
  assert.equal(skyAt(3 * 60).night, 1);
  assert.equal(skyAt(12 * 60).night, 0);
  assert.equal(skyAt(15 * 60).night, 0);
  const dawn = skyAt(SUNRISE_MINUTE - 30).night;
  const dusk = skyAt(SUNSET_MINUTE + 30).night;
  assert.equal(skyAt(SUNSET_MINUTE - 30).night, 0);
  assert.ok(dawn > 0 && dawn < 1);
  assert.ok(dusk > 0 && dusk < 1);
});

test('the mockup colors are preserved at their local keyframes', () => {
  const keys = [
    [60, '#070d20', '#142242'], [340, '#182a54', '#8e7082'],
    [410, '#5e8cba', '#ffbe82'], [480, '#8ebedc', '#ffe4b8'],
    [900, '#689ccc', '#d6e2e4'], [985, '#426296', '#f8ba74'],
    [1030, '#223260', '#e2764a'], [1100, '#0f1a38', '#5c4262'],
    [1230, '#080f24', '#1c2e54'],
  ] as const;
  for (const [minute, top, bottom] of keys) {
    assert.equal(skyAt(minute).top, top);
    assert.equal(skyAt(minute).bottom, bottom);
  }
});

test('the veil is strongest by day, gone at night and never jumps', () => {
  assert.equal(veilFor(22 * 60), 0);
  assert.ok(veilFor(9 * 60) >= 0.45 && veilFor(9 * 60) <= 0.6);
  for (let minute = 0; minute < 1440; minute += 1) {
    assert.ok(Math.abs(veilFor(minute + 1) - veilFor(minute)) < 0.035, `minute ${minute}`);
  }
});
