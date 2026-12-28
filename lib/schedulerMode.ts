/**
 * Temporary free-tier protection. Revert the low-compute change as a unit
 * to restore the original schedules, worker triggers and UI notices.
 * No database or network access is needed for these decisions.
 */
export const LOW_COMPUTE_MODE = true;
export const CONTEST_REFRESH_INTERVAL_MINUTES = LOW_COMPUTE_MODE ? 60 : 15;
export const SOURCE_STALE_AFTER_MS = (LOW_COMPUTE_MODE ? 90 : 60) * 60 * 1000;

export type CronJob = "alerts" | "calendar" | "contests" | "ratings" | "digest";

/** Call ONLY after validating the cron bearer token. */
export function cronSkipReason(
  job: CronJob,
  headers: Pick<Headers, "get">,
  lowCompute = LOW_COMPUTE_MODE,
): string | null {
  if (!lowCompute) return null;

  // An already-deployed Cloudflare worker may still use the old frequent
  // schedule. GitHub/Vercel are the designated timers in budget mode.
  if (headers.get("user-agent") === "ContestRadar-Scheduler/1.0") {
    return "low-compute: legacy Cloudflare schedule disabled";
  }

  // Owner-triggered GitHub Actions remain usable. The explicit manual
  // marker never authenticates a request; the bearer token is still required.
  if (
    (job === "alerts" || job === "calendar") &&
    headers.get("x-contestradar-run-mode") !== "manual"
  ) {
    return "low-compute: automatic job paused";
  }

  return null;
}
