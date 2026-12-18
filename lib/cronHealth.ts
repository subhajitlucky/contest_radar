import { getPool, isDatabaseConfigured } from "./db";

export const ALERTS_CRON_KEY = "alerts-cron";
export const ALERTS_CRON_STALE_AFTER_MS = 30 * 60 * 1000;

export type AlertsCronHealth = {
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  stale: boolean;
};

export function isAlertsCronStale(
  lastSuccessAt: string | null,
  now: number,
  staleAfterMs: number = ALERTS_CRON_STALE_AFTER_MS,
): boolean {
  if (!lastSuccessAt) return false;
  const parsed = Date.parse(lastSuccessAt);
  if (!Number.isFinite(parsed)) return false;
  return now - parsed > staleAfterMs;
}

export async function readAlertsCronHealth(now = Date.now()): Promise<AlertsCronHealth> {
  const empty: AlertsCronHealth = {
    lastRunAt: null,
    lastSuccessAt: null,
    lastError: null,
    stale: false,
  };

  if (!isDatabaseConfigured()) return empty;

  try {
    const result = await getPool().query<{
      last_run_at: Date | string | null;
      last_success_at: Date | string | null;
      last_error: string | null;
    }>(
      `SELECT last_run_at, last_success_at, last_error
         FROM cron_heartbeats
        WHERE key = $1`,
      [ALERTS_CRON_KEY],
    );
    const row = result.rows[0];
    if (!row) return empty;

    const lastRunAt = row.last_run_at ? new Date(row.last_run_at).toISOString() : null;
    const lastSuccessAt = row.last_success_at
      ? new Date(row.last_success_at).toISOString()
      : null;

    return {
      lastRunAt,
      lastSuccessAt,
      lastError: row.last_error ?? null,
      stale: isAlertsCronStale(lastSuccessAt, now),
    };
  } catch (error) {
    console.error(
      "[cronHealth] alerts cron heartbeat lookup failed:",
      error instanceof Error ? error.message : error,
    );
    return empty;
  }
}
