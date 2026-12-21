export function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(':').map(Number);
  // A block never runs past midnight.
  const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function minutesBetween(start: string, end: string) {
  const [h1, m1] = start.split(':').map(Number);
  const [h2, m2] = end.split(':').map(Number);
  return (h2 - h1) * 60 + m2 - m1;
}
