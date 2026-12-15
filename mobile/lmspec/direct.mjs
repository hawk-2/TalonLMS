import { createFileRegistry, fromBinary, fromJson, toBinary, toJson } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { base64Decode, base64Encode } from '@bufbuild/protobuf/wire';
import schema from './schema.generated.mjs';
import { optional, toSnapshot } from './map.mjs';

const registry = createFileRegistry(fromBinary(FileDescriptorSetSchema, base64Decode(schema)));

export async function readAdapter(unary, source, timezone, { workOnly = false } = {}) {
  async function list(method, field, filter = {}) {
    const service =
      method === 'ListSections' ? 'academic.v1.AcademicService' : 'classroom.v1.ClassroomService';
    const path = 'lmspec.' + service;
    const rpc = registry.getService(path).methods.find((m) => m.name === method);
    const rows = [],
      seen = new Set();
    let token;
    do {
      const page = { page_size: 100, ...(token ? { page_token: token } : {}) };
      const request = fromJson(rpc.input, { ...filter, page });
      const bytes = await unary('/' + path + '/' + method, toBinary(rpc.input, request), rpc);
      const data = toJson(rpc.output, fromBinary(rpc.output, bytes), { useProtoFieldName: true });
      rows.push(...(data[field] ?? []));
      token = data.page?.next_page_token;
      if (token && seen.has(token)) throw new Error('Repeated page token');
      seen.add(token);
    } while (token);
    return rows;
  }
  const sections = await list('ListSections', 'sections');
  async function news() {
    try {
      return await list('ListAnnouncements', 'announcements');
    } catch (e) {
      if (e.code !== 3) throw e;
      const all = [];
      for (const section of sections)
        all.push(
          ...(await list('ListAnnouncements', 'announcements', { section: section.metadata.ref })),
        );
      return all;
    }
  }
  const [assignments, studentAssignments, submissions, announcements] = await Promise.all([
    list('ListAssignments', 'assignments'),
    list('ListStudentAssignments', 'student_assignments'),
    optional(() => list('ListSubmissions', 'submissions')),
    workOnly ? [] : optional(news),
  ]);
  return toSnapshot(
    { sections, assignments, studentAssignments, submissions, announcements },
    source,
    timezone,
  );
}

const authSchema = registry.getMessage('lmspec.common.v1.AuthorizationPackage');
export function authorization(id, credential, instance = 'hunterschools', fixture = false) {
  if (!credential) return '';
  if (!['corvus', 'merlin'].includes(id) || !/^[!-~]+$/.test(credential))
    throw new Error('Invalid credential');
  const instanceId = fixture
    ? id + '-fixture'
    : id === 'merlin'
      ? 'classroom.google.com'
      : instance;
  const field = fixture
    ? 'fixtureSubject'
    : id === 'merlin'
      ? 'googleAccessToken'
      : 'blackbaudSession';
  const bytes = toBinary(authSchema, fromJson(authSchema, { instanceId, [field]: credential }));
  const header = 'LMSpec ' + base64Encode(bytes, 'url');
  if (header.length > 6144) throw new Error('Authorization package too large');
  return header;
}
