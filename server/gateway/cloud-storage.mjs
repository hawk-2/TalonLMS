import { roundOpenHour } from './rounds.mjs';

export const STUDENT_ROUTE = '/api/student-data';

// Bun's Postgres client returns jsonb as text, while older rows may already be objects.
const readJsonb = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

export function studentKey(ref, instance) {
  if (ref?.provider_id === 'blackbaud' && ref.instance_id === instance &&
      ref.kind === 'RESOURCE_KIND_USER' && ref.resource_id) {
    return JSON.stringify([ref.provider_id, instance, ref.resource_id]);
  }
}

export function createStudentStore(sql) {
  let schema;
  function ready() {
    // Serialize initialization across Fly machines, and let a failed connection retry.
    schema ??= sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(826410732)`;
      await tx`
        CREATE TABLE IF NOT EXISTS talon_student_documents (
          student_key text NOT NULL,
          document text NOT NULL,
          data jsonb NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (student_key, document)
        )
      `;
    }).catch((error) => {
      schema = undefined;
      throw error;
    });
    return schema;
  }

  return {
    async read(student, document) {
      await ready();
      const [row] = await sql`
        SELECT data FROM talon_student_documents
        WHERE student_key = ${student} AND document = ${document}
      `;
      return row?.data === undefined ? null : readJsonb(row.data);
    },
    async save(student, document, data, startedAt = new Date()) {
      await ready();
      await sql`
        INSERT INTO talon_student_documents (student_key, document, data, updated_at)
        VALUES (${student}, ${document}, ${JSON.stringify(data)}::jsonb, ${startedAt.toISOString()}::timestamptz)
        ON CONFLICT (student_key, document) DO UPDATE
        SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
        WHERE talon_student_documents.updated_at <= EXCLUDED.updated_at
      `;
    },
  };
}

export function rankingDay(timeZone, now = Temporal.Now.instant()) {
  const today = now.toZonedDateTimeISO(timeZone).startOfDay();
  return {
    day: today.toPlainDate().toString(),
    expiresAt: today.add({ days: 1 }).startOfDay().epochMilliseconds / 1000,
  };
}

// Keep the existing focus file format so the mounted Fly volume can seed Postgres once.
export function postgresFocus(sql, instance) {
  return (loadFile) => {
    let initialized;
    function ready() {
      initialized ??= sql.begin(async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(826410733)`;
        await tx`
          CREATE TABLE IF NOT EXISTS talon_focus_state (
            instance text PRIMARY KEY,
            data jsonb NOT NULL
          )
        `;
        const [existing] = await tx`SELECT 1 FROM talon_focus_state WHERE instance = ${instance}`;
        if (!existing) {
          await tx`INSERT INTO talon_focus_state (instance, data)
                   VALUES (${instance}, ${JSON.stringify(await loadFile())}::jsonb)`;
        }
      }).catch((error) => {
        initialized = undefined;
        throw error;
      });
      return initialized;
    }
    return {
      async read(operation) {
        await ready();
        const [{ data }] = await sql`SELECT data FROM talon_focus_state WHERE instance = ${instance}`;
        return operation(readJsonb(data));
      },
      async mutate(operation) {
        await ready();
        return sql.begin(async (tx) => {
          const [{ data }] = await tx`SELECT data FROM talon_focus_state WHERE instance = ${instance} FOR UPDATE`;
          const current = readJsonb(data);
          const result = operation(current);
          await tx`UPDATE talon_focus_state SET data = ${JSON.stringify(current)}::jsonb WHERE instance = ${instance}`;
          return result;
        });
      },
    };
  };
}

export function redisDailyBoard(redis, { instance, timeZone, clock = Date.now }) {
  return async ({ group, date, round, formulasPending }, revision, compute) => {
    const now = Temporal.Instant.fromEpochMilliseconds(clock());
    const today = now.toZonedDateTimeISO(timeZone).startOfDay();
    let { day, expiresAt } = rankingDay(timeZone, now);
    const empty = { group, date, formulasPending, rows: [] };
    if (round) {
      const early = now.epochMilliseconds < today.with({ hour: 8 }).epochMilliseconds;
      const opensOn = early ? today.subtract({ days: 1 }) : today;
      day = opensOn.toPlainDate().toString();
      if (round !== day || date !== round ||
          now.epochMilliseconds < opensOn.with({ hour: roundOpenHour(day) }).epochMilliseconds) return empty;
      expiresAt = opensOn.add({ days: 1 }).with({ hour: 8 }).epochMilliseconds / 1000;
    } else if (date !== day) {
      return empty;
    }
    const key = `talon:focus:board:v1:${JSON.stringify([instance, timeZone, day, group, round ?? null])}`;
    const cached = await redis.get(key).catch(() => null);
    if (cached) {
      try {
        const entry = JSON.parse(cached);
        if (entry.revision === revision && clock() < expiresAt * 1000) return entry.board;
      } catch {
        // Rebuild an unreadable cache entry from focus sessions.
      }
    }
    const board = compute();
    if (clock() >= expiresAt * 1000) return empty;
    await redis.send('SET', [
      key, JSON.stringify({ revision, board }), 'EXAT', String(expiresAt),
    ]).catch(() => {});
    if (clock() >= expiresAt * 1000) return empty;
    return board;
  };
}
