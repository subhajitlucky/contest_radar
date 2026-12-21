import { getPool } from "./db";
import {
  ARENA_CODE_MAX_PENDING_PER_CONTEST,
  type ArenaCodeLanguage,
  type ArenaCodeProblem,
  type ArenaCodeSubmissionStatus,
  type ArenaCodeSubmissionView,
  type ArenaCodeVerdict,
  type ArenaProblemTest,
} from "./arenaCode";
import { ARENA_CODE_SEED } from "./arenaCodeSeed";
import { arenaStatusFor } from "./arena";
import { isGymDifficulty, type GymDifficulty } from "./gym";
import { isMissingRelationError } from "./gymStore";

export const ARENA_CODE_STORAGE_NOT_READY_ERROR =
  "Code judge storage is not ready. Run database migrations.";

interface ArenaProblemRow {
  id: string;
  version: number | string;
  title: string;
  difficulty: string;
  topic: string;
  statement: string;
  input_format: string;
  output_format: string;
  constraints: string;
  time_limit_ms: number | string;
  memory_limit_mb: number | string;
  starter_code: unknown;
  active: boolean;
}

interface ArenaProblemTestRow {
  id?: string | number;
  problem_id: string;
  position: number | string;
  input: string;
  expected_output: string;
  is_sample: boolean;
}

interface ArenaCodeSubmissionRow {
  id: string | number;
  problem_id: string;
  language: string;
  status: string;
  verdict: string | null;
  passed_tests: number | string;
  total_tests: number | string;
  runtime_ms: number | string | null;
  message: string | null;
  created_at: Date | string;
  judged_at: Date | string | null;
}

const PROBLEM_COLUMNS = `id, version, title, difficulty, topic, statement,
  input_format, output_format, constraints, time_limit_ms, memory_limit_mb,
  starter_code, active`;

function iso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function starterCodeObject(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const output: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "string") output[key] = entry;
  }
  return output;
}

function mapProblemRow(row: ArenaProblemRow): ArenaCodeProblem | null {
  if (!isGymDifficulty(row.difficulty)) return null;
  return {
    id: String(row.id),
    title: String(row.title),
    version: Math.max(1, Number(row.version) || 1),
    difficulty: row.difficulty as GymDifficulty,
    topic: String(row.topic),
    statement: String(row.statement),
    inputFormat: String(row.input_format),
    outputFormat: String(row.output_format),
    constraints: String(row.constraints ?? ""),
    timeLimitMs: Math.max(500, Math.min(10_000, Number(row.time_limit_ms) || 2000)),
    memoryLimitMb: Math.max(64, Math.min(1024, Number(row.memory_limit_mb) || 256)),
    starterCode: starterCodeObject(row.starter_code),
    active: Boolean(row.active),
  };
}

function mapTestRow(row: ArenaProblemTestRow): ArenaProblemTest {
  return {
    id: row.id,
    problemId: String(row.problem_id),
    position: Math.max(0, Number(row.position) || 0),
    input: String(row.input),
    expectedOutput: String(row.expected_output),
    isSample: Boolean(row.is_sample),
  };
}

function mapCodeSubmissionRow(row: ArenaCodeSubmissionRow): ArenaCodeSubmissionView {
  return {
    id: String(row.id),
    problemId: String(row.problem_id),
    language: (row.language === "cpp" || row.language === "javascript"
      ? row.language
      : "python") as ArenaCodeLanguage,
    status: (row.status === "queued" || row.status === "judging"
      ? row.status
      : "completed") as ArenaCodeSubmissionStatus,
    verdict: (row.verdict ?? null) as ArenaCodeVerdict | null,
    passedTests: Math.max(0, Number(row.passed_tests) || 0),
    totalTests: Math.max(0, Number(row.total_tests) || 0),
    runtimeMs:
      row.runtime_ms === null || row.runtime_ms === undefined
        ? null
        : Math.max(0, Number(row.runtime_ms) || 0),
    message: row.message ? String(row.message) : null,
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
    judgedAt: iso(row.judged_at),
  };
}

let seedPromise: Promise<void> | null = null;

export async function ensureArenaCodeSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      const client = await getPool().connect();
      try {
        await client.query("BEGIN");
        for (const entry of ARENA_CODE_SEED) {
          const problem = entry.problem;
          await client.query(
            `INSERT INTO arena_problems
               (id, version, title, difficulty, topic, statement, input_format,
                output_format, constraints, time_limit_ms, memory_limit_mb,
                starter_code, active, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, NOW())
             ON CONFLICT (id) DO UPDATE SET
               version = EXCLUDED.version,
               title = EXCLUDED.title,
               difficulty = EXCLUDED.difficulty,
               topic = EXCLUDED.topic,
               statement = EXCLUDED.statement,
               input_format = EXCLUDED.input_format,
               output_format = EXCLUDED.output_format,
               constraints = EXCLUDED.constraints,
               time_limit_ms = EXCLUDED.time_limit_ms,
               memory_limit_mb = EXCLUDED.memory_limit_mb,
               starter_code = EXCLUDED.starter_code,
               active = EXCLUDED.active,
               updated_at = NOW()`,
            [
              problem.id,
              problem.version,
              problem.title,
              problem.difficulty,
              problem.topic,
              problem.statement,
              problem.inputFormat,
              problem.outputFormat,
              problem.constraints,
              problem.timeLimitMs,
              problem.memoryLimitMb,
              JSON.stringify(problem.starterCode),
              problem.active,
            ]
          );
          for (const [position, test] of entry.tests.entries()) {
            await client.query(
              `INSERT INTO arena_problem_tests
                 (problem_id, position, input, expected_output, is_sample)
               VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (problem_id, position) DO UPDATE SET
                 input = EXCLUDED.input,
                 expected_output = EXCLUDED.expected_output,
                 is_sample = EXCLUDED.is_sample`,
              [problem.id, position, test.input, test.output, test.isSample]
            );
          }
          await client.query(
            "DELETE FROM arena_problem_tests WHERE problem_id = $1 AND position >= $2",
            [problem.id, entry.tests.length]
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

export async function loadArenaCodeProblems(
  options: { includeInactive?: boolean } = {}
): Promise<ArenaCodeProblem[]> {
  await ensureArenaCodeSeeded();
  const result = await getPool().query<ArenaProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM arena_problems
      ${options.includeInactive ? "" : "WHERE active = TRUE"}
      ORDER BY id ASC`
  );
  return result.rows
    .map(mapProblemRow)
    .filter((problem): problem is ArenaCodeProblem => problem !== null);
}

export async function loadArenaCodeProblemById(id: string): Promise<ArenaCodeProblem | null> {
  await ensureArenaCodeSeeded();
  const result = await getPool().query<ArenaProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM arena_problems WHERE id = $1 LIMIT 1`,
    [id]
  );
  const row = result.rows[0];
  return row ? mapProblemRow(row) : null;
}

export async function loadArenaCodeProblemByIds(ids: readonly string[]): Promise<ArenaCodeProblem[]> {
  if (ids.length === 0) return [];
  await ensureArenaCodeSeeded();
  const result = await getPool().query<ArenaProblemRow>(
    `SELECT ${PROBLEM_COLUMNS} FROM arena_problems WHERE id = ANY($1::text[])`,
    [ids]
  );
  const byId = new Map(
    result.rows
      .map(mapProblemRow)
      .filter((problem): problem is ArenaCodeProblem => problem !== null)
      .map((problem) => [problem.id, problem])
  );
  return ids.flatMap((id) => {
    const problem = byId.get(id);
    return problem ? [problem] : [];
  });
}

export async function loadArenaCodeProblemTests(
  problemId: string,
  includeHidden = true
): Promise<ArenaProblemTest[]> {
  const result = await getPool().query<ArenaProblemTestRow>(
    `SELECT id::text, problem_id, position, input, expected_output, is_sample
       FROM arena_problem_tests
      WHERE problem_id = $1
        ${includeHidden ? "" : "AND is_sample = TRUE"}
      ORDER BY position ASC`,
    [problemId]
  );
  return result.rows.map(mapTestRow);
}

export async function loadArenaContestProblemMeta(
  contestId: string
): Promise<Array<{ problemId: string; position: number; points: number }>> {
  const result = await getPool().query<{
    problem_id: string;
    position: number | string;
    points: number | string;
  }>(
    `SELECT problem_id, position, points
       FROM arena_contest_problems
      WHERE contest_id = $1
      ORDER BY position ASC, problem_id ASC`,
    [contestId]
  );
  return result.rows.map((row, index) => ({
    problemId: String(row.problem_id),
    position: Number.isFinite(Number(row.position)) ? Number(row.position) : index,
    points: Number(row.points) || 0,
  }));
}

export async function loadArenaProblemSamples(
  problemIds: readonly string[]
): Promise<Map<string, Array<{ input: string; output: string }>>> {
  const map = new Map<string, Array<{ input: string; output: string }>>();
  if (problemIds.length === 0) return map;
  const result = await getPool().query<{
    problem_id: string;
    input: string;
    expected_output: string;
  }>(
    `SELECT problem_id, input, expected_output
       FROM arena_problem_tests
      WHERE problem_id = ANY($1::text[]) AND is_sample = TRUE
      ORDER BY problem_id ASC, position ASC`,
    [problemIds]
  );
  for (const row of result.rows) {
    const list = map.get(String(row.problem_id)) ?? [];
    list.push({ input: String(row.input), output: String(row.expected_output) });
    map.set(String(row.problem_id), list);
  }
  return map;
}

export interface ArenaContestCodeResultRow {
  id: string;
  userId: string;
  problemId: string;
  language: string;
  status: string;
  verdict: string | null;
  createdAt: string;
}

export async function loadArenaContestCodeSubmissions(
  contestId: string
): Promise<ArenaContestCodeResultRow[]> {
  const result = await getPool().query<{
    id: string;
    user_id: string;
    problem_id: string;
    language: string;
    status: string;
    verdict: string | null;
    created_at: Date | string;
  }>(
    `SELECT id::text, user_id::text, problem_id, language, status, verdict, created_at
       FROM arena_code_submissions
      WHERE contest_id = $1
      ORDER BY created_at ASC, id ASC`,
    [contestId]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    problemId: String(row.problem_id),
    language: String(row.language),
    status: String(row.status),
    verdict: row.verdict ? String(row.verdict) : null,
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
  }));
}

async function loadLiveContestForCode(slug: string) {
  const result = await getPool().query<{
    id: string;
    starts_at: Date | string;
    ends_at: Date | string;
    cancelled_at: Date | string | null;
  }>(
    `SELECT id::text, starts_at, ends_at, cancelled_at
       FROM arena_contests WHERE slug = $1 LIMIT 1`,
    [slug]
  );
  const row = result.rows[0];
  if (!row) return { ok: false as const, code: "not_found" as const };
  const contest = {
    id: String(row.id),
    startsAt: iso(row.starts_at) ?? new Date(0).toISOString(),
    endsAt: iso(row.ends_at) ?? new Date(0).toISOString(),
    cancelledAt: iso(row.cancelled_at),
  };
  return { ok: true as const, contest };
}

export type SubmitArenaCodeResult =
  | { ok: true; submission: ArenaCodeSubmissionView }
  | {
      ok: false;
      code: "not_found" | "not_live" | "not_joined" | "invalid_problem" | "queue_full";
      error: string;
    };

export async function submitArenaCode(input: {
  slug: string;
  userId: string;
  problemId: string;
  language: ArenaCodeLanguage;
  sourceCode: string;
  now?: number;
}): Promise<SubmitArenaCodeResult> {
  await ensureArenaCodeSeeded();
  const contestLookup = await loadLiveContestForCode(input.slug);
  if (!contestLookup.ok) {
    return { ok: false, code: "not_found", error: "Contest not found." };
  }
  const status = arenaStatusFor(contestLookup.contest, input.now ?? Date.now());
  if (status === "upcoming") {
    return { ok: false, code: "not_live", error: "Contest has not started yet." };
  }
  if (status === "cancelled") {
    return { ok: false, code: "not_live", error: "Contest was cancelled." };
  }
  if (status !== "live") {
    return { ok: false, code: "not_live", error: "Contest has ended." };
  }

  const pool = getPool();
  const contestId = contestLookup.contest.id;
  const participant = await pool.query(
    "SELECT 1 FROM arena_participants WHERE contest_id = $1 AND user_id = $2",
    [contestId, input.userId]
  );
  if ((participant.rowCount ?? 0) === 0) {
    return { ok: false, code: "not_joined", error: "Join the contest first." };
  }
  const problem = await pool.query(
    "SELECT 1 FROM arena_contest_problems WHERE contest_id = $1 AND problem_id = $2",
    [contestId, input.problemId]
  );
  if ((problem.rowCount ?? 0) === 0) {
    return {
      ok: false,
      code: "invalid_problem",
      error: "Problem is not part of this contest.",
    };
  }
  const pending = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
       FROM arena_code_submissions
      WHERE contest_id = $1 AND user_id = $2
        AND (
          status = 'queued'
          OR (status = 'judging' AND claimed_at >= NOW() - INTERVAL '10 minutes')
        )`,
    [contestId, input.userId]
  );
  if ((pending.rows[0]?.count ?? 0) >= ARENA_CODE_MAX_PENDING_PER_CONTEST) {
    return {
      ok: false,
      code: "queue_full",
      error: `You already have ${ARENA_CODE_MAX_PENDING_PER_CONTEST} submissions waiting for the judge. Wait for a verdict before submitting again.`,
    };
  }
  const testCount = await pool.query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM arena_problem_tests WHERE problem_id = $1",
    [input.problemId]
  );
  const totalTests = testCount.rows[0]?.count ?? 0;
  const inserted = await pool.query<ArenaCodeSubmissionRow>(
    `INSERT INTO arena_code_submissions
       (contest_id, user_id, problem_id, language, source_code, status, total_tests)
     VALUES ($1, $2, $3, $4, $5, 'queued', $6)
     RETURNING id::text, problem_id, language, status, verdict, passed_tests,
               total_tests, runtime_ms, message, created_at, judged_at`,
    [contestId, input.userId, input.problemId, input.language, input.sourceCode, totalTests]
  );
  return { ok: true, submission: mapCodeSubmissionRow(inserted.rows[0]) };
}

export async function loadArenaCodeSubmissions(
  contestId: string,
  userId: string,
  limit = 20
): Promise<ArenaCodeSubmissionView[]> {
  const result = await getPool().query<ArenaCodeSubmissionRow>(
    `SELECT id::text, problem_id, language, status, verdict, passed_tests,
            total_tests, runtime_ms, message, created_at, judged_at
       FROM arena_code_submissions
      WHERE contest_id = $1 AND user_id = $2
      ORDER BY created_at DESC, id DESC
      LIMIT $3`,
    [contestId, userId, Math.max(1, Math.min(50, Math.trunc(limit)))]
  );
  return result.rows.map(mapCodeSubmissionRow);
}

export interface ClaimedCodeSubmission {
  submission: {
    id: number;
    language: ArenaCodeLanguage;
    sourceCode: string;
    problem: {
      id: string;
      title: string;
      timeLimitMs: number;
      memoryLimitMb: number;
    };
    tests: Array<{ position: number; input: string; expectedOutput: string }>;
  };
}

export async function claimNextCodeSubmission(
  workerId: string
): Promise<ClaimedCodeSubmission | null> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const next = await client.query<{
      id: string;
      language: string;
      source_code: string;
      problem_id: string;
      title: string;
      time_limit_ms: number | string;
      memory_limit_mb: number | string;
    }>(
      `SELECT s.id::text, s.language, s.source_code, s.problem_id,
              p.title, p.time_limit_ms, p.memory_limit_mb
         FROM arena_code_submissions s
         JOIN arena_problems p ON p.id = s.problem_id
        WHERE s.status = 'queued'
           OR (s.status = 'judging' AND (s.claimed_at IS NULL OR s.claimed_at < NOW() - INTERVAL '10 minutes'))
        ORDER BY s.created_at ASC, s.id ASC
        FOR UPDATE OF s SKIP LOCKED
        LIMIT 1`
    );
    const row = next.rows[0];
    if (!row) {
      await client.query("COMMIT");
      return null;
    }
    const testsResult = await client.query<{
      position: number | string;
      input: string;
      expected_output: string;
    }>(
      `SELECT position, input, expected_output
         FROM arena_problem_tests
        WHERE problem_id = $1
        ORDER BY position ASC`,
      [row.problem_id]
    );
    await client.query(
      `UPDATE arena_code_submissions
          SET status = 'judging', claimed_at = NOW(), worker_id = $2, total_tests = $3
        WHERE id = $1`,
      [row.id, workerId.slice(0, 120), testsResult.rows.length]
    );
    await client.query("COMMIT");
    return {
      submission: {
        id: Number(row.id),
        language: (row.language === "cpp" || row.language === "javascript"
          ? row.language
          : "python") as ArenaCodeLanguage,
        sourceCode: String(row.source_code),
        problem: {
          id: String(row.problem_id),
          title: String(row.title),
          timeLimitMs: Math.max(500, Math.min(10_000, Number(row.time_limit_ms) || 2000)),
          memoryLimitMb: Math.max(64, Math.min(1024, Number(row.memory_limit_mb) || 256)),
        },
        tests: testsResult.rows.map((test, index) => ({
          position: Number.isFinite(Number(test.position)) ? Number(test.position) : index,
          input: String(test.input),
          expectedOutput: String(test.expected_output),
        })),
      },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function completeCodeSubmission(input: {
  submissionId: number;
  verdict: ArenaCodeVerdict;
  passedTests: number;
  totalTests: number;
  runtimeMs: number;
  message: string | null;
  workerId: string;
}): Promise<{ ok: true } | { ok: false; code: "not_claiming"; error: string }> {
  const updated = await getPool().query<{ id: string }>(
    `UPDATE arena_code_submissions
        SET status = 'completed',
            verdict = $2,
            passed_tests = $3,
            total_tests = $4,
            runtime_ms = $5,
            message = $6,
            judged_at = NOW()
      WHERE id = $1 AND status = 'judging' AND worker_id = $7
      RETURNING id::text`,
    [
      input.submissionId,
      input.verdict,
      input.passedTests,
      input.totalTests,
      input.runtimeMs,
      input.message,
      input.workerId,
    ]
  );
  if ((updated.rowCount ?? 0) === 0) {
    return {
      ok: false,
      code: "not_claiming",
      error: "Submission is not currently claimed for judging.",
    };
  }
  return { ok: true };
}

export { isMissingRelationError };
