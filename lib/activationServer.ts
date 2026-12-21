import { EMPTY_ACTIVATION_FACTS, type ActivationFacts } from "./activation";
import { getPool, isDatabaseConfigured } from "./db";
import { isMissingRelationError } from "./performanceStore";

function logFailure(label: string, error: unknown): void {
  if (isMissingRelationError(error)) return;
  console.error(
    `[activation] ${label} lookup failed:`,
    error instanceof Error ? error.message : error
  );
}

function toCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

async function safeCount(label: string, sql: string, userId: string): Promise<number> {
  try {
    const result = await getPool().query<{ count: number | string }>(sql, [userId]);
    return toCount(result.rows[0]?.count);
  } catch (error) {
    logFailure(label, error);
    return 0;
  }
}

/**
 * Loads first-run activation facts for one signed-in user.
 *
 * Every table lookup fails closed to a pending state so a missing migration
 * (for example `agent_runs` on an older deployment) never breaks `/dashboard`.
 */
export async function loadActivationFacts(userId: string): Promise<ActivationFacts> {
  if (!isDatabaseConfigured()) return { ...EMPTY_ACTIVATION_FACTS };

  const pool = getPool();

  const cfHandlePromise = (async (): Promise<string | null> => {
    try {
      const result = await pool.query<{ cf_handle: string | null }>(
        "SELECT cf_handle FROM users WHERE id = $1",
        [userId]
      );
      return result.rows[0]?.cf_handle ?? null;
    } catch (error) {
      logFailure("Codeforces handle", error);
      return null;
    }
  })();

  const platformHandlesPromise = (async (): Promise<{
    count: number;
    codeforcesHandle: string | null;
  }> => {
    try {
      const result = await pool.query<{
        count: number | string;
        codeforces_handle: string | null;
      }>(
        `SELECT COUNT(*)::int AS count,
                MAX(handle) FILTER (WHERE platform = 'codeforces') AS codeforces_handle
           FROM user_platform_handles
          WHERE user_id = $1`,
        [userId]
      );
      const row = result.rows[0];
      return {
        count: toCount(row?.count),
        codeforcesHandle: row?.codeforces_handle ?? null,
      };
    } catch (error) {
      logFailure("platform handles", error);
      return { count: 0, codeforcesHandle: null };
    }
  })();

  const [
    cfHandle,
    platformHandles,
    confirmedAlertSubscriptions,
    pushSubscriptions,
    agentRuns,
  ] = await Promise.all([
    cfHandlePromise,
    platformHandlesPromise,
    safeCount(
      "confirmed alert subscriptions",
      "SELECT COUNT(*)::int AS count FROM alert_subscriptions WHERE user_id = $1 AND confirmed = TRUE",
      userId
    ),
    safeCount(
      "push subscriptions",
      "SELECT COUNT(*)::int AS count FROM push_subscriptions WHERE user_id = $1",
      userId
    ),
    safeCount(
      "agent runs",
      "SELECT COUNT(*)::int AS count FROM agent_runs WHERE user_id = $1",
      userId
    ),
  ]);

  return {
    cfHandle,
    codeforcesPlatformHandle: platformHandles.codeforcesHandle,
    platformHandleCount: platformHandles.count,
    confirmedAlertSubscriptions,
    pushSubscriptions,
    agentRuns,
  };
}
