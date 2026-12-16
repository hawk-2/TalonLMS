import { Buffer } from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import grpc from '@grpc/grpc-js';
import loader from '@grpc/proto-loader';
import schema from './schema.generated.mjs';
import { readAdapter } from './direct.mjs';

test('native wire format reads paginated LMSpec over HTTP/2 without a gateway', async (t) => {
  const definitions = loader.loadFileDescriptorSetFromBuffer(
    Buffer.from(schema, 'base64'),
    { keepCase: true },
  );
  const { lmspec } = grpc.loadPackageDefinition(definitions);
  const server = new grpc.Server();
  const pages = [];
  server.addService(lmspec.academic.v1.AcademicService.service, {
    ListSections: (_, cb) => cb(null, {}),
  });
  server.addService(lmspec.classroom.v1.ClassroomService.service, {
    ListAssignments: ({ request }, cb) => {
      pages.push(request.page);
      cb(
        null,
        request.page.page_token
          ? {}
          : {
              assignments: [
                {
                  metadata: { ref: { resource_id: 'a' } },
                  title: 'Energy',
                  due_at: { seconds: 3600 },
                },
              ],
              page: { next_page_token: 'second' },
            },
      );
    },
    ListStudentAssignments: (_, cb) => cb(null, {}),
  });
  const port = await new Promise((resolve, reject) =>
    server.bindAsync(
      '127.0.0.1:0',
      grpc.ServerCredentials.createInsecure(),
      (err, p) => (err ? reject(err) : resolve(p)),
    ),
  );
  const client = new grpc.Client(
    '127.0.0.1:' + port,
    grpc.credentials.createInsecure(),
  );
  t.after(() => {
    client.close();
    server.forceShutdown();
  });
  const unary = (path, bytes) =>
    new Promise((resolve, reject) =>
      client.makeUnaryRequest(
        path,
        (b) => Buffer.from(b),
        (b) => b,
        bytes,
        (err, data) => (err ? reject(err) : resolve(data)),
      ),
    );
  const result = await readAdapter(
    unary,
    { id: 'test', name: 'Fixture' },
    'UTC',
  );
  assert.deepEqual(pages, [
    { page_size: 100 },
    { page_size: 100, page_token: 'second' },
  ]);
  assert.equal(result.assignments[0].title, 'Energy');
  assert.equal(result.assignments[0].due.time, '01:00');
  assert.deepEqual(result.announcements, []);
});

test('topics, materials and grades are read for the signed-in student, and each list is optional', async (t) => {
  const definitions = loader.loadFileDescriptorSetFromBuffer(Buffer.from(schema, 'base64'), { keepCase: true });
  const { lmspec } = grpc.loadPackageDefinition(definitions);
  const ref = (id) => ({ resource_id: id });
  const meta = (id) => ({ ref: ref(id) });
  const failWith = (code) => (_, cb) => cb({ code, message: 'no' });
  const serve = async (handlers) => {
    const server = new grpc.Server();
    server.addService(lmspec.academic.v1.AcademicService.service, {
      ListSections: (_, cb) => cb(null, { sections: [{ metadata: meta('s'), title: 'Physics' }] }),
      GetCurrentUser: handlers.me,
    });
    server.addService(lmspec.classroom.v1.ClassroomService.service, {
      ListAssignments: (_, cb) =>
        cb(null, { assignments: [{ metadata: meta('a'), section: ref('s'), title: 'Lab', topic: ref('t') }] }),
      ListStudentAssignments: (_, cb) => cb(null, {}),
      ListTopics: handlers.topics,
      ListMaterials: handlers.materials,
    });
    server.addService(lmspec.assessment.v1.AssessmentService.service, { ListGrades: handlers.grades });
    const port = await new Promise((resolve, reject) =>
      server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (e, p) => (e ? reject(e) : resolve(p))),
    );
    const client = new grpc.Client('127.0.0.1:' + port, grpc.credentials.createInsecure());
    t.after(() => {
      client.close();
      server.forceShutdown();
    });
    const unary = (path, bytes) =>
      new Promise((resolve, reject) =>
        client.makeUnaryRequest(path, (b) => Buffer.from(b), (b) => b, bytes, (e, d) => (e ? reject(e) : resolve(d))),
      );
    return readAdapter(unary, { id: 'corvus', name: 'Blackbaud' }, 'UTC');
  };

  const full = await serve({
    me: (_, cb) => cb(null, { user: { metadata: meta('me') } }),
    topics: (_, cb) => cb(null, { topics: [{ metadata: meta('t'), section: ref('s'), title: 'Energy' }] }),
    materials: (_, cb) =>
      cb(null, { materials: [{ metadata: meta('m'), section: ref('s'), title: 'Reading', topic: ref('t') }] }),
    grades: (_, cb) =>
      cb(null, {
        grades: [
          { student: ref('me'), assignment: ref('a'), status: 'GRADE_STATUS_PUBLISHED', display_value: 'A', graded_at: { seconds: 5 } },
          { student: ref('other'), assignment: ref('a'), status: 'GRADE_STATUS_PUBLISHED', display_value: 'F', graded_at: { seconds: 9 } },
        ],
      }),
  });
  assert.equal(full.assignments[0].topic, 'Energy');
  assert.deepEqual(full.assignments[0].grade, { display: 'A' });
  assert.deepEqual(full.materials, [
    { id: 'corvus:m', course: 'Physics', title: 'Reading', topic: 'Energy' },
  ]);

  // None of the extra lists is required: unimplemented or refused ones are empty, and the read still works.
  const bare = await serve({
    me: failWith(grpc.status.UNIMPLEMENTED),
    topics: failWith(grpc.status.UNIMPLEMENTED),
    materials: failWith(grpc.status.PERMISSION_DENIED),
    grades: failWith(grpc.status.PERMISSION_DENIED),
  });
  assert.equal(bare.assignments[0].title, 'Lab');
  assert.equal(bare.assignments[0].topic, undefined);
  assert.equal(bare.assignments[0].grade, undefined);
  assert.deepEqual(bare.materials, []);
});
