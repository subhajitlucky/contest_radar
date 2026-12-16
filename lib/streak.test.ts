import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getWeekStreaks } from "./streak";

const NOW = new Date("2026-01-14T12:00:00.000Z"); // Wednesday, ISO week 2026-W03

function utcSeconds(year: number, monthIndex: number, day: number): number {
  return Date.UTC(year, monthIndex, day) / 1000;
}

describe("getWeekStreaks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns zero for an empty history", () => {
    expect(getWeekStreaks([])).toEqual({ current: 0, longest: 0 });
  });

  it("counts consecutive weeks ending now", () => {
    const timestamps = [
      utcSeconds(2026, 0, 14), // current week (2026-W03)
      utcSeconds(2026, 0, 7), // 2026-W02
      utcSeconds(2025, 11, 31), // 2026-W01
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 3, longest: 3 });
  });

  it("falls back to last week when the current week has no history", () => {
    const timestamps = [
      utcSeconds(2026, 0, 7), // 2026-W02
      utcSeconds(2025, 11, 31), // 2026-W01
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 2, longest: 2 });
  });

  it("counts normal consecutive weeks even when they are in the past", () => {
    const timestamps = [
      utcSeconds(2021, 0, 4), // 2021-W01
      utcSeconds(2021, 0, 11), // 2021-W02
      utcSeconds(2021, 0, 18), // 2021-W03
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 0, longest: 3 });
  });

  it("counts consecutive weeks across an ISO 53-week year boundary (2020-W53 to 2021-W01)", () => {
    const timestamps = [
      utcSeconds(2020, 11, 28), // 2020-W53
      utcSeconds(2021, 0, 4), // 2021-W01
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 0, longest: 2 });
  });

  it("handles longer streaks spanning 2020-W52, 2020-W53, 2021-W01, and 2021-W02", () => {
    const timestamps = [
      utcSeconds(2020, 11, 21), // 2020-W52
      utcSeconds(2020, 11, 28), // 2020-W53
      utcSeconds(2021, 0, 4), // 2021-W01
      utcSeconds(2021, 0, 11), // 2021-W02
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 0, longest: 4 });
  });

  it("tracks current and longest streaks independently across gaps", () => {
    const timestamps = [
      utcSeconds(2026, 0, 14), // current week (2026-W03)
      utcSeconds(2026, 0, 7), // 2026-W02
      utcSeconds(2025, 11, 31), // 2026-W01
      utcSeconds(2025, 11, 10), // 2025-W50 (gap)
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 3, longest: 3 });
  });

  it("ignores duplicate contests in the same week", () => {
    const timestamps = [
      utcSeconds(2026, 0, 12), // Monday of current week
      utcSeconds(2026, 0, 15), // Thursday of current week
    ];
    expect(getWeekStreaks(timestamps)).toEqual({ current: 1, longest: 1 });
  });
});
