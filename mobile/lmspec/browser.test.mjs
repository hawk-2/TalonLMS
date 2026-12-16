import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readBrowser } from './browser.mjs';

test('direct gRPC-Web reads the adapter and sends the session token', async (t) => {
  const paths = [];
  const server = createServer((req, res) => {
    paths.push(req.url);
    assert.match(req.headers.authorization, /^LMSpec [A-Za-z0-9_-]+$/);
    assert.match(req.headers['content-type'], /^application\/grpc-web/);
    req.resume();
    const trailers = Buffer.from('grpc-status: 0\r\n');
    res.writeHead(200, { 'content-type': 'application/grpc-web+proto' });
    res.end(Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 128, 0, 0, 0, trailers.length]), trailers]));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const data = await readBrowser(
    { id: 'merlin', name: 'Demo' },
    'http://127.0.0.1:' + server.address().port,
    'demo',
  );
  assert.deepEqual(data, { assignments: [], announcements: [], materials: [] });
  assert.equal(paths.length, 9);
  assert.equal(paths[0], '/lmspec.academic.v1.AcademicService/ListSections');
});
test('remote plaintext is rejected before sending credentials', async () => {
  await assert.rejects(readBrowser({}, 'http://example.org', 'demo'), /HTTPS required/);
});
