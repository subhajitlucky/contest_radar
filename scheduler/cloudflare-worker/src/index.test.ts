import { describe, expect, it } from "vitest";
import { dueJobs } from "./index";

describe("scheduler dueJobs", () => {
  it("always runs the alert sender", () => {
    expect(dueJobs(new Date("2026-12-18T12:05:00.000Z"))).toEqual(["/api/alerts/cron"]);
  });

  it("runs contest refresh and calendar sync every 15 minutes", () => {
    expect(dueJobs(new Date("2026-12-18T12:15:00.000Z"))).toEqual([
      "/api/alerts/cron",
      "/api/cron/refresh-contests",
      "/api/cron/calendar-sync",
    ]);
  });

  it("runs six-hour ratings at minute 0", () => {
    expect(dueJobs(new Date("2026-12-18T12:00:00.000Z"))).toEqual([
      "/api/alerts/cron",
      "/api/cron/refresh-contests",
      "/api/cron/calendar-sync",
      "/api/ratings/refresh",
    ]);
  });

  it("runs the weekly digest on Monday 04:00 UTC", () => {
    expect(dueJobs(new Date("2026-12-21T04:00:00.000Z"))).toEqual([
      "/api/alerts/cron",
      "/api/cron/refresh-contests",
      "/api/cron/calendar-sync",
      "/api/alerts/digest",
    ]);
  });
});
