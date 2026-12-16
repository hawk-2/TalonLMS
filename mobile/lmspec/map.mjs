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

// What the tutor reads of one record. The app keeps the same bounds on what it forwards.
const TEXT_LIMIT = 1500;
const FEEDBACK_LIMIT = 1000;
const DISPLAY_LIMIT = 40;
const MATERIAL_LIMIT = 300;

/** Collapses runs of space and cuts to `limit` characters, ending in an ellipsis when it cut. */
const bounded = (text, limit) => {
  const clean = String(text ?? '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
};

// The direct path reads protobuf JSON, where a timestamp is an RFC 3339 string; fixtures use { seconds }.
const seconds = (timestamp) =>
  typeof timestamp === 'string' ? Math.floor(Date.parse(timestamp) / 1000) || 0 : Number(timestamp?.seconds ?? 0);

/** The record with the latest time; a tie goes to the one listed last. */
const latest = (records, time) =>
  records.reduce((best, next) => (!best || time(next) >= time(best) ? next : best), undefined);

const trim = (value) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100));

/** A grade as a short label: the provider's own, else built from the value it carries. */
function gradeDisplay(grade) {
  const own = grade.display_value?.trim();
  if (own) return bounded(own, DISPLAY_LIMIT);
  if (grade.status === 'GRADE_STATUS_EXEMPT') return 'Exempt';
  const value = grade.value;
  if (!value) return undefined;
  if (value.points) {
    // Protobuf JSON leaves out an earned score of 0.
    const { earned = 0, maximum } = value.points;
    return Number.isFinite(maximum) ? `${trim(earned)}/${trim(maximum)}` : `${trim(earned)} points`;
  }
  if (Number.isFinite(value.percentage)) return `${trim(value.percentage)}%`;
  if (value.textual?.trim()) return bounded(value.textual, DISPLAY_LIMIT);
  if (typeof value.passed === 'boolean') return value.passed ? 'Passed' : 'Not passed';
  return undefined;
}

// A grade the teacher hasn't released isn't the student's to see yet, so it never leaves here.
const HIDDEN_GRADES = new Set(['GRADE_STATUS_PENDING', 'GRADE_STATUS_DRAFT', 'GRADE_STATUS_WITHHELD']);

function gradeOf(grade) {
  if (!grade || HIDDEN_GRADES.has(grade.status)) return undefined;
  const display = gradeDisplay(grade);
  const feedback = bounded(textOf(grade.feedback), FEEDBACK_LIMIT);
  return display || feedback ? { ...(display ? { display } : {}), ...(feedback ? { feedback } : {}) } : undefined;
}

// A draft or a withdrawn attempt isn't something the student handed in.
const NOT_HANDED_IN = new Set(['SUBMISSION_STATUS_DRAFT', 'SUBMISSION_STATUS_WITHDRAWN']);

/** The student's own latest handed-in text for each assignment, by assignment id. */
function submittedTexts(submissions) {
  const by = new Map();
  for (const s of submissions) {
    if (NOT_HANDED_IN.has(s.status) || !textOf(s.content)) continue;
    const id = idOf(s.assignment);
    const time = (x) => seconds(x.submitted_at);
    by.set(id, latest([by.get(id), s].filter(Boolean), time));
  }
  return new Map([...by].map(([id, s]) => [id, bounded(textOf(s.content), TEXT_LIMIT)]));
}

function materialText(material) {
  const blocks = material.content?.blocks ?? [];
  const files = blocks.flatMap((b) => (b.file?.filename ? [b.file.filename] : []));
  const text = blocks
    .flatMap((b) => {
      if (b.text) return [b.text.format === 'TEXT_FORMAT_HTML' ? plain(b.text.body) : b.text.body];
      const title = b.link?.title ?? b.link?.url;
      return title && title !== material.title ? [title] : [];
    })
    .join('\n')
    .trim();
  return bounded([text, files.length ? `Files: ${files.join(', ')}` : ''].filter(Boolean).join('\n'), TEXT_LIMIT);
}

const idOf = (ref) => ref?.resource_id;

const readProgress = (progress) =>
  ({
    PROGRESS_STATUS_NOT_STARTED: 'not-started',
    PROGRESS_STATUS_IN_PROGRESS: 'in-progress',
    PROGRESS_STATUS_COMPLETED: 'completed',
  })[progress];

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
      .formatToParts(new Date(typeof timestamp === "string" ? timestamp : Number(timestamp.seconds) * 1000))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** The topic titles of each class, in the order the provider listed them, without repeats. */
function topicsByClass(raw) {
  const byClass = new Map();
  for (const t of raw.topics ?? []) {
    if (!t.title) continue;
    const id = idOf(t.section);
    byClass.set(id, [...new Set([...(byClass.get(id) ?? []), t.title])]);
  }
  return byClass;
}

/**
 * `matched(classId, assignmentId)` may give a topic title found by title matching, as the
 * gateway's does. An assignment's own topic comes first, then the class's only topic, then a match.
 */
export function toSnapshot(raw, source, timezone, matched) {
  // Ids are prefixed so two providers can't collide.
  const scoped = (id) => `${source.id}:${id}`;
  const courses = new Map(raw.sections.map((s) => [idOf(s.metadata.ref), s.title || 'Class']));
  const studentAssignments = new Map(raw.studentAssignments.map((s) => [idOf(s.assignment), s]));
  const returned = new Set(
    raw.submissions
      .filter((s) => s.status === 'SUBMISSION_STATUS_RETURNED')
      .map((s) => idOf(s.assignment)),
  );
  // Topics, materials and grades only add detail, so a provider may send none of them.
  // A topic id is only unique within its class, so the class is part of the key.
  const inClass = (section, ref) => `${idOf(section)}/${idOf(ref)}`;
  const topics = new Map(
    (raw.topics ?? []).filter((t) => t.title).map((t) => [inClass(t.section, t.metadata?.ref), t.title]),
  );
  const classTopics = topicsByClass(raw);
  const guessed = (a, id) => {
    const own = classTopics.get(idOf(a.section));
    if (own?.length === 1) return own[0];
    const title = matched?.(idOf(a.section), id);
    return typeof title === 'string' && own?.includes(title) ? title : undefined;
  };
  // Grades and handed-in work go only to the student they belong to. When the provider didn't say
  // who is signed in, none are sent: a fixture or a misbehaving adapter could hold other students' rows.
  const mine = (ref) => Boolean(raw.student) && idOf(ref) === raw.student;
  const grades = new Map();
  for (const g of (raw.grades ?? []).filter((g) => mine(g.student))) {
    const id = idOf(g.assignment);
    const grade = gradeOf(g);
    if (!id || !grade) continue;
    const time = (x) => seconds(x.published_at) || seconds(x.graded_at);
    const best = grades.get(id);
    if (!best || time(g) >= time(best.source)) grades.set(id, { source: g, grade });
  }
  const submitted = submittedTexts(raw.submissions.filter((s) => mine(s.author)));

  const assignments = raw.assignments.map((a) => {
    const id = idOf(a.metadata.ref);
    const studentAssignment = studentAssignments.get(id);
    const status = returned.has(id)
      ? 'returned'
      : studentAssignment?.progress === 'PROGRESS_STATUS_COMPLETED'
        ? 'submitted'
        : 'open';
    const topic = (a.topic ? topics.get(inClass(a.section, a.topic)) : undefined) ?? guessed(a, id);
    const grade = grades.get(id)?.grade;
    const work = submitted.get(id);
    return {
      id: scoped(id),
      title: a.title,
      course: courses.get(idOf(a.section)) ?? 'Class',
      source: source.name,
      status,
      due: localDue(a.due_at, timezone),
      instructions: textOf(a.instructions) || undefined,
      // Only Blackbaud lets the student change their own progress.
      ...(source.id === 'corvus' && studentAssignment
        ? {
            progress: readProgress(studentAssignment.progress),
            hasStudentAssignment: Boolean(studentAssignment.metadata?.ref),
          }
        : {}),
      ...(topic ? { topic } : {}),
      ...(grade ? { grade } : {}),
      ...(work ? { submittedText: work } : {}),
    };
  });

  const announcements = raw.announcements.map((n) => ({
    id: scoped(idOf(n.metadata.ref)),
    course: courses.get(idOf(n.section)) ?? 'School',
    text: [n.title, textOf(n.content)].filter(Boolean).join(': '),
  }));

  const materials = (raw.materials ?? [])
    .filter((m) => m.published !== false)
    .flatMap((m) => {
      const text = materialText(m);
      const title = bounded(m.title, 120);
      if (!title && !text) return [];
      const topic = m.topic ? topics.get(inClass(m.section, m.topic)) : undefined;
      return [{
        id: scoped(idOf(m.metadata.ref)),
        course: courses.get(idOf(m.section)) ?? 'Class',
        title: title || 'Material',
        ...(topic ? { topic } : {}),
        ...(text ? { text } : {}),
      }];
    })
    .slice(0, MATERIAL_LIMIT);

  return { assignments, announcements, materials };
}

const UNIMPLEMENTED = 12;

/**
 * For lists that only add detail: a provider may not offer them at all. `also` names other
 * status codes that mean the same here, such as a gradebook the student can't open.
 */
export async function optional(read, also = []) {
  try {
    return await read();
  } catch (error) {
    if (error.code === UNIMPLEMENTED || also.includes(error.code)) return [];
    throw error;
  }
}
