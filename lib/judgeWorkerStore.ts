import { getPool, isDatabaseConfigured } from "./db";

export interface WorkerHeartbeatInput {
  workerId: string;
  version?: string | null;
  sandboxImage?: string | null;
  processedCount?: number;
  currentJob?: string | null;
}

export async function recordWorkerHeartbeat(input: WorkerHeartbeatInput): Promise<void> {
  if (!isDatabaseConfigured()) return;
  await getPool().query(
    `INSERT INTO judge_worker_heartbeats
       (worker_id, version, sandbox_image, processed_count, current_job, last_seen_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
     ON CONFLICT (worker_id) DO UPDATE SET
       version = EXCLUDED.version,
       sandbox_image = EXCLUDED.sandbox_image,
       processed_count = EXCLUDED.processed_count,
       current_job = EXCLUDED.current_job,
       last_seen_at = NOW(),
       updated_at = NOW()`,
    [
      input.workerId.slice(0, 120),
      input.version ? input.version.slice(0, 40) : null,
      input.sandboxImage ? input.sandboxImage.slice(0, 120) : null,
      Math.max(0, Math.floor(input.processedCount ?? 0)),
      input.currentJob ? input.currentJob.slice(0, 120) : null,
    ]
  );
}

export interface JudgeWorkerSummary {
  workersOnline: number;
  lastHeartbeatAt: string | null;
  activeJobs: number;
}

export async function loadJudgeWorkerSummary(
  now: number = Date.now(),
  windowMs: number = 45_000
): Promise<JudgeWorkerSummary> {
  if (!isDatabaseConfigured()) {
    return { workersOnline: 0, lastHeartbeatAt: null, activeJobs: 0 };
  }
  try {
    const result = await getPool().query<{
      workers_online: number;
      active_jobs: number;
      last_heartbeat_at: Date | string | null;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE last_seen_at >= $1)::int AS workers_online,
         COUNT(*) FILTER (WHERE last_seen_at >= $1 AND current_job IS NOT NULL)::int AS active_jobs,
         MAX(last_seen_at) AS last_heartbeat_at
       FROM judge_worker_heartbeats`,
      [new Date(now - windowMs)]
    );
    const row = result.rows[0];
    return {
      workersOnline: Number(row?.workers_online ?? 0),
      activeJobs: Number(row?.active_jobs ?? 0),
      lastHeartbeatAt: row?.last_heartbeat_at ? new Date(row.last_heartbeat_at).toISOString() : null,
    };
  } catch (error) {
    console.error(
      "[judgeWorkerStore] summary failed:",
      error instanceof Error ? error.message : error
    );
    return { workersOnline: 0, lastHeartbeatAt: null, activeJobs: 0 };
  }
}
