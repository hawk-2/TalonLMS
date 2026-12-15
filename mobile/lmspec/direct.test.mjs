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
