import { describe, expect, it } from "vitest";
import { cronSkipReason, CONTEST_REFRESH_INTERVAL_MINUTES, SOURCE_STALE_AFTER_MS, type CronJob } from "./schedulerMode";

describe("low-compute cron admission", () => {
  const allJobs: CronJob[] = ["alerts", "calendar", "contests", "ratings", "digest"];

  it("skips every legacy Cloudflare timer before any database work", () => {
    const headers = new Headers({ "User-Agent": "ContestRadar-Scheduler/1.0" });
    for (const job of allJobs) expect(cronSkipReason(job, headers)).toContain("legacy Cloudflare");
  });

  it("pauses automated reminders and calendar sync without blocking manual dispatch", () => {
    for (const job of ["alerts", "calendar"] as const) {
      expect(cronSkipReason(job, new Headers())).toContain("automatic job paused");
      expect(cronSkipReason(job, new Headers({ "x-contestradar-run-mode": "manual" }))).toBeNull();
    }
  });

  it("preserves authorized scheduled contest refresh, ratings and digest", () => {
    for (const job of ["contests", "ratings", "digest"] as const) {
      expect(cronSkipReason(job, new Headers({ "User-Agent": "vercel-cron/1.0" }))).toBeNull();
    }
    expect(CONTEST_REFRESH_INTERVAL_MINUTES).toBe(60);
    expect(SOURCE_STALE_AFTER_MS).toBe(90 * 60 * 1000);
  });

  it("restores all admission behavior when low-compute mode is off", () => {
    for (const job of allJobs) {
      expect(cronSkipReason(job, new Headers({ "User-Agent": "ContestRadar-Scheduler/1.0" }), false)).toBeNull();
    }
  });
});
