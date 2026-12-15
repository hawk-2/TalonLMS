// Turns LMSpec gRPC from Corvus and Merlin into one JSON snapshot the app can fetch.
// It only reads, listens on loopback, and keeps the adapter tokens out of the app.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

import { AuthorizationError, corvusAuthorization } from './authorization.mjs';
import { allowedRequest, optional, toSnapshot } from './map.mjs';

const PORT = Number(process.env.TALON_GATEWAY_PORT ?? 8787);
const TIMEZONE = process.env.TALON_TIMEZONE ?? 'America/New_York';
// Corvus reads Blackbaud one class at a time, so a full schedule can take a while.
// One budget covers a whole refresh of a source; the app waits a little longer.
const SOURCE_TIMEOUT_MS = 100_000;

const SOURCES = [
  {
    id: 'corvus',
    name: 'Blackbaud',
    address: process.env.CORVUS_ADDRESS ?? '127.0.0.1:50051',
    // Corvus takes the student's own login on every call (an LMSpec authorization package).
    authorization: () => corvusAuthorization(),
    hint: 'Run corvus-login, then refresh.',
  },
  {
    id: 'merlin',
    name: 'Google Classroom',
    address: process.env.MERLIN_ADDRESS ?? '127.0.0.1:50052',
    token: process.env.MERLIN_GRPC_TOKEN,
    hint: 'Check MERLIN_GRPC_TOKEN, or run merlin-login again.',
  },
];

const root = fileURLToPath(new URL('./proto', import.meta.url));
const definition = protoLoader.loadSync(
  ['lmspec/academic/v1/service.proto', 'lmspec/classroom/v1/service.proto'],
  { includeDirs: [root], keepCase: true, longs: String, enums: String, defaults: false, oneofs: true },
);
const { lmspec } = grpc.loadPackageDefinition(definition);

function call(client, method, request, { authorization, token, deadline }) {
  const metadata = new grpc.Metadata();
  // One authorization value per call, as LMSpec requires.
  if (authorization) metadata.set('authorization', authorization);
  else if (token) metadata.set('authorization', `Bearer ${token}`);
  return new Promise((resolve, reject) => {
    client[method](request, metadata, { deadline }, (error, response) =>
      error ? reject(error) : resolve(response),
    );
  });
}

/** Follows page tokens until the list is complete. */
async function listAll(client, method, field, auth, filter = {}) {
  const items = [];
  const seen = new Set();
  let pageToken;
  do {
    const page = { page_size: 100, ...(pageToken ? { page_token: pageToken } : {}) };
    const response = await call(client, method, { ...filter, page }, auth);
    items.push(...(response[field] ?? []));
    pageToken = response.page?.next_page_token;
    if (pageToken && seen.has(pageToken)) throw new Error('The adapter repeated a page.');
    seen.add(pageToken);
  } while (pageToken);
  return items;
}

async function fetchSource(source) {
  const credentials = grpc.credentials.createInsecure();
  const academic = new lmspec.academic.v1.AcademicService(source.address, credentials);
  const classroom = new lmspec.classroom.v1.ClassroomService(source.address, credentials);
  const auth = {
    authorization: source.authorization?.(),
    token: source.token,
    deadline: Date.now() + SOURCE_TIMEOUT_MS,
  };
  const list = (client, method, field, filter) => listAll(client, method, field, auth, filter);

  try {
    const sections = await list(academic, 'ListSections', 'sections');
    // Some providers only list announcements one section at a time.
    const announcements = async () => {
      try {
        return await list(classroom, 'ListAnnouncements', 'announcements');
      } catch (error) {
        if (error.code !== grpc.status.INVALID_ARGUMENT) throw error;
        const each = sections.map((s) =>
          list(classroom, 'ListAnnouncements', 'announcements', { section: s.metadata.ref }),
        );
        return (await Promise.all(each)).flat();
      }
    };
    const [assignments, studentAssignments, submissions, news] = await Promise.all([
      list(classroom, 'ListAssignments', 'assignments'),
      list(classroom, 'ListStudentAssignments', 'student_assignments'),
      optional(() => list(classroom, 'ListSubmissions', 'submissions')),
      optional(announcements),
    ]);
    return toSnapshot(
      { sections, assignments, studentAssignments, submissions, announcements: news },
      source,
      TIMEZONE,
    );
  } finally {
    academic.close();
    classroom.close();
  }
}

// The last good read of each source, kept so a failed refresh doesn't empty the app.
const cache = new Map();

async function snapshot() {
  const results = await Promise.all(
    SOURCES.map(async (source) => {
      try {
        const data = await fetchSource(source);
        cache.set(source.id, { data, syncedAt: new Date().toISOString() });
        return { source, ok: true };
      } catch (error) {
        // Only the status code is logged: messages could quote school records. Our own
        // authorization errors are the exception, because they never quote a credential.
        const label = error instanceof AuthorizationError ? error.message : (grpc.status[error.code] ?? 'error');
        const reason =
          error.code === grpc.status.UNAUTHENTICATED || error.code === grpc.status.PERMISSION_DENIED
            ? 'permission'
            : 'unavailable';
        console.warn(`${source.id}: refresh failed (${label})${reason === 'permission' ? `. ${source.hint}` : ''}`);
        return { source, ok: false, reason };
      }
    }),
  );
  return {
    sources: results.map(({ source, ok, reason }) => ({
      id: source.id,
      name: source.name,
      ok,
      reason,
      syncedAt: cache.get(source.id)?.syncedAt,
    })),
    assignments: SOURCES.flatMap((s) => cache.get(s.id)?.data.assignments ?? []),
    announcements: SOURCES.flatMap((s) => cache.get(s.id)?.data.announcements ?? []),
  };
}

createServer(async (request, response) => {
  const { host, origin } = request.headers;
  const send = (status, body) => {
    response.writeHead(status, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...(origin ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}),
    });
    response.end(JSON.stringify(body));
  };
  if (!allowedRequest({ host, origin })) {
    response.writeHead(403).end();
    return;
  }
  if (request.method !== 'GET' || request.url !== '/api/snapshot') {
    return send(404, { error: 'not found' });
  }
  try {
    send(200, await snapshot());
  } catch {
    send(500, { error: 'gateway error' });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Talon gateway on http://127.0.0.1:${PORT}`);
});
