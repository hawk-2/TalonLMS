// A class always gets the same color, taken in order from the feather palette.

import { feather } from '../theme/tokens.ts';

/** FNV-1a. Spreads short names such as "English" over the whole palette. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    // 32-bit multiply, done without overflowing a double.
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/**
 * The color for `course`. The classes in `courses`, sorted by name, take the colors in order,
 * so no two share one until there are more classes than colors. A class missing from `courses`
 * gets one from its name.
 */
export function classColor(course: string, courses: readonly string[], colors: readonly string[] = feather): string {
  const sorted = [...new Set(courses)].sort();
  const index = sorted.indexOf(course);
  return colors[(index >= 0 ? index : hash(course)) % colors.length];
}
