/** Pure functions from LMSpec records to the shapes the app renders. */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' };

/** The app renders text only, so markup is removed rather than interpreted. */
const plain = (html) =>
  html
    .replace(/<(br|\/p|\/li|\/div|\/h\d)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|[a-z]+);/gi, (match, name) =>
      name[0] === '#' ? String.fromCodePoint(Number(name.slice(1))) : (ENTITIES[name] ?? match),
    )
    .replace(/\n{2,}/g, '\n');

const textOf = (content) =>
  (content?.blocks ?? [])
    .map((b) => {
      if (b.text) return b.text.format === 'TEXT_FORMAT_HTML' ? plain(b.text.body) : b.text.body;
      return b.link?.title ?? b.link?.url ?? '';
    })
    .filter(Boolean)
    .join('\n')
    .trim();

export const readProgress = (progress) => ({
  PROGRESS_STATUS_NOT_STARTED: 'not-started',
  PROGRESS_STATUS_IN_PROGRESS: 'in-progress',
  PROGRESS_STATUS_COMPLETED: 'completed',
})[progress];

export function assignmentContent(assignment) {
  const blocks = assignment.instructions?.blocks ?? [];
  return {
    instructions: textOf(assignment.instructions) || undefined,
    resources: blocks.flatMap((block) => block.file?.filename ? [block.file.filename] : []),
  };
}

const idOf = (ref) => ref?.resource_id;

/** A protobuf timestamp as a local date and 24-hour time. */
export function localDue(timestamp, timezone) {
  if (!timestamp) return undefined;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(Number(timestamp.seconds) * 1000))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

const BLACKBAUD_CENTER = '/app/student#studentmyday/assignment-center';

/**
 * Where the assignment lives on its platform. Corvus sends no link, so Blackbaud
 * work points at the school's Assignment Center rather than a guessed page.
 */
function pageUrl(record, source) {
  const url = record.metadata.web_url;
  if (url) return url.startsWith('https://') ? url : undefined;
  const school = record.metadata.ref?.instance_id ?? '';
  if (source.id !== 'corvus' || !/^[a-z0-9-]+$/.test(school) || school.includes('fixture')) {
    return undefined;
  }
  return `https://${school}.myschoolapp.com${BLACKBAUD_CENTER}`;
}

export function toSnapshot(raw, source, timezone) {
  // Ids are prefixed so two providers can't collide.
  const scoped = (id) => `${source.id}:${id}`;
  const courses = new Map(raw.sections.map((s) => [idOf(s.metadata.ref), s.title || 'Class']));
  const studentAssignments = new Map(raw.studentAssignments.map((s) => [idOf(s.assignment), s]));
  const returned = new Set(
    raw.submissions
      .filter((s) => s.status === 'SUBMISSION_STATUS_RETURNED')
      .map((s) => idOf(s.assignment)),
  );

  const assignments = raw.assignments.map((a) => {
    const id = idOf(a.metadata.ref);
    const studentAssignment = studentAssignments.get(id);
    const status = returned.has(id)
      ? 'returned'
      : studentAssignment?.progress === 'PROGRESS_STATUS_COMPLETED'
        ? 'submitted'
        : 'open';
    return {
      id: scoped(id),
      title: a.title,
      course: courses.get(idOf(a.section)) ?? 'Class',
      source: source.name,
      status,
      due: localDue(a.due_at, timezone),
      ...assignmentContent(a),
      ...(source.id === 'corvus' && studentAssignment ? {
        progress: readProgress(studentAssignment.progress),
        hasStudentAssignment: Boolean(studentAssignment.metadata?.ref),
      } : {}),
      url: pageUrl(a, source),
    };
  });

  const announcements = raw.announcements.map((n) => ({
    id: scoped(idOf(n.metadata.ref)),
    course: courses.get(idOf(n.section)) ?? 'School',
    text: [n.title, textOf(n.content)].filter(Boolean).join(': '),
    ...(n.published_at
      ? { postedAt: new Date(Number(n.published_at.seconds) * 1000).toISOString() }
      : {}),
  }));

  return { assignments, announcements };
}

/** Rejects other hosts (DNS rebinding) and other web origins. */
export function allowedRequest({ host, origin }) {
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
  if (!local.test(host ?? '')) return false;
  return !origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

const UNIMPLEMENTED = 12;

/** For lists that only add detail: a provider may not offer them at all. */
export async function optional(read) {
  try {
    return await read();
  } catch (error) {
    if (error.code === UNIMPLEMENTED) return [];
    throw error;
  }
}
