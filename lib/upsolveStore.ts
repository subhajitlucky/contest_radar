import { getPool, isDatabaseConfigured } from "./db";
import {
  normalizeUpsolveStatus,
  type UpsolveDraft,
  type UpsolveItem,
  type UpsolveStatus,
} from "./upsolve";
import type { PerformancePlatform } from "./performance";

type UpsolveRow = {
  id: string;
  platform: string;
  contest_id: string;
  problem_key: string;
  problem_name: string;
  url: string | null;
  tags: string[] | null;
  difficulty: number | null;
  status: string;
  source: string;
  notes: string | null;
  created_at: Date | string;
  completed_at: Date | string | null;
};

const COLUMNS = `id, platform, contest_id, problem_key, problem_name, url, tags, difficulty,
  status, source, notes, created_at, completed_at`;

function mapRow(row: UpsolveRow): UpsolveItem {
  return {
    id: String(row.id),
    platform: row.platform as PerformancePlatform,
    contestId: row.contest_id,
    problemKey: row.problem_key,
    problemName: row.problem_name,
    url: row.url,
    tags: row.tags ?? [],
    difficulty: row.difficulty,
    status: normalizeUpsolveStatus(row.status),
    source: row.source,
    notes: row.notes,
    createdAt: new Date(row.created_at).toISOString(),
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
  };
}

export async function listUpsolveItems(
  userId: string,
  status: UpsolveStatus | "all" = "all",
  limit = 100
): Promise<UpsolveItem[]> {
  if (!isDatabaseConfigured()) return [];
  const params: unknown[] = [userId, Math.max(1, Math.min(200, limit))];
  let where = "user_id = $1";
  if (status !== "all") {
    where += " AND status = $3";
    params.push(status);
  }
  const result = await getPool().query<UpsolveRow>(
    `SELECT ${COLUMNS}
       FROM upsolve_items
      WHERE ${where}
      ORDER BY CASE status WHEN 'todo' THEN 0 WHEN 'doing' THEN 1 ELSE 2 END,
               created_at DESC, id DESC
      LIMIT $2`,
    params
  );
  return result.rows.map(mapRow);
}

export async function addUpsolveItem(
  userId: string,
  draft: UpsolveDraft,
  options: { source?: string; reopenExisting?: boolean } = {}
): Promise<UpsolveItem> {
  const source = options.source ?? "manual";
  const reopen = options.reopenExisting !== false;
  const result = await getPool().query<UpsolveRow>(
    `INSERT INTO upsolve_items
       (user_id, platform, contest_id, problem_key, problem_name, url, tags, difficulty, status, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'todo', $9)
     ON CONFLICT (user_id, platform, contest_id, problem_key) DO UPDATE SET
       problem_name = EXCLUDED.problem_name,
       url = COALESCE(EXCLUDED.url, upsolve_items.url),
       tags = CASE WHEN array_length(EXCLUDED.tags, 1) > 0 THEN EXCLUDED.tags ELSE upsolve_items.tags END,
       difficulty = COALESCE(EXCLUDED.difficulty, upsolve_items.difficulty),
       status = CASE WHEN $10 THEN 'todo' ELSE upsolve_items.status END,
       completed_at = CASE WHEN $10 THEN NULL ELSE upsolve_items.completed_at END
     RETURNING ${COLUMNS}`,
    [
      userId,
      draft.platform,
      draft.contestId,
      draft.problemKey,
      draft.problemName,
      draft.url,
      draft.tags,
      draft.difficulty,
      source,
      reopen,
    ]
  );
  return mapRow(result.rows[0]);
}

export async function setUpsolveItemStatus(
  userId: string,
  id: string,
  status: UpsolveStatus
): Promise<UpsolveItem | null> {
  const result = await getPool().query<UpsolveRow>(
    `UPDATE upsolve_items
        SET status = $3,
            completed_at = CASE WHEN $3 = 'done' THEN NOW() ELSE NULL END
      WHERE id = $2 AND user_id = $1
      RETURNING ${COLUMNS}`,
    [userId, id, status]
  );
  return result.rows[0] ? mapRow(result.rows[0]) : null;
}

export async function deleteUpsolveItem(userId: string, id: string): Promise<boolean> {
  const result = await getPool().query(
    "DELETE FROM upsolve_items WHERE id = $2 AND user_id = $1",
    [userId, id]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function upsolveCounts(userId: string): Promise<{ todo: number; doing: number; done: number }> {
  if (!isDatabaseConfigured()) return { todo: 0, doing: 0, done: 0 };
  try {
    const result = await getPool().query<{ status: string; count: string }>(
      `SELECT status, COUNT(*)::text AS count
         FROM upsolve_items
        WHERE user_id = $1
        GROUP BY status`,
      [userId]
    );
    const counts = { todo: 0, doing: 0, done: 0 };
    for (const row of result.rows) {
      if (row.status === "todo") counts.todo = Number(row.count);
      else if (row.status === "doing") counts.doing = Number(row.count);
      else if (row.status === "done") counts.done = Number(row.count);
    }
    return counts;
  } catch {
    return { todo: 0, doing: 0, done: 0 };
  }
}
