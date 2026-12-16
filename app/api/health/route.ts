import { NextResponse } from "next/server";
import { readSourceHealth } from "@/lib/contestStore";
import { getPool, isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

const STALE_AFTER_MS = 60 * 60 * 1000;
const FAILURE_THRESHOLD = 3;
const ALERTS_CRON_STALE_AFTER_MS = 30 * 60 * 1000;
const ALERTS_CRON_KEY = "alerts-cron";

interface AlertsCronHealth {
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  stale: boolean;
}

async function readAlertsCronHealth(now: number): Promise<AlertsCronHealth> {
  const empty: AlertsCronHealth = {
    lastRunAt: null,
    lastSuccessAt: null,
    lastError: null,
    stale: false,
  };

  try {
    const result = await getPool().query<{
      last_run_at: Date | string | null;
      last_success_at: Date | string | null;
      last_error: string | null;
    }>(
      `SELECT last_run_at, last_success_at, last_error
       FROM cron_heartbeats
       WHERE key = $1`,
      [ALERTS_CRON_KEY]
    );
    const row = result.rows[0];
    if (!row) return empty;

    const lastRunAt = row.last_run_at
      ? new Date(row.last_run_at).toISOString()
      : null;
    const lastSuccessAt = row.last_success_at
      ? new Date(row.last_success_at).toISOString()
      : null;
    const stale =
      lastSuccessAt !== null &&
      now - new Date(lastSuccessAt).getTime() > ALERTS_CRON_STALE_AFTER_MS;

    return {
      lastRunAt,
      lastSuccessAt,
      lastError: row.last_error ?? null,
      stale,
    };
  } catch (error) {
    console.error("[API/health] alerts cron heartbeat lookup failed:", error);
    return empty;
  }
}

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, status: "unconfigured", error: "DATABASE_URL is not configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const now = Date.now();
    const [sources, alertsCron] = await Promise.all([
      readSourceHealth(),
      readAlertsCronHealth(now),
    ]);
    const stale = sources.filter(
      (source) =>
        !source.lastSuccessAt ||
        now - new Date(source.lastSuccessAt).getTime() > STALE_AFTER_MS,
    );
    const failing = sources.filter(
      (source) => source.consecutiveFailures >= FAILURE_THRESHOLD,
    );
    const ok = sources.length > 0 && stale.length === 0 && failing.length === 0;

    return NextResponse.json(
      {
        ok,
        status: ok ? "ok" : "degraded",
        lastRefresh: sources
          .map((source) => source.lastSuccessAt)
          .filter((value): value is string => Boolean(value))
          .sort()
          .at(-1) ?? null,
        stale: stale.map((source) => source.sourceKey),
        failing: failing.map((source) => source.sourceKey),
        sources: sources.map((source) => ({
          source: source.sourceKey,
          lastSuccessAt: source.lastSuccessAt,
          latencyMs: source.latencyMs,
          consecutiveFailures: source.consecutiveFailures,
        })),
        alertsCron,
        timestamp: new Date().toISOString(),
      },
      {
        status: ok ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    console.error("[API/health] Error:", error);
    return NextResponse.json(
      {
        ok: false,
        status: "error",
        error: "Health check failed",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
