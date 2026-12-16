/** One thing the phone tried to reach, and what happened. */
export type Probe = { id: 'service' | 'expo' | 'internet'; label: string; ok: boolean; ms: number; detail: string };

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;

async function tryOnce(
  fetchFn: Fetch,
  id: Probe['id'],
  label: string,
  url: string,
  accept: (response: Response) => boolean,
  now: () => number,
): Promise<Probe> {
  const started = now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchFn(url, { signal: controller.signal, headers: { 'cache-control': 'no-store' } });
    return { id, label, ok: accept(response), ms: now() - started, detail: `answered ${response.status}` };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return { id, label, ok: false, ms: now() - started, detail: timedOut ? 'no answer in 8 seconds' : 'could not connect' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tries the Talon service, Expo's update server and a neutral website, all from the app's own
 * network stack. Safari can work when an app can't, so this is the check that counts.
 */
export function runConnectionCheck(fetchFn: Fetch, gateway: string, now: () => number = Date.now): Promise<Probe[]> {
  return Promise.all([
    tryOnce(fetchFn, 'service', 'Talon service', `${gateway}/healthz`, (r) => r.status === 200, now),
    tryOnce(fetchFn, 'expo', 'Expo updates', 'https://u.expo.dev/', () => true, now),
    tryOnce(fetchFn, 'internet', 'Internet', 'https://www.apple.com/library/test/success.html', () => true, now),
  ]);
}

/** What to do about the result, in plain words. */
export function verdict(probes: Probe[]): string {
  const ok = (id: Probe['id']) => probes.find((p) => p.id === id)?.ok === true;
  if (ok('service') && !probes.every((p) => p.ok)) {
    return "Talon can reach its service. Expo's update server or the internet test didn't answer, which doesn't stop Talon from working.";
  }
  if (ok('service')) {
    return 'Talon can reach its service from this phone. The problem is somewhere else in the app.';
  }
  if (!ok('internet') && !ok('expo')) {
    return "Talon can't reach the internet. Check Wi-Fi and cellular, and Settings, Talon, Wireless Data.";
  }
  if (ok('expo') || ok('internet')) {
    return "This phone is online, but Talon can't reach its service on this connection. Try cellular or another Wi-Fi, or set the Wi-Fi's DNS to 1.1.1.1.";
  }
  return "Talon can't tell what is wrong. Try cellular and run the check again.";
}
