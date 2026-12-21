import { getPool, isDatabaseConfigured } from "./db";
import { isMissingRelationError } from "./performanceStore";
import {
  dayKeyForTimeZone,
  selectDailyExercises,
  type GymAttemptRecord,
  type GymExercise,
  type GymLanguage,
  type GymResponseMode,
  type GymSource,
} from "./gym";
import { GYM_SEED_EXERCISES } from "./gymSeed";

export const GYM_STORAGE_NOT_READY_ERROR =
  "Gym storage is not ready. Run database migrations.";

interface GymExerciseRow {
  id: string;
  version: number | string;
  title: string;
  kind: string;
  difficulty: string;
  topic: string;
  prompt: string;
  code: string | null;
  language: string | null;
  response_mode: string;
  options: unknown;
  correct_option: number | string | null;
  accepted_answers: string[] | null;
  hints: unknown;
  explanation: string;
  estimated_seconds: number | string;
  active: boolean;
}

interface GymAttemptRow {
  exercise_id: string;
  correct: boolean;
  hints_used: number | string;
  elapsed_seconds: number | string;
  source: string;
  day_key: string;
  created_at: Date | string;
}

const EXERCISE_COLUMNS = `id, version, title, kind, difficulty, topic, prompt, code,
  language, response_mode, options, correct_option, accepted_answers, hints,
  explanation, estimated_seconds, active`;

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function gymExerciseFromRow(row: GymExerciseRow): GymExercise | null {
  const kind = row.kind;
  const difficulty = row.difficulty;
  const responseMode = row.response_mode;
  if (
    kind !== "debug" &&
    kind !== "predict" &&
    kind !== "complexity" &&
    kind !== "edge" &&
    kind !== "fix"
  ) {
    return null;
  }
  if (
    difficulty !== "beginner" &&
    difficulty !== "easy" &&
    difficulty !== "medium" &&
    difficulty !== "hard" &&
    difficulty !== "elite"
  ) {
    return null;
  }
  if (responseMode !== "choice" && responseMode !== "text") {
    return null;
  }
  const languageRaw = row.language;
  const language: GymLanguage | null =
    languageRaw === "python" || languageRaw === "cpp" || languageRaw === "js" || languageRaw === "text"
      ? languageRaw
      : null;
  return {
    id: String(row.id),
    version: Math.max(1, Number(row.version) || 1),
    title: String(row.title),
    kind,
    difficulty,
    topic: String(row.topic),
    prompt: String(row.prompt),
    code: row.code ?? null,
    language,
    responseMode: responseMode as GymResponseMode,
    options: toStringArray(row.options),
    correctOption:
      row.correct_option === null || row.correct_option === undefined
        ? null
        : Number(row.correct_option),
    acceptedAnswers: Array.isArray(row.accepted_answers)
      ? row.accepted_answers.filter((item): item is string => typeof item === "string")
      : [],
    hints: toStringArray(row.hints),
    explanation: String(row.explanation),
    estimatedSeconds: Math.max(15, Math.min(1800, Number(row.estimated_seconds) || 90)),
    active: Boolean(row.active),
  };
}

function mapGymAttemptRow(row: GymAttemptRow): GymAttemptRecord {
  return {
    exerciseId: String(row.exercise_id),
    correct: Boolean(row.correct),
    hintsUsed: Math.max(0, Number(row.hints_used) || 0),
    elapsedSeconds: Math.max(0, Number(row.elapsed_seconds) || 0),
    source: (row.source === "daily" ? "daily" : "practice") as GymSource,
    dayKey: String(row.day_key),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}

let seedPromise: Promise<void> | null = null;

/** Idempotently upserts the owned seed library. Never deletes rows. */
export async function ensureGymSeeded(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!seedPromise) {
    seedPromise = (async () => {
      const client = await getPool().connect();
      try {
        await client.query("BEGIN");
        for (const exercise of GYM_SEED_EXERCISES) {
          await client.query(
            `INSERT INTO gym_exercises
               (id, version, title, kind, difficulty, topic, prompt, code, language,
                response_mode, options, correct_option, accepted_answers, hints,
                explanation, estimated_seconds, active, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14::jsonb, $15, $16, $17, NOW())
             ON CONFLICT (id) DO UPDATE SET
               version = EXCLUDED.version,
               title = EXCLUDED.title,
               kind = EXCLUDED.kind,
               difficulty = EXCLUDED.difficulty,
               topic = EXCLUDED.topic,
               prompt = EXCLUDED.prompt,
               code = EXCLUDED.code,
               language = EXCLUDED.language,
               response_mode = EXCLUDED.response_mode,
               options = EXCLUDED.options,
               correct_option = EXCLUDED.correct_option,
               accepted_answers = EXCLUDED.accepted_answers,
               hints = EXCLUDED.hints,
               explanation = EXCLUDED.explanation,
               estimated_seconds = EXCLUDED.estimated_seconds,
               active = EXCLUDED.active,
               updated_at = NOW()`,
            [
              exercise.id,
              exercise.version,
              exercise.title,
              exercise.kind,
              exercise.difficulty,
              exercise.topic,
              exercise.prompt,
              exercise.code,
              exercise.language,
              exercise.responseMode,
              JSON.stringify(exercise.options),
              exercise.correctOption,
              exercise.acceptedAnswers,
              JSON.stringify(exercise.hints),
              exercise.explanation,
              exercise.estimatedSeconds,
              exercise.active,
            ]
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        seedPromise = null;
        throw error;
      } finally {
        client.release();
      }
    })();
  }
  return seedPromise;
}

export async function loadGymExercises(
  options: { includeInactive?: boolean } = {}
): Promise<GymExercise[]> {
  await ensureGymSeeded();
  const result = await getPool().query<GymExerciseRow>(
    `SELECT ${EXERCISE_COLUMNS}
       FROM gym_exercises
      ${options.includeInactive ? "" : "WHERE active = TRUE"}
      ORDER BY id ASC`
  );
  return result.rows
    .map(gymExerciseFromRow)
    .filter((exercise): exercise is GymExercise => exercise !== null);
}

export async function loadGymExerciseById(id: string): Promise<GymExercise | null> {
  await ensureGymSeeded();
  const result = await getPool().query<GymExerciseRow>(
    `SELECT ${EXERCISE_COLUMNS} FROM gym_exercises WHERE id = $1 LIMIT 1`,
    [id]
  );
  const row = result.rows[0];
  return row ? gymExerciseFromRow(row) : null;
}

export async function loadGymExercisesByIds(ids: readonly string[]): Promise<GymExercise[]> {
  if (ids.length === 0) return [];
  await ensureGymSeeded();
  const result = await getPool().query<GymExerciseRow>(
    `SELECT ${EXERCISE_COLUMNS} FROM gym_exercises WHERE id = ANY($1::text[])`,
    [ids]
  );
  const byId = new Map(
    result.rows
      .map(gymExerciseFromRow)
      .filter((exercise): exercise is GymExercise => exercise !== null)
      .map((exercise) => [exercise.id, exercise])
  );
  return ids.flatMap((id) => {
    const exercise = byId.get(id);
    return exercise ? [exercise] : [];
  });
}

/**
 * Returns the frozen Daily Radar exercise ids for `dayKey`. The first caller
 * creates the set from the active library; later callers reuse it so content
 * edits cannot change history or invalidate receipts.
 */
export async function getOrCreateDailySet(dayKey: string): Promise<string[]> {
  await ensureGymSeeded();
  const pool = getPool();
  const existing = await pool.query<{ exercise_ids: string[] }>(
    "SELECT exercise_ids FROM gym_daily_sets WHERE day_key = $1",
    [dayKey]
  );
  if (existing.rows[0]) return existing.rows[0].exercise_ids ?? [];

  const exercises = await loadGymExercises();
  const ids = selectDailyExercises(exercises, dayKey).map((exercise) => exercise.id);
  if (ids.length === 0) return [];

  await pool.query(
    `INSERT INTO gym_daily_sets (day_key, exercise_ids)
     VALUES ($1, $2)
     ON CONFLICT (day_key) DO NOTHING`,
    [dayKey, ids]
  );
  const saved = await pool.query<{ exercise_ids: string[] }>(
    "SELECT exercise_ids FROM gym_daily_sets WHERE day_key = $1",
    [dayKey]
  );
  return saved.rows[0]?.exercise_ids ?? ids;
}

export interface FrozenDailySet {
  dayKey: string;
  ids: string[];
  exercises: GymExercise[];
}

export async function getFrozenDailySet(dayKey: string): Promise<FrozenDailySet> {
  const ids = await getOrCreateDailySet(dayKey);
  const exercises = await loadGymExercisesByIds(ids);
  return { dayKey, ids: exercises.map((exercise) => exercise.id), exercises };
}

export interface GymAttemptInsert {
  userId: string;
  exerciseId: string;
  correct: boolean;
  response: string;
  hintsUsed: number;
  elapsedSeconds: number;
  source: GymSource;
  dayKey: string;
  timeZone: string;
}

export async function saveGymAttempt(input: GymAttemptInsert): Promise<void> {
  await getPool().query(
    `INSERT INTO gym_attempts
       (user_id, exercise_id, correct, response, hints_used, elapsed_seconds,
        source, day_key, time_zone)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      input.userId,
      input.exerciseId,
      input.correct,
      input.response.slice(0, 2000),
      input.hintsUsed,
      input.elapsedSeconds,
      input.source,
      input.dayKey,
      input.timeZone,
    ]
  );
}

export async function loadGymAttemptsForUser(
  userId: string,
  limit = 20000
): Promise<GymAttemptRecord[]> {
  const result = await getPool().query<GymAttemptRow>(
    `SELECT exercise_id, correct, hints_used, elapsed_seconds, source, day_key, created_at
       FROM gym_attempts
      WHERE user_id = $1
      ORDER BY created_at ASC, id ASC
      LIMIT $2`,
    [userId, Math.max(1, Math.min(50000, Math.trunc(limit)))]
  );
  return result.rows.map(mapGymAttemptRow);
}

export async function loadGymAttemptsForDay(
  userId: string,
  dayKey: string
): Promise<GymAttemptRecord[]> {
  const result = await getPool().query<GymAttemptRow>(
    `SELECT exercise_id, correct, hints_used, elapsed_seconds, source, day_key, created_at
       FROM gym_attempts
      WHERE user_id = $1 AND day_key = $2
      ORDER BY created_at ASC, id ASC`,
    [userId, dayKey]
  );
  return result.rows.map(mapGymAttemptRow);
}

export { isMissingRelationError };

export async function loadGymSnapshotForUser(
  userId: string,
  timeZone: string,
  now: number = Date.now()
) {
  const dayKey = dayKeyForTimeZone(timeZone, now);
  await ensureGymSeeded();
  const [exercises, daily, attempts, dayAttempts] = await Promise.all([
    loadGymExercises(),
    getFrozenDailySet(dayKey),
    loadGymAttemptsForUser(userId),
    loadGymAttemptsForDay(userId, dayKey),
  ]);
  return { dayKey, exercises, daily, attempts, dayAttempts };
}
