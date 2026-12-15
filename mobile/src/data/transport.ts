import type { Snapshot } from './snapshot';
const GATEWAY = process.env.EXPO_PUBLIC_TALON_GATEWAY ?? 'http://127.0.0.1:8787';
export async function fetchSnapshot(): Promise<Snapshot> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${GATEWAY}/api/snapshot`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Gateway answered ${response.status}`);
    return (await response.json()) as Snapshot;
  } finally {
    clearTimeout(timer);
  }
}

export async function clearTokens() {}
export async function saveTokens(_tokens: string[]) {}
