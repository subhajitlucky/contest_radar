import { describe, expect, it } from "vitest";
import { FRESH_WINDOW_MS, refreshFreshness } from "@/app/components/contestFreshness";

const NOW = Date.parse("2026-01-01T12:00:00.000Z");

describe("refreshFreshness", () => {
  it("never invents a time when the refresh timestamp is missing or invalid", () => {
    expect(refreshFreshness(null, NOW)).toEqual({ label: "Live sources", state: "unknown" });
    expect(refreshFreshness(undefined, NOW)).toEqual({ label: "Live sources", state: "unknown" });
    expect(refreshFreshness("not-a-date", NOW)).toEqual({ label: "Live sources", state: "unknown" });
  });

  it("formats recent refreshes as relative minutes", () => {
    expect(refreshFreshness(new Date(NOW - 20_000).toISOString(), NOW)).toEqual({
      label: "Sources refreshed just now",
      state: "fresh",
    });
    expect(refreshFreshness(new Date(NOW - 4 * 60_000).toISOString(), NOW)).toEqual({
      label: "Sources refreshed 4m ago",
      state: "fresh",
    });
  });

  it("switches to hours and days for older refreshes", () => {
    expect(refreshFreshness(new Date(NOW - 2 * 3_600_000).toISOString(), NOW)).toEqual({
      label: "Sources refreshed 2h ago",
      state: "stale",
    });
    expect(refreshFreshness(new Date(NOW - 3 * 86_400_000).toISOString(), NOW)).toEqual({
      label: "Sources refreshed 3d ago",
      state: "stale",
    });
  });

  it("marks refreshes older than the freshness window as stale and clamps future clocks", () => {
    expect(
      refreshFreshness(new Date(NOW - FRESH_WINDOW_MS).toISOString(), NOW).state,
    ).toBe("fresh");
    expect(
      refreshFreshness(new Date(NOW - FRESH_WINDOW_MS - 1).toISOString(), NOW).state,
    ).toBe("stale");
    expect(refreshFreshness(new Date(NOW + 60_000).toISOString(), NOW)).toEqual({
      label: "Sources refreshed just now",
      state: "fresh",
    });
  });
});
