import { authorization } from '../../lmspec/direct.mjs';
import { readBrowser } from '../../lmspec/browser.mjs';
import type { Snapshot, SourceStatus } from './snapshot';

const sources = [
  { id: 'merlin', name: 'Google Classroom', endpoint: process.env.EXPO_PUBLIC_MERLIN_WEB_URL },
  { id: 'corvus', name: 'Blackbaud', endpoint: process.env.EXPO_PUBLIC_CORVUS_WEB_URL },
];
export const available = sources.some((s) => s.endpoint);
let tokens: string[] = [];
export async function clearTokens() {
  tokens = [];
}
export async function saveTokens(values: string[]) {
  tokens = values.map((v) => v.trim());
}
export async function fetchSnapshot(): Promise<Snapshot> {
  const results = await Promise.all(
    sources.map(async ({ id, name, endpoint }, i) => {
      if (!endpoint) return;
      const status: SourceStatus = { id, name, ok: false };
      try {
        const data = await readBrowser(
          { id, name, instance: process.env.EXPO_PUBLIC_CORVUS_INSTANCE },
          endpoint,
          tokens[i],
        );
        return { status: { ...status, ok: true, syncedAt: new Date().toISOString() }, data };
      } catch (e) {
        const code = (e as { code?: number })?.code;
        status.reason = code === 16 || code === 7 ? 'permission' : 'unavailable';
        return { status };
      }
    }),
  );
  return {
    sources: results.flatMap((r) => (r ? [r.status] : [])),
    assignments: results.flatMap((r) => r?.data?.assignments ?? []),
    announcements: results.flatMap((r) => r?.data?.announcements ?? []),
    materials: results.flatMap((r) => r?.data?.materials ?? []),
  };
}

export async function schoolAuthorization(id: 'corvus' | 'merlin') {
  return authorization(
    id,
    tokens[sources.findIndex((a) => a.id === id)] ?? '',
    process.env.EXPO_PUBLIC_CORVUS_INSTANCE,
  );
}
