export const DAILY_ALLOWANCE = 30;
export function localDate(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function allowanceLeft(unlocks = [], now = Date.now()) {
  const today = localDate(now);
  const used = unlocks.filter(x => Number.isFinite(x.startedAt) && x.startedAt <= now && localDate(x.startedAt) === today && Number.isFinite(x.minutes) && x.minutes > 0).reduce((sum, x) => sum + x.minutes, 0);
  return Math.max(0, DAILY_ALLOWANCE - used);
}
