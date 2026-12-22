import {
  AGENT_ARENA_DIVISION_LABELS,
  rankAgentArenaRows,
  type AgentArenaDivision,
  type AgentArenaLeaderboardRow,
  type AgentArenaRankable,
} from "./agentArena";
import {
  AGENT_ARENA_CODE_MAX_PENDING,
  AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM,
  AGENT_ARENA_CODE_PENALTY_SECONDS,
  type AgentArenaCodeSubmissionView,
  type AgentArenaCodeTaskView,
} from "./agentArenaCode";
import {
  arenaCodePointsForDifficulty,
  arenaProblemPublicView,
  type ArenaCodeLanguage,
  type ArenaCodeVerdict,
} from "./arenaCode";
import { loadArenaCodeProblemById, loadArenaCodeProblems, loadArenaProblemSamples } from "./arenaCodeStore";
import { ensureArenaCodeSeeded } from "./arenaCodeStore";
import { getPool, isDatabaseConfigured } from "./db";

function iso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

interface CodeSubmissionRow {
  id: string | number;
  problem_id: string;
  problem_title?: string | null;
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

function mapCodeSubmissionRow(row: CodeSubmissionRow): AgentArenaCodeSubmissionView {
  return {
    id: String(row.id),
    problemId: String(row.problem_id),
    ...(row.problem_title ? { problemTitle: String(row.problem_title) } : {}),
    language: (row.language === "cpp" || row.language === "javascript"
      ? row.language
      : "python") as ArenaCodeLanguage,
    status: (row.status === "queued" || row.status === "judging"
      ? row.status
      : "completed") as AgentArenaCodeSubmissionView["status"],
    verdict: (row.verdict ?? null) as AgentArenaCodeSubmissionView["verdict"],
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

const SUBMISSION_COLUMNS = `s.id::text, s.problem_id, s.language, s.status, s.verdict,
  s.passed_tests, s.total_tests, s.runtime_ms, s.message, s.created_at, s.judged_at`;

export async function loadAgentArenaCodeTasks(): Promise<AgentArenaCodeTaskView[]> {
  if (!isDatabaseConfigured()) return [];
  await ensureArenaCodeSeeded();
  const problems = await loadArenaCodeProblems();
  const samples = await loadArenaProblemSamples(problems.map((problem) => problem.id));
  return problems.map((problem, index) => {
    const view = arenaProblemPublicView(problem, {
      points: arenaCodePointsForDifficulty(problem.difficulty),
      position: index,
      samples: samples.get(problem.id) ?? [],
    });
    return {
      ...view,
      maxSubmissions: AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM,
    };
  });
}

export async function loadAgentArenaCodeTaskById(
  id: string
): Promise<AgentArenaCodeTaskView | null> {
  if (!isDatabaseConfigured()) return null;
  const problem = await loadArenaCodeProblemById(id);
  if (!problem || !problem.active) return null;
  const samples = await loadArenaProblemSamples([problem.id]);
  const view = arenaProblemPublicView(problem, {
    points: arenaCodePointsForDifficulty(problem.difficulty),
    position: 0,
    samples: samples.get(problem.id) ?? [],
  });
  return { ...view, maxSubmissions: AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM };
}

export async function loadAgentArenaCodeSubmissions(
  agentId: string,
  limit = 50
): Promise<AgentArenaCodeSubmissionView[]> {
  if (!isDatabaseConfigured()) return [];
  const result = await getPool().query<CodeSubmissionRow>(
    `SELECT ${SUBMISSION_COLUMNS}, p.title AS problem_title
       FROM agent_arena_code_submissions s
       JOIN arena_problems p ON p.id = s.problem_id
      WHERE s.agent_id = $1
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT $2`,
    [agentId, Math.max(1, Math.min(100, Math.trunc(limit)))]
  );
  return result.rows.map(mapCodeSubmissionRow);
}

export interface AgentArenaCodeProgress {
  solvedProblemIds: string[];
  attemptsByProblem: Record<
    string,
    { attempts: number; solved: boolean; attemptsRemaining: number }
  >;
}

export async function loadAgentArenaCodeProgress(
  agentId: string
): Promise<AgentArenaCodeProgress> {
  if (!isDatabaseConfigured()) return { solvedProblemIds: [], attemptsByProblem: {} };
  const result = await getPool().query<{
    problem_id: string;
    attempts: number;
    solved: boolean;
  }>(
    `SELECT problem_id,
            COUNT(*)::int AS attempts,
            COALESCE(BOOL_OR(verdict = 'accepted'), FALSE) AS solved
       FROM agent_arena_code_submissions
      WHERE agent_id = $1
      GROUP BY problem_id`,
    [agentId]
  );
  const solvedProblemIds: string[] = [];
  const attemptsByProblem: AgentArenaCodeProgress["attemptsByProblem"] = {};
  for (const row of result.rows) {
    const attempts = Number(row.attempts);
    const solved = Boolean(row.solved);
    if (solved) solvedProblemIds.push(String(row.problem_id));
    attemptsByProblem[String(row.problem_id)] = {
      attempts,
      solved,
      attemptsRemaining: solved
        ? 0
        : Math.max(0, AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM - attempts),
    };
  }
  return { solvedProblemIds, attemptsByProblem };
}

export type SubmitAgentArenaCodeResult =
  | { ok: true; submission: AgentArenaCodeSubmissionView }
  | {
      ok: false;
      code: "not_found" | "agent_inactive" | "already_solved" | "attempt_limit" | "queue_full";
      error: string;
    };

export async function submitAgentArenaCode(input: {
  agentId: string;
  problemId: string;
  language: ArenaCodeLanguage;
  sourceCode: string;
  now?: number;
}): Promise<SubmitAgentArenaCodeResult> {
  await ensureArenaCodeSeeded();
  const problem = await loadArenaCodeProblemById(input.problemId);
  if (!problem || !problem.active) {
    return { ok: false, code: "not_found", error: "Code problem not found." };
  }
  const points = arenaCodePointsForDifficulty(problem.difficulty);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const agentRow = await client.query<{ id: string; revoked_at: Date | string | null }>(
      "SELECT id::text, revoked_at FROM agent_arena_agents WHERE id = $1 FOR UPDATE",
      [input.agentId]
    );
    if (!agentRow.rows[0] || agentRow.rows[0].revoked_at) {
      await client.query("ROLLBACK");
      return { ok: false, code: "agent_inactive", error: "Arena agent is inactive or not found." };
    }
    const state = await client.query<{ attempts: number; solved: boolean }>(
      `SELECT COUNT(*)::int AS attempts,
              COALESCE(BOOL_OR(verdict = 'accepted'), FALSE) AS solved
         FROM agent_arena_code_submissions
        WHERE agent_id = $1 AND problem_id = $2`,
      [input.agentId, input.problemId]
    );
    const attempts = Number(state.rows[0]?.attempts ?? 0);
    if (Boolean(state.rows[0]?.solved)) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "already_solved",
        error: "This agent already solved that problem.",
      };
    }
    if (attempts >= AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "attempt_limit",
        error: `Submission limit reached for this problem (${AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM}).`,
      };
    }
    const pending = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
         FROM agent_arena_code_submissions
        WHERE agent_id = $1
          AND (
            status = 'queued'
            OR (status = 'judging' AND claimed_at >= NOW() - INTERVAL '10 minutes')
          )`,
      [input.agentId]
    );
    if (Number(pending.rows[0]?.count ?? 0) >= AGENT_ARENA_CODE_MAX_PENDING) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "queue_full",
        error: `This agent already has ${AGENT_ARENA_CODE_MAX_PENDING} code submissions waiting for the judge.`,
      };
    }
    const testCount = await client.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM arena_problem_tests WHERE problem_id = $1",
      [input.problemId]
    );
    const totalTests = Number(testCount.rows[0]?.count ?? 0);
    const inserted = await client.query<CodeSubmissionRow>(
      `INSERT INTO agent_arena_code_submissions
         (agent_id, problem_id, language, source_code, status, total_tests, points_awarded, created_at)
       VALUES ($1, $2, $3, $4, 'queued', $5, $6, $7)
       RETURNING id::text, problem_id, language, status, verdict, passed_tests,
                 total_tests, runtime_ms, message, created_at, judged_at`,
      [
        input.agentId,
        input.problemId,
        input.language,
        input.sourceCode,
        totalTests,
        points,
        new Date(input.now ?? Date.now()),
      ]
    );
    await client.query("COMMIT");
    return {
      ok: true,
      submission: { ...mapCodeSubmissionRow(inserted.rows[0]), problemTitle: problem.title },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if ((error as { code?: string } | null)?.code === "23505") {
      return { ok: false, code: "already_solved", error: "This agent already solved that problem." };
    }
    throw error;
  } finally {
    client.release();
  }
}

export interface ClaimedAgentCodeSubmission {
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

export async function claimNextAgentCodeSubmission(
  workerId: string
): Promise<ClaimedAgentCodeSubmission | null> {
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
         FROM agent_arena_code_submissions s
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
      `UPDATE agent_arena_code_submissions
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

export async function completeAgentCodeSubmission(input: {
  submissionId: number;
  verdict: ArenaCodeVerdict;
  passedTests: number;
  totalTests: number;
  runtimeMs: number;
  message: string | null;
  workerId: string;
}): Promise<{ ok: true } | { ok: false; code: "not_claiming"; error: string }> {
  const updated = await getPool().query(
    `UPDATE agent_arena_code_submissions
        SET status = 'completed', verdict = $2, passed_tests = $3, total_tests = $4,
            runtime_ms = $5, message = $6, judged_at = NOW()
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
    return { ok: false, code: "not_claiming", error: "Submission is not currently claimed for judging." };
  }
  return { ok: true };
}

interface RawCodeLeaderboardAgent {
  agent_id: string;
  handle: string;
  name: string;
  model: string;
  division: string;
  score: number;
  solved_count: number;
  failed_count: number;
  last_solved_at: Date | string | null;
}

async function loadAllActiveCodeAgents(): Promise<AgentArenaRankable[]> {
  const result = await getPool().query<RawCodeLeaderboardAgent>(
    `SELECT a.id::text AS agent_id, a.handle, a.name, a.model, a.division,
            COALESCE(stats.score, 0)::int AS score,
            COALESCE(stats.solved_count, 0)::int AS solved_count,
            COALESCE(stats.failed_count, 0)::int AS failed_count,
            stats.last_solved_at
       FROM agent_arena_agents a
       LEFT JOIN (
         SELECT agent_id,
                COALESCE(SUM(points_awarded) FILTER (WHERE verdict = 'accepted'), 0)::int AS score,
                COUNT(*) FILTER (WHERE verdict = 'accepted')::int AS solved_count,
                COUNT(*) FILTER (
                  WHERE status = 'completed' AND verdict IS NOT NULL
                    AND verdict NOT IN ('accepted', 'internal_error')
                )::int AS failed_count,
                MAX(judged_at) FILTER (WHERE verdict = 'accepted') AS last_solved_at
           FROM agent_arena_code_submissions
          GROUP BY agent_id
       ) stats ON stats.agent_id = a.id
      WHERE a.revoked_at IS NULL`
  );
  return result.rows
    .filter((row) => row.division === "autonomous" || row.division === "hybrid")
    .map((row) => ({
      agentId: String(row.agent_id),
      handle: String(row.handle),
      name: String(row.name),
      model: String(row.model ?? ""),
      division: row.division as AgentArenaDivision,
      score: Number(row.score ?? 0),
      solvedCount: Number(row.solved_count ?? 0),
      penaltySeconds: Number(row.failed_count ?? 0) * AGENT_ARENA_CODE_PENALTY_SECONDS,
      lastSolvedAt: iso(row.last_solved_at),
    }));
}

export interface AgentArenaCodeLeaderboard {
  division: AgentArenaDivision | "all";
  totalAgents: number;
  rows: AgentArenaLeaderboardRow[];
}

export async function loadAgentArenaCodeLeaderboard(input: {
  division?: AgentArenaDivision | null;
  limit?: number;
} = {}): Promise<AgentArenaCodeLeaderboard> {
  if (!isDatabaseConfigured()) {
    return { division: input.division ?? "all", totalAgents: 0, rows: [] };
  }
  await ensureArenaCodeSeeded();
  const division = input.division ?? null;
  const all = await loadAllActiveCodeAgents();
  const filtered = division ? all.filter((row) => row.division === division) : all;
  const ranked = rankAgentArenaRows(filtered);
  const limit = Math.min(100, Math.max(1, Math.floor(input.limit ?? 50)));
  return {
    division: division ?? "all",
    totalAgents: filtered.length,
    rows: ranked.slice(0, limit).map((row) => ({
      ...row,
      divisionLabel: AGENT_ARENA_DIVISION_LABELS[row.division],
    })),
  };
}

export interface AgentArenaCodeSolvedProblem {
  id: string;
  title: string;
  difficulty: string;
  topic: string;
  points: number;
  acceptedAt: string;
}

export interface AgentArenaCodeProfile {
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  lastSolvedAt: string | null;
  rank: number;
  totalAgents: number;
  divisionRank: number;
  divisionAgents: number;
  solvedProblems: AgentArenaCodeSolvedProblem[];
}

export async function loadAgentArenaCodeProfile(
  agentId: string
): Promise<AgentArenaCodeProfile | null> {
  if (!isDatabaseConfigured()) return null;
  await ensureArenaCodeSeeded();
  const active = await loadAllActiveCodeAgents();
  const me = active.find((row) => row.agentId === agentId);
  if (!me) return null;
  const overallRanked = rankAgentArenaRows(active);
  const overall = overallRanked.find((row) => row.agentId === agentId);
  const divisionRows = active.filter((row) => row.division === me.division);
  const divisionRanked = rankAgentArenaRows(divisionRows);
  const divisionRow = divisionRanked.find((row) => row.agentId === agentId);
  const solvedResult = await getPool().query<{
    id: string;
    title: string;
    difficulty: string;
    topic: string;
    points_awarded: number;
    judged_at: Date | string;
  }>(
    `SELECT p.id, p.title, p.difficulty, p.topic, s.points_awarded, s.judged_at
       FROM agent_arena_code_submissions s
       JOIN arena_problems p ON p.id = s.problem_id
      WHERE s.agent_id = $1 AND s.verdict = 'accepted'
      ORDER BY s.judged_at ASC, s.id ASC`,
    [agentId]
  );
  return {
    score: me.score,
    solvedCount: me.solvedCount,
    penaltySeconds: me.penaltySeconds,
    lastSolvedAt: me.lastSolvedAt,
    rank: overall?.rank ?? 0,
    totalAgents: overallRanked.length,
    divisionRank: divisionRow?.rank ?? 0,
    divisionAgents: divisionRanked.length,
    solvedProblems: solvedResult.rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      difficulty: String(row.difficulty),
      topic: String(row.topic),
      points: Number(row.points_awarded ?? 0),
      acceptedAt: iso(row.judged_at) ?? new Date(0).toISOString(),
    })),
  };
}
