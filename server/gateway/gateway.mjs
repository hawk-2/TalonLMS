import { readiness } from './readiness.mjs';
// Turns LMSpec gRPC from Corvus and Merlin into one JSON snapshot the app can fetch.
// It only reads and keeps the adapters' credentials out of the app.
//
// Local (default): listens on loopback and uses the login saved on this computer.
// Hosted (TALON_TEAM_TOKEN set): every call needs the team token, each person's own
// Blackbaud session arrives in a header, and cloud backups are scoped to the verified student.
import { fileURLToPath } from 'node:url';

import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

import { AuthorizationError, authorizationHeader, corvusAuthorization } from './authorization.mjs';
import { createStudentStore, postgresFocus, redisDailyBoard, studentKey } from './cloud-storage.mjs';
import { createAi } from './ai.mjs';
import { createFocus, openFocusStore } from './focus.mjs';
import { createFocusAi } from './focus-ai.mjs';
import { createGrpcProxy, LMSPEC_PATH } from './grpc-proxy.mjs';
import { createHandler } from './handler.mjs';
import { createGatewayServer } from './http-server.mjs';
import { assignmentCapabilities, assignmentOperation } from './assignment-operations.mjs';
import { optional, topicGaps, toSnapshot } from './map.mjs';
import { cachePath, createTopicMatcher } from './topic-match.mjs';

// One team code, or several separated by commas while a new code replaces an old one.
const TEAM_TOKENS = (process.env.TALON_TEAM_TOKEN ?? '')
  .split(',')
  .map((code) => code.trim())
  .filter(Boolean);
const TEAM_TOKEN = TEAM_TOKENS.length ? TEAM_TOKENS : undefined;
const HOSTED = Boolean(TEAM_TOKEN);
if (HOSTED && TEAM_TOKENS.some((code) => code.length < 24)) {
  console.error('Each TALON_TEAM_TOKEN code must be at least 24 characters.');
  process.exit(1);
}
const PORT = Number(process.env.TALON_GATEWAY_PORT ?? 8787);
const HOST = process.env.TALON_GATEWAY_HOST ?? (HOSTED ? '0.0.0.0' : '127.0.0.1');
const WEB_ORIGINS = (process.env.TALON_GATEWAY_WEB_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
const TIMEZONE = process.env.TALON_TIMEZONE ?? 'America/New_York';
// Must equal the school Corvus is configured for; the app never chooses it.
const BLACKBAUD_INSTANCE = process.env.CORVUS_INSTANCE_ID ?? 'hunterschools';
const SIGNIN_URL = `http://${process.env.CORVUS_SIGNIN_ADDRESS ?? '127.0.0.1:50061'}`;
// Corvus reads Blackbaud a few classes at a time, so a full schedule can take a while.
// One budget covers a whole refresh of a source; the app waits a little longer.
const SOURCE_TIMEOUT_MS = 100_000;
const sql = HOSTED && process.env.DATABASE_URL
  ? new Bun.SQL(process.env.DATABASE_URL, { connectionTimeout: 5 })
  : undefined;
const studentStore = sql && createStudentStore(sql);
const dailyBoard = HOSTED && process.env.REDIS_URL
  ? redisDailyBoard(new Bun.RedisClient(process.env.REDIS_URL, { connectionTimeout: 5000 }), {
      instance: BLACKBAUD_INSTANCE, timeZone: TIMEZONE,
    })
  : undefined;

const SOURCES = [
  {
    id: 'corvus',
    name: 'Blackbaud',
    address: process.env.CORVUS_ADDRESS ?? '127.0.0.1:50051',
    // Hosted: only for a request that brings its own session. Local: the saved login.
    enabled: (context) => !HOSTED || Boolean(context.blackbaudSession),
    // Corvus takes the student's own login on every call (an LMSpec authorization package).
    authorization: (context) =>
      HOSTED
        ? authorizationHeader({ instanceId: BLACKBAUD_INSTANCE, blackbaudSession: context.blackbaudSession })
        : corvusAuthorization(),
    hint: 'Sign in to Blackbaud again.',
  },
  {
    id: 'merlin',
    name: 'Google Classroom',
    address: process.env.MERLIN_ADDRESS ?? '127.0.0.1:50052',
    // Hosted Google sign-in isn't built yet, so hosted mode doesn't read Merlin.
    enabled: () => !HOSTED,
    token: process.env.MERLIN_GRPC_TOKEN,
    hint: 'Check MERLIN_GRPC_TOKEN, or run merlin-login again.',
  },
];

const root = fileURLToPath(new URL('./proto', import.meta.url));
const definition = protoLoader.loadSync(
  [
    'lmspec/academic/v1/service.proto',
    'lmspec/assessment/v1/service.proto',
    'lmspec/classroom/v1/service.proto',
    'lmspec/files/v1/service.proto',
    'lmspec/provider/v1/service.proto',
  ],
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

async function currentStudent(blackbaudSession) {
  const source = SOURCES[0];
  const academic = new lmspec.academic.v1.AcademicService(source.address, grpc.credentials.createInsecure());
  try {
    const { user } = await call(academic, 'GetCurrentUser', {}, {
      authorization: source.authorization({ blackbaudSession }),
      deadline: Date.now() + 15_000,
    });
    return studentKey(user?.metadata?.ref, BLACKBAUD_INSTANCE);
  } catch (error) {
    if ([grpc.status.UNAUTHENTICATED, grpc.status.PERMISSION_DENIED].includes(error.code)) return undefined;
    throw error;
  } finally {
    academic.close();
  }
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

async function fetchSource(source, context) {
  const startedAt = new Date();
  const credentials = grpc.credentials.createInsecure();
  const academic = new lmspec.academic.v1.AcademicService(source.address, credentials);
  const classroom = new lmspec.classroom.v1.ClassroomService(source.address, credentials);
  const assessment = new lmspec.assessment.v1.AssessmentService(source.address, credentials);
  const provider = new lmspec.provider.v1.ProviderService(source.address, credentials);
  const auth = {
    authorization: source.authorization?.(context),
    token: source.token,
    deadline: Date.now() + SOURCE_TIMEOUT_MS,
  };
  const list = (client, method, field, filter) => listAll(client, method, field, auth, filter);

  try {
    // Everything starts at once. Only a provider that lists by section has to wait for the sections.
    const sectionList = list(academic, 'ListSections', 'sections');
    // Some providers only list a kind of record one section at a time.
    const bySection = async (client, method, field) => {
      try {
        return await list(client, method, field);
      } catch (error) {
        if (error.code !== grpc.status.INVALID_ARGUMENT) throw error;
        const each = (await sectionList).map((s) => list(client, method, field, { section: s.metadata.ref }));
        return (await Promise.all(each)).flat();
      }
    };
    // Topics, materials and grades add detail for the tutor. A gradebook the student can't
    // open is not a reason to lose the rest, so a refusal counts as an empty list.
    const extra = (client, method, field) =>
      optional(() => bySection(client, method, field), [grpc.status.PERMISSION_DENIED]);
    const [sections, capabilities, assignments, studentAssignments, submissions, news, topics, materials, grades, me] = await Promise.all([
      sectionList,
      source.id === 'corvus' && HOSTED
        ? assignmentCapabilities((method, request) => call(provider, method, request, auth))
        : undefined,
      list(classroom, 'ListAssignments', 'assignments'),
      list(classroom, 'ListStudentAssignments', 'student_assignments'),
      optional(() => list(classroom, 'ListSubmissions', 'submissions')),
      optional(() => bySection(classroom, 'ListAnnouncements', 'announcements')),
      extra(classroom, 'ListTopics', 'topics'),
      extra(classroom, 'ListMaterials', 'materials'),
      extra(assessment, 'ListGrades', 'grades'),
      // Who is signed in, so grades and handed-in work can be limited to that student.
      // A failure here only means grades and handed-in work are left out, never a failed refresh.
      call(academic, 'GetCurrentUser', {}, auth).catch(() => undefined),
    ]);
    const raw = { sections, assignments, studentAssignments, submissions, announcements: news, topics, materials, grades, student: me?.user?.metadata?.ref?.resource_id };
    // Corvus never files assignments under a topic. Matches already made are used now; new ones
    // are worked out in the background and show up on a later refresh.
    topicMatcher.schedule(source.id, topicGaps(raw));
    const data = {
      ...toSnapshot(raw, source, TIMEZONE, (classId, assignmentId) => topicMatcher.lookup(source.id, classId, assignmentId)),
      capabilities,
    };
    const student = source.id === 'corvus' && studentKey(me?.user?.metadata?.ref, BLACKBAUD_INSTANCE);
    if (studentStore && student) {
      try {
        await studentStore.save(student, 'assignments', data, startedAt);
      } catch {
        console.warn('Postgres assignment backup failed.');
      }
    }
    return data;
  } finally {
    academic.close();
    classroom.close();
    assessment.close();
    provider.close();
  }
}

// Local mode keeps the last good read of each source, so a failed refresh doesn't empty the
// app. Hosted refreshes use a request-scoped cache.
const localCache = new Map();

async function snapshot(context) {
  const store = HOSTED ? new Map() : localCache;
  const active = SOURCES.filter((source) => source.enabled(context));
  const results = await Promise.all(
    active.map(async (source) => {
      try {
        const data = await fetchSource(source, context);
        store.set(source.id, { data, syncedAt: new Date().toISOString() });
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
      syncedAt: store.get(source.id)?.syncedAt,
      capabilities: store.get(source.id)?.data.capabilities,
    })),
    assignments: active.flatMap((s) => store.get(s.id)?.data.assignments ?? []),
    announcements: active.flatMap((s) => store.get(s.id)?.data.announcements ?? []),
    materials: active.flatMap((s) => store.get(s.id)?.data.materials ?? []),
  };
}

async function blackbaudAssignment(input, session) {
  const source = SOURCES[0];
  const credentials = grpc.credentials.createInsecure();
  const classroom = new lmspec.classroom.v1.ClassroomService(source.address, credentials);
  const provider = new lmspec.provider.v1.ProviderService(source.address, credentials);
  try {
    const auth = { authorization: source.authorization({ blackbaudSession: session }), deadline: Date.now() + SOURCE_TIMEOUT_MS };
    return await assignmentOperation({
      ...input,
      instance: BLACKBAUD_INSTANCE,
      provider: (method, request) => call(provider, method, request, auth),
      call: (method, request) => call(classroom, method, request, auth),
    });
  } catch (error) {
    if ([grpc.status.UNAUTHENTICATED, grpc.status.PERMISSION_DENIED].includes(error.code)) {
      return { status: 403, body: { error: 'Blackbaud denied access to this assignment.' } };
    }
    if (error.code === grpc.status.NOT_FOUND) {
      return { status: 404, body: { error: 'Blackbaud could not find this assignment.' } };
    }
    return { status: 502, body: { error: 'Blackbaud did not complete the request. Refresh to check the current data.' } };
  } finally {
    classroom.close();
    provider.close();
  }
}

/** Hands on one attached file. Corvus stops at 12 MB. */
async function blackbaudFile(id, session) {
  const source = SOURCES[0];
  const files = new lmspec.files.v1.FileService(source.address, grpc.credentials.createInsecure());
  try {
    const metadata = new grpc.Metadata();
    metadata.set('authorization', source.authorization({ blackbaudSession: session }));
    const ref = { provider_id: 'blackbaud', instance_id: BLACKBAUD_INSTANCE, kind: 'RESOURCE_KIND_FILE', resource_id: id };
    const chunks = [];
    for await (const message of files.DownloadFile({ ref }, metadata, { deadline: Date.now() + 60_000 })) {
      if (message.chunk) chunks.push(message.chunk.data);
    }
    return { status: 200, bytes: Buffer.concat(chunks) };
  } catch (error) {
    if ([grpc.status.UNAUTHENTICATED, grpc.status.PERMISSION_DENIED].includes(error.code)) {
      return { status: 403, body: { error: 'Blackbaud denied access to this file.' } };
    }
    if (error.code === grpc.status.NOT_FOUND) return { status: 404, body: { error: 'Blackbaud could not find this file.' } };
    // Only the code is logged. A file that can't be passed on is told apart from an outage.
    console.warn(`corvus: file failed (${grpc.status[error.code] ?? 'error'})`);
    return error.code === grpc.status.DATA_LOSS || error.code === grpc.status.INVALID_ARGUMENT
      ? { status: 422, body: { error: 'This file cannot be read.' } }
      : { status: 502, body: { error: 'Blackbaud did not send the file.' } };
  } finally {
    files.close();
  }
}

/** Passes a sign-in step to the Corvus sign-in service. Only its status and JSON come back. */
async function signIn(step, body) {
  const upstream = await fetch(`${SIGNIN_URL}/signin/${step}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await upstream.text();
  if (![200, 400, 401, 502].includes(upstream.status)) {
    return { status: 502, text: JSON.stringify({ error: 'The sign-in service is unavailable.' }) };
  }
  return { status: upstream.status, text };
}

// The study helper and the focus routes share one provider setup.
const model = {
  apiKey: process.env.OPENROUTER_API_KEY || undefined,
  model: process.env.TALON_AI_MODEL,
  denyDataCollection: process.env.TALON_AI_ALLOW_DATA_COLLECTION !== 'true',
};
const ai = createAi(model);
// Matches unfiled assignments to their class's topics: a few cheap calls, remembered on disk.
const topicMatcher = createTopicMatcher({ ...model, path: cachePath() });
const focus = createFocus({
  store: openFocusStore(process.env.TALON_FOCUS_DATA ?? 'focus-data.json', {
    database: sql && postgresFocus(sql, BLACKBAUD_INSTANCE),
    dailyBoard,
  }),
  ai: createFocusAi(model),
});

// One line per request: method, a fixed route name, status and time. No address, header, body or user.
const log = ({ method, route, status, ms }) => console.log(`req ${method} ${route} ${status} ${ms}ms`);

const ready = readiness([SOURCES[0].address, new URL(SIGNIN_URL).host]);
const handle = createHandler({ ready, teamToken: TEAM_TOKEN, webOrigins: WEB_ORIGINS, snapshot, signIn, assignment: blackbaudAssignment, file: blackbaudFile, ai, focus, studentStore, currentStudent, log });
const proxy = HOSTED ? createGrpcProxy({ address: SOURCES[0].address, instance: BLACKBAUD_INSTANCE, teamToken: TEAM_TOKEN, webOrigins: WEB_ORIGINS }) : undefined;
// Lets everyone in without a team code. Each student's own sign-in is still checked.
const OPEN = process.env.TALON_OPEN_ACCESS === 'true';
createGatewayServer((request, response) => {
  if (OPEN && HOSTED) request.headers.authorization = `Bearer ${TEAM_TOKENS[0]}`;
  if (proxy && LMSPEC_PATH.test(request.url ?? '')) return proxy(request, response);
  return handle(request, response);
}, process.env.TALON_GATEWAY_HTTP2 === 'true').listen(PORT, HOST, () => {
  console.log(`Talon gateway on http://${HOST}:${PORT} (${HOSTED ? 'hosted' : 'local'})`);
});
