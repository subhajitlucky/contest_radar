import { describe, expect, it } from "vitest";
import { ALERTS_CRON_STALE_AFTER_MS, isAlertsCronStale } from "./cronHealth";

describe("alert cron staleness", () => {
  const now = Date.parse("2026-12-18T12:00:00.000Z");

  it("treats a recent success as healthy", () => {
    expect(isAlertsCronStale("2026-12-18T11:45:00.000Z", now)).toBe(false);
  });

  it("flags a success older than the threshold as stale", () => {
    expect(
      isAlertsCronStale(
        new Date(now - ALERTS_CRON_STALE_AFTER_MS - 1).toISOString(),
        now,
      ),
    ).toBe(true);
  });

  it("does not flag a missing or malformed heartbeat as stale", () => {
    expect(isAlertsCronStale(null, now)).toBe(false);
    expect(isAlertsCronStale("not-a-date", now)).toBe(false);
  });
});
