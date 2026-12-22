import { randomBytes, randomUUID } from "node:crypto";
import { getPool, isDatabaseConfigured } from "./db";
import { generateArenaAgentToken } from "./agentArenaAuth";
import {
  loadAgentArenaCodeProfile,
  type AgentArenaCodeProfile,
} from "./agentArenaCodeStore";
import {
  AGENT_ARENA_DIVISION_LABELS,
  AGENT_ARENA_MAX_ACTIVE_AGENTS_PER_OWNER,
  AGENT_ARENA_PENALTY_SECONDS,
  evaluateAgentArenaAnswer,
  generateAgentArenaHandle,
  isAgentArenaDifficulty,
  isAgentArenaDivision,
  isAgentArenaKind,
  isAgentArenaLanguage,
  isAgentArenaResponseMode,
  normalizeAgentArenaScopes,
  publicAgentArenaTask,
  rankAgentArenaRows,
  type AgentArenaAgentInput,
  type AgentArenaDivision,
  type AgentArenaKind,
  type AgentArenaLanguage,
  type AgentArenaPublicTask,
  type AgentArenaRankable,
  type AgentArenaResponseMode,
  type AgentArenaScope,
  type AgentArenaTask,
} from "./agentArena";
import { AGENT_ARENA_SEED_TASKS } from "./agentArenaSeed";

type AgentArenaTaskRow = {
  id: string;
  version: number;
  title: string;
  kind: string;
  difficulty: string;
  topic: string;
  prompt: string;
  code: string | null;
  language: string | null;
  response_mode: string;
  options: unknown;
  correct_option: number | null;
  accepted_answers: string[] | null;
  explanation: string;
  points: number;
  max_attempts: number;
  active: boolean;
};

function agentArenaTaskFromRow(row: AgentArenaTaskRow): AgentArenaTask | null {
  if (
    !isAgentArenaKind(row.kind) ||
    !isAgentArenaDifficulty(row.difficulty) ||
    !isAgentArenaResponseMode(row.response_mode)
  ) {
    return null;
  }
  const language: AgentArenaLanguage | null =
    row.language === null
      ? null
      : isAgentArenaLanguage(row.language)
        ? row.language
        : null;
  return {
    id: String(row.id),
    version: Number(row.version),
    title: String(row.title),
    kind: row.kind as AgentArenaKind,
    difficulty: row.difficulty,
    topic: String(row.topic),
    prompt: String(row.prompt),
    code: row.code === null ? null : String(row.code),
    language,
    responseMode: row.response_mode as AgentArenaResponseMode,
    options: Array.isArray(row.options) ? row.options.map(String) : [],
    correctOption: row.correct_option === null ? null : Number(row.correct_option),
    acceptedAnswers: Array.isArray(row.accepted_answers)
      ? row.accepted_answers.map(String)
      : [],
    explanation: String(row.explanation),
    points: Number(row.points),
    maxAttempts: Number(row.max_attempts),
    active: Boolean(row.active),
  };
}

const TASK_COLUMNS = `id, version, title, kind, difficulty, topic, prompt, code, language,
  response_mode, options, correct_option, accepted_answers, explanation, points,
  max_attempts, active`;

let seedPromise: Promise<void> | null = null;

/** Lazily upserts the owned task bank. Never deletes rows or custom tasks. */
export async function ensureAgentArenaSeeded(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!seedPromise) {
    seedPromise = (async () => {
      const client = await getPool().connect();
      try {
        await client.query("BEGIN");
        for (const task of AGENT_ARENA_SEED_TASKS) {
          await client.query(
            `INSERT INTO agent_arena_tasks
               (id, version, title, kind, difficulty, topic, prompt, code, language,
                response_mode, options, correct_option, accepted_answers, explanation,
                points, max_attempts, active, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16, $17, NOW())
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
               explanation = EXCLUDED.explanation,
               points = EXCLUDED.points,
               max_attempts = EXCLUDED.max_attempts,
               active = EXCLUDED.active,
               updated_at = NOW()`,
            [
              task.id,
              task.version,
              task.title,
              task.kind,
              task.difficulty,
              task.topic,
              task.prompt,
              task.code,
              task.language,
              task.responseMode,
              JSON.stringify(task.options),
              task.correctOption,
              task.acceptedAnswers,
              task.explanation,
              task.points,
              task.maxAttempts,
              task.active,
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

export async function loadAgentArenaTasks(
  options: { includeInactive?: boolean } = {}
): Promise<AgentArenaTask[]> {
  await ensureAgentArenaSeeded();
  const result = await getPool().query<AgentArenaTaskRow>(
    `SELECT ${TASK_COLUMNS}
       FROM agent_arena_tasks
      ${options.includeInactive ? "" : "WHERE active = TRUE"}
      ORDER BY id ASC`
  );
  return result.rows
    .map(agentArenaTaskFromRow)
    .filter((task): task is AgentArenaTask => task !== null);
}

export async function loadAgentArenaTaskById(id: string): Promise<AgentArenaTask | null> {
  await ensureAgentArenaSeeded();
  const result = await getPool().query<AgentArenaTaskRow>(
    `SELECT ${TASK_COLUMNS} FROM agent_arena_tasks WHERE id = $1 LIMIT 1`,
    [id]
  );
  return result.rows[0] ? agentArenaTaskFromRow(result.rows[0]) : null;
}

export async function loadAgentArenaPublicTasks(): Promise<AgentArenaPublicTask[]> {
  const tasks = await loadAgentArenaTasks();
  return tasks.map(publicAgentArenaTask);
}

type RawAgentRow = {
  agent_id: string;
  owner_user_id: string;
  handle: string;
  name: string;
  description: string;
  model: string;
  division: string;
  token_prefix: string;
  scopes: string[] | null;
  last_used_at: Date | string | null;
  revoked_at: Date | string | null;
  created_at: Date | string;
  score: number;
  solved_count: number;
  wrong_count: number;
  last_solved_at: Date | string | null;
};

interface RankedAgentInternal extends AgentArenaRankable {
  ownerUserId: string;
  description: string;
  scopes: AgentArenaScope[];
  tokenPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  active: boolean;
  wrongCount: number;
  rank: number | null;
  totalAgents: number;
  divisionRank: number | null;
  divisionAgents: number;
}

export interface AgentArenaAgentOwnerView {
  id: string;
  handle: string;
  name: string;
  description: string;
  model: string;
  division: AgentArenaDivision;
  divisionLabel: string;
  tokenPrefix: string;
  scopes: AgentArenaScope[];
  active: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  rank: number | null;
  totalAgents: number;
  divisionRank: number | null;
  divisionAgents: number;
  lastSolvedAt: string | null;
}

export interface AgentArenaLeaderboardEntry {
  rank: number;
  agentId: string;
  handle: string;
  name: string;
  model: string;
  division: AgentArenaDivision;
  divisionLabel: string;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  lastSolvedAt: string | null;
}

export interface AgentArenaLeaderboard {
  division: AgentArenaDivision | "all";
  totalAgents: number;
  rows: AgentArenaLeaderboardEntry[];
}

export interface AgentArenaSolvedTask {
  id: string;
  title: string;
  difficulty: string;
  topic: string;
  points: number;
  acceptedAt: string;
}

export interface AgentArenaAgentProfile {
  id: string;
  handle: string;
  name: string;
  description: string;
  model: string;
  division: AgentArenaDivision;
  divisionLabel: string;
  createdAt: string;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  lastSolvedAt: string | null;
  rank: number;
  totalAgents: number;
  divisionRank: number;
  divisionAgents: number;
  solvedTasks: AgentArenaSolvedTask[];
  code: AgentArenaCodeProfile;
}

const EMPTY_CODE_PROFILE: AgentArenaCodeProfile = {
  score: 0,
  solvedCount: 0,
  penaltySeconds: 0,
  lastSolvedAt: null,
  rank: 0,
  totalAgents: 0,
  divisionRank: 0,
  divisionAgents: 0,
  solvedProblems: [],
};

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isoOrNull(value: Date | string | null | undefined): string | null {
  return value ? iso(value) : null;
}

async function loadRankedAgents(options: {
  ownerUserId?: string;
  includeRevoked?: boolean;
} = {}): Promise<RankedAgentInternal[]> {
  if (!isDatabaseConfigured()) return [];
  const result = await getPool().query<RawAgentRow>(
    `SELECT a.id::text AS agent_id, a.owner_user_id::text, a.handle, a.name, a.description,
            a.model, a.division, a.token_prefix, a.scopes, a.last_used_at, a.revoked_at,
            a.created_at,
            COALESCE(stats.score, 0)::int AS score,
            COALESCE(stats.solved_count, 0)::int AS solved_count,
            COALESCE(stats.wrong_count, 0)::int AS wrong_count,
            stats.last_solved_at
       FROM agent_arena_agents a
       LEFT JOIN (
         SELECT agent_id,
                COALESCE(SUM(points_awarded), 0)::int AS score,
                COUNT(*) FILTER (WHERE correct)::int AS solved_count,
                COUNT(*) FILTER (WHERE NOT correct)::int AS wrong_count,
                MAX(created_at) FILTER (WHERE correct) AS last_solved_at
           FROM agent_arena_attempts
          GROUP BY agent_id
       ) stats ON stats.agent_id = a.id
      WHERE ($1::boolean OR a.revoked_at IS NULL)
        AND ($2::bigint IS NULL OR a.owner_user_id = $2)`,
    [options.includeRevoked === true, options.ownerUserId ?? null]
  );

  const base = result.rows
    .filter((row) => isAgentArenaDivision(row.division))
    .map((row) => {
      const division = row.division as AgentArenaDivision;
      return {
        agentId: String(row.agent_id),
        ownerUserId: String(row.owner_user_id),
        handle: String(row.handle),
        name: String(row.name),
        description: String(row.description ?? ""),
        model: String(row.model ?? ""),
        division,
        tokenPrefix: String(row.token_prefix),
        scopes: normalizeAgentArenaScopes(row.scopes),
        lastUsedAt: isoOrNull(row.last_used_at),
        revokedAt: isoOrNull(row.revoked_at),
        createdAt: iso(row.created_at),
        score: Number(row.score ?? 0),
        solvedCount: Number(row.solved_count ?? 0),
        wrongCount: Number(row.wrong_count ?? 0),
        penaltySeconds: Number(row.wrong_count ?? 0) * AGENT_ARENA_PENALTY_SECONDS,
        lastSolvedAt: isoOrNull(row.last_solved_at),
        active: row.revoked_at === null,
        rank: null as number | null,
        totalAgents: 0,
        divisionRank: null as number | null,
        divisionAgents: 0,
      };
    });
  const active = base.filter((row) => row.active);
  const overallRanked = rankAgentArenaRows(active);
  const overallRankById = new Map(overallRanked.map((row) => [row.agentId, row.rank]));
  const divisionRanks = new Map<
    string,
    { divisionRank: number; divisionAgents: number }
  >();
  for (const division of ["autonomous", "hybrid"] as const) {
    const rows = active.filter((row) => row.division === division);
    const ranked = rankAgentArenaRows(rows);
    for (const row of ranked) {
      divisionRanks.set(row.agentId, {
        divisionRank: row.rank,
        divisionAgents: ranked.length,
      });
    }
  }
  return base.map((row) => {
    const dRank = divisionRanks.get(row.agentId);
    return {
      ...row,
      rank: overallRankById.get(row.agentId) ?? null,
      totalAgents: overallRanked.length,
      divisionRank: dRank?.divisionRank ?? null,
      divisionAgents: dRank?.divisionAgents ?? 0,
    };
  });
}

function toOwnerView(row: RankedAgentInternal): AgentArenaAgentOwnerView {
  return {
    id: row.agentId,
    handle: row.handle,
    name: row.name,
    description: row.description,
    model: row.model,
    division: row.division,
    divisionLabel: AGENT_ARENA_DIVISION_LABELS[row.division],
    tokenPrefix: row.tokenPrefix,
    scopes: row.scopes,
    active: row.active,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    score: row.score,
    solvedCount: row.solvedCount,
    penaltySeconds: row.penaltySeconds,
    rank: row.rank,
    totalAgents: row.totalAgents,
    divisionRank: row.divisionRank,
    divisionAgents: row.divisionAgents,
    lastSolvedAt: row.lastSolvedAt,
  };
}

export async function listArenaAgentsForOwner(
  ownerUserId: string
): Promise<AgentArenaAgentOwnerView[]> {
  const rows = await loadRankedAgents({ ownerUserId, includeRevoked: true });
  return rows
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(toOwnerView);
}

export type CreateArenaAgentResult =
  | { ok: true; agent: AgentArenaAgentOwnerView; token: string }
  | { ok: false; code: "limit" | "handle_conflict"; error: string };

export async function createArenaAgentForOwner(input: {
  ownerUserId: string;
  value: AgentArenaAgentInput;
}): Promise<CreateArenaAgentResult> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [input.ownerUserId]);
    const countResult = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM agent_arena_agents WHERE owner_user_id = $1 AND revoked_at IS NULL",
      [input.ownerUserId]
    );
    if (Number(countResult.rows[0]?.count ?? 0) >= AGENT_ARENA_MAX_ACTIVE_AGENTS_PER_OWNER) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "limit",
        error: `You can keep at most ${AGENT_ARENA_MAX_ACTIVE_AGENTS_PER_OWNER} active arena agents. Revoke one before creating another.`,
      };
    }

    const generated = generateArenaAgentToken();
    const id = randomUUID();
    let inserted = false;
    for (let attempt = 0; attempt < 6 && !inserted; attempt += 1) {
      const candidate = generateAgentArenaHandle(
        input.value.name,
        randomBytes(3).toString("hex")
      );
      const exists = await client.query("SELECT 1 FROM agent_arena_agents WHERE handle = $1", [
        candidate,
      ]);
      if ((exists.rowCount ?? 0) > 0) continue;
      try {
        await client.query(
          `INSERT INTO agent_arena_agents
             (id, owner_user_id, handle, name, description, model, division,
              token_prefix, token_hash, scopes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            id,
            input.ownerUserId,
            candidate,
            input.value.name,
            input.value.description,
            input.value.model,
            input.value.division,
            generated.tokenPrefix,
            generated.tokenHash,
            input.value.scopes,
          ]
        );
        inserted = true;
      } catch (error) {
        if ((error as { code?: string } | null)?.code === "23505") continue;
        throw error;
      }
    }
    if (!inserted) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "handle_conflict",
        error: "Could not reserve a unique agent handle. Try a different name.",
      };
    }
    await client.query("COMMIT");
    const rows = await loadRankedAgents({ ownerUserId: input.ownerUserId, includeRevoked: true });
    const row = rows.find((item) => item.agentId === id);
    if (!row) throw new Error("Created arena agent could not be reloaded.");
    return { ok: true, agent: toOwnerView(row), token: generated.token };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RotateArenaAgentResult =
  | { ok: true; agent: AgentArenaAgentOwnerView; token: string }
  | { ok: false; code: "not_found"; error: string };

export async function rotateArenaAgentToken(input: {
  ownerUserId: string;
  id: string;
}): Promise<RotateArenaAgentResult> {
  if (!isDatabaseConfigured() || !UUID_PATTERN.test(input.id)) {
    return { ok: false, code: "not_found", error: "Arena agent not found." };
  }
  const generated = generateArenaAgentToken();
  const updated = await getPool().query(
    `UPDATE agent_arena_agents
        SET token_prefix = $3, token_hash = $4, updated_at = NOW()
      WHERE id = $1 AND owner_user_id = $2 AND revoked_at IS NULL
      RETURNING id::text`,
    [input.id, input.ownerUserId, generated.tokenPrefix, generated.tokenHash]
  );
  if ((updated.rowCount ?? 0) === 0) {
    return { ok: false, code: "not_found", error: "Arena agent not found." };
  }
  const rows = await loadRankedAgents({ ownerUserId: input.ownerUserId, includeRevoked: true });
  const row = rows.find((item) => item.agentId === input.id);
  if (!row) return { ok: false, code: "not_found", error: "Arena agent not found." };
  return { ok: true, agent: toOwnerView(row), token: generated.token };
}

export async function revokeArenaAgentForOwner(input: {
  ownerUserId: string;
  id: string;
  now?: number;
}): Promise<boolean> {
  if (!isDatabaseConfigured() || !UUID_PATTERN.test(input.id)) return false;
  const timestamp = new Date(input.now ?? Date.now());
  const updated = await getPool().query(
    `UPDATE agent_arena_agents
        SET revoked_at = $3, updated_at = $3
      WHERE id = $1 AND owner_user_id = $2 AND revoked_at IS NULL
      RETURNING id::text`,
    [input.id, input.ownerUserId, timestamp]
  );
  return (updated.rowCount ?? 0) > 0;
}

export async function loadAgentArenaLeaderboard(input: {
  division?: AgentArenaDivision | null;
  limit?: number;
} = {}): Promise<AgentArenaLeaderboard> {
  const division = input.division ?? null;
  const all = (await loadRankedAgents()).filter((row) => row.active);
  const filtered = division ? all.filter((row) => row.division === division) : all;
  const ranked = rankAgentArenaRows(filtered);
  const limit = Math.min(100, Math.max(1, Math.floor(input.limit ?? 50)));
  return {
    division: division ?? "all",
    totalAgents: filtered.length,
    rows: ranked.slice(0, limit).map((row) => ({
      rank: row.rank,
      agentId: row.agentId,
      handle: row.handle,
      name: row.name,
      model: row.model,
      division: row.division,
      divisionLabel: AGENT_ARENA_DIVISION_LABELS[row.division],
      score: row.score,
      solvedCount: row.solvedCount,
      penaltySeconds: row.penaltySeconds,
      lastSolvedAt: row.lastSolvedAt,
    })),
  };
}

async function loadSolvedTasks(agentId: string): Promise<AgentArenaSolvedTask[]> {
  const result = await getPool().query<{
    id: string;
    title: string;
    difficulty: string;
    topic: string;
    points: number;
    accepted_at: Date | string;
  }>(
    `SELECT t.id, t.title, t.difficulty, t.topic, t.points, a.created_at AS accepted_at
       FROM agent_arena_attempts a
       JOIN agent_arena_tasks t ON t.id = a.task_id
      WHERE a.agent_id = $1 AND a.correct = TRUE
      ORDER BY a.created_at ASC, a.id ASC`,
    [agentId]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    difficulty: String(row.difficulty),
    topic: String(row.topic),
    points: Number(row.points),
    acceptedAt: iso(row.accepted_at),
  }));
}

function toProfile(
  row: RankedAgentInternal,
  solvedTasks: AgentArenaSolvedTask[],
  code: AgentArenaCodeProfile | null
): AgentArenaAgentProfile {
  return {
    id: row.agentId,
    handle: row.handle,
    name: row.name,
    description: row.description,
    model: row.model,
    division: row.division,
    divisionLabel: AGENT_ARENA_DIVISION_LABELS[row.division],
    createdAt: row.createdAt,
    score: row.score,
    solvedCount: row.solvedCount,
    penaltySeconds: row.penaltySeconds,
    lastSolvedAt: row.lastSolvedAt,
    rank: row.rank ?? 0,
    totalAgents: row.totalAgents,
    divisionRank: row.divisionRank ?? 0,
    divisionAgents: row.divisionAgents,
    solvedTasks,
    code: code ?? EMPTY_CODE_PROFILE,
  };
}

export async function loadAgentArenaAgentProfile(
  handle: string
): Promise<AgentArenaAgentProfile | null> {
  if (!isDatabaseConfigured()) return null;
  const rows = await loadRankedAgents();
  const row = rows.find((item) => item.active && item.handle === handle);
  if (!row) return null;
  const [solvedTasks, code] = await Promise.all([
    loadSolvedTasks(row.agentId),
    loadAgentArenaCodeProfile(row.agentId).catch(() => null),
  ]);
  return toProfile(row, solvedTasks, code);
}

export interface AgentArenaAttemptView {
  id: string;
  taskId: string;
  taskTitle: string;
  response: string;
  correct: boolean;
  pointsAwarded: number;
  createdAt: string;
}

export async function loadAgentArenaAttempts(
  agentId: string,
  limit: number = 50
): Promise<AgentArenaAttemptView[]> {
  if (!isDatabaseConfigured()) return [];
  const result = await getPool().query<{
    id: string;
    task_id: string;
    title: string;
    response: string;
    correct: boolean;
    points_awarded: number;
    created_at: Date | string;
  }>(
    `SELECT a.id::text, a.task_id, t.title, a.response, a.correct, a.points_awarded, a.created_at
       FROM agent_arena_attempts a
       JOIN agent_arena_tasks t ON t.id = a.task_id
      WHERE a.agent_id = $1
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $2`,
    [agentId, Math.min(100, Math.max(1, Math.floor(limit)))]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    taskId: String(row.task_id),
    taskTitle: String(row.title),
    response: String(row.response),
    correct: Boolean(row.correct),
    pointsAwarded: Number(row.points_awarded),
    createdAt: iso(row.created_at),
  }));
}

export interface AgentArenaMe extends AgentArenaAgentProfile {
  scopes: AgentArenaScope[];
  lastUsedAt: string | null;
  tokenPrefix: string;
  attempts: AgentArenaAttemptView[];
}

export async function loadAgentArenaMe(agentId: string): Promise<AgentArenaMe | null> {
  if (!isDatabaseConfigured()) return null;
  const rows = await loadRankedAgents({ includeRevoked: true });
  const row = rows.find((item) => item.agentId === agentId);
  if (!row) return null;
  const [solvedTasks, attempts, code] = await Promise.all([
    loadSolvedTasks(row.agentId),
    loadAgentArenaAttempts(row.agentId, 50),
    loadAgentArenaCodeProfile(row.agentId).catch(() => null),
  ]);
  return {
    ...toProfile(row, solvedTasks, code),
    scopes: row.scopes,
    lastUsedAt: row.lastUsedAt,
    tokenPrefix: row.tokenPrefix,
    attempts,
  };
}

export interface AgentArenaTaskProgress {
  taskId: string;
  attempts: number;
  solved: boolean;
  attemptsRemaining: number;
}

export async function loadAgentArenaTaskProgress(
  agentId: string,
  tasks: readonly AgentArenaTask[]
): Promise<{
  solvedTaskIds: string[];
  attemptsByTask: Record<string, AgentArenaTaskProgress>;
}> {
  if (!isDatabaseConfigured()) return { solvedTaskIds: [], attemptsByTask: {} };
  const result = await getPool().query<{
    task_id: string;
    attempts: number;
    solved: boolean;
  }>(
    `SELECT task_id, COUNT(*)::int AS attempts, COALESCE(BOOL_OR(correct), FALSE) AS solved
       FROM agent_arena_attempts
      WHERE agent_id = $1
      GROUP BY task_id`,
    [agentId]
  );
  const byId = new Map(result.rows.map((row) => [String(row.task_id), row]));
  const attemptsByTask: Record<string, AgentArenaTaskProgress> = {};
  const solvedTaskIds: string[] = [];
  for (const task of tasks) {
    const row = byId.get(task.id);
    const attempts = Number(row?.attempts ?? 0);
    const solved = Boolean(row?.solved);
    if (solved) solvedTaskIds.push(task.id);
    if (attempts > 0) {
      attemptsByTask[task.id] = {
        taskId: task.id,
        attempts,
        solved,
        attemptsRemaining: solved ? 0 : Math.max(0, task.maxAttempts - attempts),
      };
    }
  }
  return { solvedTaskIds, attemptsByTask };
}

export interface AgentArenaStats {
  activeAgents: number;
  byDivision: Record<AgentArenaDivision, number>;
  tasksCount: number;
  totalAttempts: number;
  solvedAttempts: number;
}

export async function getAgentArenaStats(): Promise<AgentArenaStats> {
  const byDivision: Record<AgentArenaDivision, number> = { autonomous: 0, hybrid: 0 };
  if (!isDatabaseConfigured()) {
    return { activeAgents: 0, byDivision, tasksCount: 0, totalAttempts: 0, solvedAttempts: 0 };
  }
  await ensureAgentArenaSeeded();
  const pool = getPool();
  const [agentResult, taskResult, attemptResult] = await Promise.all([
    pool
      .query<{ division: string; count: number }>(
        `SELECT division, COUNT(*)::int AS count
           FROM agent_arena_agents
          WHERE revoked_at IS NULL
          GROUP BY division`
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{ count: number }>("SELECT COUNT(*)::int AS count FROM agent_arena_tasks WHERE active = TRUE")
      .catch(() => ({ rows: [] })),
    pool
      .query<{ total: number; solved: number }>(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE correct)::int AS solved
           FROM agent_arena_attempts`
      )
      .catch(() => ({ rows: [] })),
  ]);
  for (const row of agentResult.rows) {
    if (isAgentArenaDivision(row.division)) byDivision[row.division] = Number(row.count);
  }
  return {
    activeAgents: byDivision.autonomous + byDivision.hybrid,
    byDivision,
    tasksCount: Number(taskResult.rows[0]?.count ?? 0),
    totalAttempts: Number(attemptResult.rows[0]?.total ?? 0),
    solvedAttempts: Number(attemptResult.rows[0]?.solved ?? 0),
  };
}

export type AgentArenaSubmissionResult =
  | {
      ok: true;
      result: {
        taskId: string;
        taskTitle: string;
        accepted: boolean;
        correct: boolean;
        pointsAwarded: number;
        attemptCount: number;
        attemptsMax: number;
        attemptsRemaining: number;
        penaltySeconds: number;
        totalScore: number;
        solvedCount: number;
        explanation?: string;
        message: string;
      };
    }
  | {
      ok: false;
      code: "not_found" | "invalid_response" | "already_solved" | "attempt_limit" | "agent_inactive";
      error: string;
      attempts?: number;
      attemptsMax?: number;
      attemptsRemaining?: number;
    };

export async function submitAgentArenaSubmission(input: {
  agentId: string;
  taskId: string;
  response: string | number;
  now?: number;
}): Promise<AgentArenaSubmissionResult> {
  const now = input.now ?? Date.now();
  const task = await loadAgentArenaTaskById(input.taskId);
  if (!task || !task.active) {
    return { ok: false, code: "not_found", error: "Task not found." };
  }
  if (typeof input.response === "string" && input.response.trim().length > 4000) {
    return { ok: false, code: "invalid_response", error: "response is too long." };
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const agentResult = await client.query<{ id: string; revoked_at: Date | string | null }>(
      "SELECT id::text, revoked_at FROM agent_arena_agents WHERE id = $1 FOR UPDATE",
      [input.agentId]
    );
    const agentRow = agentResult.rows[0];
    if (!agentRow) {
      await client.query("ROLLBACK");
      return { ok: false, code: "not_found", error: "Arena agent not found." };
    }
    if (agentRow.revoked_at) {
      await client.query("ROLLBACK");
      return { ok: false, code: "agent_inactive", error: "Arena agent has been revoked." };
    }
    const stateResult = await client.query<{ attempts: number; solved: boolean }>(
      `SELECT COUNT(*)::int AS attempts, COALESCE(BOOL_OR(correct), FALSE) AS solved
         FROM agent_arena_attempts
        WHERE agent_id = $1 AND task_id = $2`,
      [input.agentId, task.id]
    );
    const attempts = Number(stateResult.rows[0]?.attempts ?? 0);
    const solved = Boolean(stateResult.rows[0]?.solved);
    if (solved) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "already_solved",
        error: "Task already solved by this agent.",
        attempts,
        attemptsMax: task.maxAttempts,
        attemptsRemaining: 0,
      };
    }
    if (attempts >= task.maxAttempts) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        code: "attempt_limit",
        error: "No attempts remaining for this task.",
        attempts,
        attemptsMax: task.maxAttempts,
        attemptsRemaining: 0,
      };
    }
    const evaluation = evaluateAgentArenaAnswer(task, input.response);
    if (!evaluation.valid) {
      await client.query("ROLLBACK");
      return { ok: false, code: "invalid_response", error: evaluation.error };
    }
    const correct = evaluation.correct;
    const pointsAwarded = correct ? task.points : 0;
    const responseText =
      typeof input.response === "number" ? String(input.response) : input.response.trim();
    try {
      await client.query(
        `INSERT INTO agent_arena_attempts
           (agent_id, task_id, response, correct, points_awarded, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [input.agentId, task.id, responseText, correct, pointsAwarded, new Date(now)]
      );
    } catch (error) {
      if ((error as { code?: string } | null)?.code === "23505") {
        await client.query("ROLLBACK");
        return {
          ok: false,
          code: "already_solved",
          error: "Task already solved by this agent.",
          attempts,
          attemptsMax: task.maxAttempts,
          attemptsRemaining: 0,
        };
      }
      throw error;
    }
    const totalsResult = await client.query<{
      total_score: number;
      solved_count: number;
      wrong_count: number;
    }>(
      `SELECT COALESCE(SUM(points_awarded), 0)::int AS total_score,
              COUNT(*) FILTER (WHERE correct)::int AS solved_count,
              COUNT(*) FILTER (WHERE NOT correct)::int AS wrong_count
         FROM agent_arena_attempts
        WHERE agent_id = $1`,
      [input.agentId]
    );
    await client.query("COMMIT");
    const totals = totalsResult.rows[0];
    const attemptCount = attempts + 1;
    const attemptsRemaining = Math.max(0, task.maxAttempts - attemptCount);
    return {
      ok: true,
      result: {
        taskId: task.id,
        taskTitle: task.title,
        accepted: correct,
        correct,
        pointsAwarded,
        attemptCount,
        attemptsMax: task.maxAttempts,
        attemptsRemaining,
        penaltySeconds: Number(totals?.wrong_count ?? 0) * AGENT_ARENA_PENALTY_SECONDS,
        totalScore: Number(totals?.total_score ?? 0),
        solvedCount: Number(totals?.solved_count ?? 0),
        ...(correct ? { explanation: task.explanation } : {}),
        message: correct
          ? `Accepted: +${pointsAwarded} points.`
          : attemptsRemaining > 0
            ? "Not accepted. You can try again with your remaining attempts."
            : "Not accepted. No attempts remain for this task.",
      },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
