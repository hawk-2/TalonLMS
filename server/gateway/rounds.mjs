const DAY = 86_400_000;

export function previousDate(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
}

// Offset follows Date.getTimezoneOffset: minutes behind UTC.
export function roundFinal(round, now, tz) {
  return now >= Date.parse(`${round}T00:00:00Z`) + DAY + 8 * 3_600_000 + tz * 60_000;
}

export function roundOpenHour(round) {
  const day = new Date(`${round}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6 ? 9 : 15;
}
