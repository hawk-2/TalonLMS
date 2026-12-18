// Where each bird flies. Height shows the rating: the leader is at the top, and the space between
// two birds grows with the points between them.

export const COLUMNS = 4;
// Filled in this order, so neighbors in rank spread out across the sky.
const ORDER = [2, 1, 3, 0];

/** Half of the height comes from the rating and half from the place, so a runaway leader can't squash the rest. */
const SHARE = 0.5;

export type Spot = { column: number; top: number };

/**
 * Spots for birds sorted best first. `room` is how far down a bird may start and `size` is the
 * height of a bird with its label. A lower rating never flies higher.
 */
export function formation(ratings: readonly number[], room: number, size: number): Spot[] {
  const best = ratings[0] ?? 0;
  const range = best - (ratings.at(-1) ?? 0);
  const free = Array.from({ length: COLUMNS }, () => 0);
  return ratings.map((rating, i) => {
    const place = ratings.length > 1 ? i / (ratings.length - 1) : 0;
    const points = range > 0 ? (best - rating) / range : 0;
    // A bird with another to come under it leaves space for that one.
    const limit = i + COLUMNS < ratings.length ? Math.max(0, room - size) : room;
    const wanted = Math.min(limit, room * (SHARE * points + (1 - SHARE) * place));
    // The column that has been clear the longest keeps the flock spread across the sky.
    const column = ORDER.reduce((a, b) => (free[b] < free[a] ? b : a));
    const top = Math.min(room, Math.max(wanted, free[column]));
    free[column] = top + size;
    return { column, top };
  });
}
