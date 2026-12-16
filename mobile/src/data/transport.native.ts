import * as SecureStore from 'expo-secure-store';
import { readAdapter, authorization } from '../../lmspec/direct.mjs';
import type { Snapshot, SourceStatus } from './snapshot';

const adapters = [
  {
    id: 'merlin',
    name: 'Google Classroom',
    host: process.env.EXPO_PUBLIC_MERLIN_ADDRESS ?? '127.0.0.1:50052',
  },
  {
    id: 'corvus',
    name: 'Blackbaud',
    host: process.env.EXPO_PUBLIC_CORVUS_ADDRESS ?? '127.0.0.1:50051',
  },
];
const key = (id: string) => 'talon.lmspec.v1.' + id;
export async function clearTokens() {
  await Promise.all(adapters.map((a) => SecureStore.deleteItemAsync(key(a.id))));
}
export async function saveTokens(tokens: string[]) {
  await clearTokens();
  for (const [i, a] of adapters.entries()) {
    const token = tokens[i]?.trim();
    if (token) await SecureStore.setItemAsync(key(a.id), JSON.stringify({ host: a.host, token }));
  }
}

async function read(
  source: (typeof adapters)[number],
): Promise<{ status: SourceStatus; data?: Pick<Snapshot, 'announcements' | 'assignments' | 'materials'> }> {
  const { id, name, host } = source;
  try {
    // Lazy import keeps demo mode available without a native development build.
    const { createChannel } = await import('@xdcobra/react-native-grpc');
    const saved = JSON.parse((await SecureStore.getItemAsync(key(id))) ?? 'null');
    const headers: Record<string, string> = {};
    if (saved?.host === host)
      headers.authorization = authorization(
        id,
        saved.token,
        process.env.EXPO_PUBLIC_CORVUS_INSTANCE,
      );
    const channel = createChannel({
      host,
      insecure: /^127\.0\.0\.1:\d+$/.test(host),
      callDeadlineSeconds: 15,
    });
    try {
      const unary = async (path: string, bytes: Uint8Array) => {
        const { response } = await channel.unaryCall(path, bytes, headers);
        if (!response) throw new Error('Empty gRPC response');
        return response;
      };
      const data = await readAdapter(
        unary,
        { id, name },
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      );
      return { data, status: { id, name, ok: true, syncedAt: new Date().toISOString() } };
    } finally {
      channel.close();
    }
  } catch (error) {
    const code = (error as { code?: number })?.code;
    return {
      status: {
        id,
        name,
        ok: false,
        reason: code === 16 || code === 7 ? 'permission' : 'unavailable',
      },
    };
  }
}
export async function fetchSnapshot(): Promise<Snapshot> {
  const results = await Promise.all(adapters.map(read));
  return {
    sources: results.map((r) => r.status),
    assignments: results.flatMap((r) => r.data?.assignments ?? []),
    announcements: results.flatMap((r) => r.data?.announcements ?? []),
    materials: results.flatMap((r) => r.data?.materials ?? []),
  };
}
export const available = true;

export async function schoolAuthorization(id: 'corvus' | 'merlin') {
  const adapter = adapters.find((a) => a.id === id)!;
  const saved = JSON.parse((await SecureStore.getItemAsync(key(id))) ?? 'null');
  return saved?.host === adapter.host
    ? authorization(id, saved.token, process.env.EXPO_PUBLIC_CORVUS_INSTANCE)
    : '';
}
