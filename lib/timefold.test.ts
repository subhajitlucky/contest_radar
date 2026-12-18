import { describe, expect, it } from "vitest";
import type { Contest } from "./contestTypes";
import {
  DEFAULT_TIMEFOLD_OPTIONS,
  buildTimefoldApiPath,
  buildTimefoldIcsPath,
  buildTimefoldPlan,
  buildTimefoldQuery,
  contestOverlapsSleepGuard,
  formatTimefoldDay,
  formatTimefoldSummary,
  formatTimefoldTime,
  formatTimefoldWeek,
  getTimefoldLocalParts,
  isHourInSleepGuard,
  normalizeTimefoldOptions,
  parseTimefoldOptions,
  serializeTimefoldOptions,
  timefoldIcsFilename,
  weekKeyFromDayKey,
} from "./timefold";

const NOW = Date.parse("2026-12-16T12:00:00.000Z"); // Wednesday

function contest(
  id: string,
  startTime: string,
  endTime: string,
  overrides: Partial<Contest> = {}
): Contest {
  const start = Date.parse(startTime);
  const end = Date.parse(endTime);
  return {
    id,
    name: `Round ${id}`,
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime,
    endTime,
    duration: Math.round((end - start) / 60_000),
    type: "Div. 2",
    url: `https://codeforces.com/contest/${id}`,
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...overrides,
  };
}

const BASE_OPTIONS = {
  timeZone: "UTC",
  platforms: ["codeforces", "leetcode", "atcoder"],
  weeklyCap: 4,
  dailyMinutes: 300,
  maxPerDay: 2,
  upsolveMinutes: 0,
  sleepGuard: { enabled: true, startHour: 23, endHour: 7 },
  restDay: null,
} as const;

describe("normalizeTimefoldOptions", () => {
  it("returns stable defaults for empty input", () => {
    expect(normalizeTimefoldOptions()).toEqual(DEFAULT_TIMEFOLD_OPTIONS);
  });

  it("clamps numeric bounds, validates timezone, and treats empty platforms as all", () => {
    const normalized = normalizeTimefoldOptions({
      timeZone: "Mars/Olympus",
      days: 99,
      platforms: ["bogus", "__proto__", " Codeforces "],
      weeklyCap: 0,
      dailyMinutes: 10_000,
      maxPerDay: 50,
      upsolveMinutes: -10,
      sleepGuard: { enabled: false, startHour: 99, endHour: -2 },
      restDay: 9,
    });

    expect(normalized.timeZone).toBe(DEFAULT_TIMEFOLD_OPTIONS.timeZone);
    expect(normalized.days).toBe(30);
    expect(normalized.platforms).toEqual(["codeforces"]);
    expect(normalized.weeklyCap).toBe(1);
    expect(normalized.dailyMinutes).toBe(720);
    expect(normalized.maxPerDay).toBe(4);
    expect(normalized.upsolveMinutes).toBe(0);
    expect(normalized.sleepGuard).toEqual({
      enabled: false,
      startHour: 23,
      endHour: 0,
    });
    expect(normalized.restDay).toBeNull();

    expect(
      normalizeTimefoldOptions({ platforms: [] }).platforms
    ).toEqual(["codeforces", "leetcode", "codechef", "atcoder", "hackerrank"]);
  });
});

describe("timefold query helpers", () => {
  it("round-trips options through search params", () => {
    const input = {
      timeZone: "America/New_York",
      days: 7,
      platforms: ["leetcode", "codeforces"],
      weeklyCap: 3,
      dailyMinutes: 240,
      maxPerDay: 2,
      upsolveMinutes: 45,
      sleepGuard: { enabled: false, startHour: 22, endHour: 6 },
      restDay: 7,
    };
    const query = buildTimefoldQuery(input);
    const parsed = parseTimefoldOptions(new URLSearchParams(query));
    expect(parsed).toEqual(normalizeTimefoldOptions(input));
    expect(buildTimefoldApiPath(input)).toBe(`/api/timefold?${query}`);
    expect(buildTimefoldIcsPath(input)).toBe(`/api/timefold.ics?${query}`);
    expect(timefoldIcsFilename(input)).toBe("contestradar-timefold-7d.ics");
  });

  it("accepts repeated/comma platform params and boolean spellings", () => {
    const params = new URLSearchParams(
      "platform=leetcode,codeforces&platform=atcoder&sleepGuard=off&restDay=2&days=010"
    );
    const parsed = parseTimefoldOptions(params);
    expect(parsed.platforms).toEqual(["codeforces", "leetcode", "atcoder"]);
    expect(parsed.sleepGuard.enabled).toBe(false);
    expect(parsed.restDay).toBe(2);
    expect(parsed.days).toBe(10);
  });

  it("serializes a normalized query deterministically", () => {
    const params = serializeTimefoldOptions({
      timeZone: "UTC",
      days: 14,
      platforms: ["leetcode", "codeforces"],
      weeklyCap: 4,
      dailyMinutes: 180,
      maxPerDay: 1,
      upsolveMinutes: 30,
      sleepGuard: { enabled: true, startHour: 23, endHour: 7 },
      restDay: null,
    });
    expect(params.get("platforms")).toBe("codeforces,leetcode");
    expect(params.get("restDay")).toBeNull();
    expect(params.get("sleepGuard")).toBe("1");
    expect(params.get("upsolveMinutes")).toBe("30");
  });
});

describe("local time helpers", () => {
  it("computes local day, week, weekday, hour in another timezone", () => {
    const parts = getTimefoldLocalParts("2026-12-16T20:00:00.000Z", "Asia/Kolkata");
    expect(parts).toMatchObject({
      dayKey: "2026-12-17",
      weekKey: "2026-12-14",
      weekday: 4,
      hour: 1,
      minute: 30,
      minutesOfDay: 90,
    });
  });

  it("formats day, week, and time labels and MS week boundaries", () => {
    expect(formatTimefoldDay("2026-12-17")).toBe("Thu, Dec 17");
    expect(formatTimefoldWeek("2026-12-14")).toBe("Dec 14 – Dec 20");
    expect(formatTimefoldTime("2026-12-17T14:05:00.000Z", "UTC")).toBe("2:05 PM");
    expect(weekKeyFromDayKey("2026-12-20")).toBe("2026-12-14"); // Sunday rolls back to Monday
    expect(weekKeyFromDayKey("2026-12-21")).toBe("2026-12-21");
  });
});

describe("sleep guard and rest day", () => {
  it("checks wrapped local-hour windows", () => {
    const guard = { enabled: true, startHour: 23, endHour: 7 };
    expect(isHourInSleepGuard(23, guard)).toBe(true);
    expect(isHourInSleepGuard(2, guard)).toBe(true);
    expect(isHourInSleepGuard(7, guard)).toBe(false);
    expect(isHourInSleepGuard(22, guard)).toBe(false);
    expect(
      isHourInSleepGuard(23, { enabled: true, startHour: 5, endHour: 5 })
    ).toBe(false);
    expect(
      isHourInSleepGuard(12, { enabled: true, startHour: 13, endHour: 15 })
    ).toBe(false);
  });

  it("detects contests overlapping the sleep window, including overnight edges", () => {
    const guard = { enabled: true, startHour: 23, endHour: 7 };
    expect(
      contestOverlapsSleepGuard(
        { startTime: "2026-12-17T22:30:00Z", endTime: "2026-12-17T23:10:00Z" },
        guard,
        "UTC"
      )
    ).toBe(true);
    expect(
      contestOverlapsSleepGuard(
        { startTime: "2026-12-17T21:00:00Z", endTime: "2026-12-17T23:00:00Z" },
        guard,
        "UTC"
      )
    ).toBe(false);
    expect(
      contestOverlapsSleepGuard(
        { startTime: "2026-12-18T06:00:00Z", endTime: "2026-12-18T07:00:00Z" },
        guard,
        "UTC"
      )
    ).toBe(true);
    expect(
      contestOverlapsSleepGuard(
        { startTime: "2026-12-18T07:00:00Z", endTime: "2026-12-18T09:00:00Z" },
        guard,
        "UTC"
      )
    ).toBe(false);
    // 17:30Z is 23:00 IST.
    expect(
      contestOverlapsSleepGuard(
        { startTime: "2026-12-17T17:30:00Z", endTime: "2026-12-17T18:30:00Z" },
        guard,
        "Asia/Kolkata"
      )
    ).toBe(true);
  });

  it("excludes rounds on the rest day using local weekday and records reasons", () => {
    const contests = [
      // 20:00Z Wed = 01:30 Thu in IST.
      contest("thu-ist", "2026-12-16T20:00:00Z", "2026-12-16T21:00:00Z"),
      contest("fri", "2026-12-18T14:00:00Z", "2026-12-18T15:00:00Z"),
      contest("sleepy", "2026-12-17T23:10:00Z", "2026-12-18T00:10:00Z"),
    ];
    const plan = buildTimefoldPlan(
      contests,
      {
        ...BASE_OPTIONS,
        timeZone: "Asia/Kolkata",
        restDay: 4,
      },
      NOW
    );
    expect(plan.selected.map((item) => item.contest.id)).toEqual(["fri"]);
    expect(plan.guarded.map((item) => [item.contest.id, item.reason])).toEqual(
      expect.arrayContaining([
        ["thu-ist", "rest-day"],
        ["sleepy", "sleep-window"],
      ])
    );

    // In UTC the 20:00Z round is still Wednesday, so it is allowed.
    const utcPlan = buildTimefoldPlan(
      contests.slice(0, 1),
      { ...BASE_OPTIONS, restDay: 4, sleepGuard: { enabled: false, startHour: 23, endHour: 7 } },
      NOW
    );
    expect(utcPlan.selected.map((item) => item.contest.id)).toEqual(["thu-ist"]);
  });
});

describe("buildTimefoldPlan", () => {
  it("selects a clash-free plan and explains overlap skips", () => {
    const contests = [
      contest("long", "2026-12-17T14:00:00Z", "2026-12-17T16:00:00Z"),
      contest("short", "2026-12-17T14:00:00Z", "2026-12-17T15:00:00Z", {
        name: "Short round",
      }),
    ];
    const plan = buildTimefoldPlan(contests, BASE_OPTIONS, NOW);

    expect(plan.selected.map((item) => item.contest.id)).toEqual(["short"]);
    expect(plan.totals.clashesDodged).toBe(1);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0]).toMatchObject({
      key: "codeforces:long",
      reason: "overlap",
      blockedBy: ["codeforces:short"],
    });
    expect(plan.selected[0].reasons).toContain("short round");
    expect(plan.totals.selectedCount).toBe(1);
    expect(plan.totals.eligibleCount).toBe(2);
  });

  it("enforces weekly cap, max per day, and daily minute budget", () => {
    const contests = [
      contest("thu", "2026-12-17T14:00:00Z", "2026-12-17T15:00:00Z"),
      contest("fri", "2026-12-18T14:00:00Z", "2026-12-18T15:00:00Z"),
      contest("sat", "2026-12-19T14:00:00Z", "2026-12-19T15:00:00Z"),
    ];
    const capPlan = buildTimefoldPlan(
      contests,
      { ...BASE_OPTIONS, weeklyCap: 2, maxPerDay: 1 },
      NOW
    );
    expect(capPlan.selected.map((item) => item.contest.id)).toEqual(["thu", "sat"]);
    expect(capPlan.skipped.find((item) => item.contest.id === "fri")?.reason).toBe(
      "weekly-cap"
    );

    const sameDay = [
      contest("a", "2026-12-17T10:00:00Z", "2026-12-17T11:00:00Z"),
      contest("b", "2026-12-17T14:00:00Z", "2026-12-17T15:00:00Z"),
    ];
    const dayCapPlan = buildTimefoldPlan(
      sameDay,
      { ...BASE_OPTIONS, maxPerDay: 1 },
      NOW
    );
    expect(dayCapPlan.selected.map((item) => item.contest.id)).toEqual(["a"]);
    expect(dayCapPlan.skipped[0]).toMatchObject({ contest: expect.objectContaining({ id: "b" }), reason: "daily-cap" });

    const tightBudget = buildTimefoldPlan(
      sameDay,
      { ...BASE_OPTIONS, maxPerDay: 2, dailyMinutes: 180, upsolveMinutes: 60 },
      NOW
    );
    expect(tightBudget.selected.map((item) => item.contest.id)).toEqual(["a"]);
    expect(tightBudget.selected[0].budgetMinutes).toBe(120);
    expect(tightBudget.skipped[0]).toMatchObject({ reason: "daily-budget" });

    const roomyBudget = buildTimefoldPlan(
      sameDay,
      { ...BASE_OPTIONS, maxPerDay: 2, dailyMinutes: 180, upsolveMinutes: 30 },
      NOW
    );
    expect(roomyBudget.selected.map((item) => item.contest.id)).toEqual(["a", "b"]);
    expect(roomyBudget.totals.plannedMinutes).toBe(180);
  });

  it("filters by platform and ignores ended or out-of-window contests", () => {
    const contests = [
      contest("cf", "2026-12-17T14:00:00Z", "2026-12-17T15:00:00Z"),
      contest("lc", "2026-12-18T14:00:00Z", "2026-12-18T15:00:00Z", {
        platform: "LeetCode",
        platformKey: "leetcode",
        url: "https://leetcode.com/contest/weekly-1",
      }),
      contest("ended", "2026-12-15T14:00:00Z", "2026-12-15T15:00:00Z"),
      contest("far", "2027-02-01T14:00:00Z", "2027-02-01T15:00:00Z"),
    ];
    const plan = buildTimefoldPlan(
      contests,
      { ...BASE_OPTIONS, platforms: ["leetcode"], days: 7 },
      NOW
    );
    expect(plan.selected.map((item) => item.contest.id)).toEqual(["lc"]);
    expect(plan.totals.candidateCount).toBe(1);
  });

  it("scores weekends and prefers rarer platforms as tie-breakers", () => {
    const weekendVsWeekday = [
      contest("sat", "2026-12-19T14:00:00Z", "2026-12-19T15:00:00Z"),
      contest("fri", "2026-12-18T14:00:00Z", "2026-12-18T15:00:00Z"),
    ];
    const weekendPlan = buildTimefoldPlan(
      weekendVsWeekday,
      { ...BASE_OPTIONS, platforms: ["codeforces"], weeklyCap: 1, dailyMinutes: 120, maxPerDay: 1 },
      NOW
    );
    const selected = weekendPlan.selected[0];
    expect(selected.contest.id).toBe("sat");
    expect(selected.reasons).toContain("weekend");
    expect(selected.reasons).toContain("short round");
    expect(selected.localDate).toBe("2026-12-19");

    const balancedPlatforms = [
      contest("cf-a", "2026-12-20T09:00:00Z", "2026-12-20T11:00:00Z"),
      contest("cf-b", "2026-12-20T12:00:00Z", "2026-12-20T14:00:00Z"),
      contest("cf-c", "2026-12-20T15:00:00Z", "2026-12-20T17:00:00Z"),
      contest("lc-rare", "2026-12-20T18:00:00Z", "2026-12-20T20:00:00Z", {
        platform: "LeetCode",
        platformKey: "leetcode",
      }),
    ];
    const rarityPlan = buildTimefoldPlan(
      balancedPlatforms,
      { ...BASE_OPTIONS, platforms: ["codeforces", "leetcode"], weeklyCap: 1, dailyMinutes: 300, maxPerDay: 2 },
      NOW
    );
    expect(rarityPlan.selected[0].contest.id).toBe("lc-rare");
    expect(rarityPlan.selected[0].reasons).toContain("rare platform");
  });

  it("returns week buckets across the window and totals", () => {
    const contests = [
      contest("one", "2026-12-17T14:00:00Z", "2026-12-17T15:00:00Z"),
      contest("two", "2026-12-24T14:00:00Z", "2026-12-24T15:30:00Z"),
    ];
    const plan = buildTimefoldPlan(
      contests,
      { ...BASE_OPTIONS, days: 14, upsolveMinutes: 30 },
      NOW
    );
    expect(plan.weeks.map((week) => week.weekKey)).toEqual([
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
    expect(plan.totals.selectedCount).toBe(2);
    expect(plan.totals.plannedMinutes).toBe(210); // (60+30) + (90+30)
    expect(plan.totals.contestMinutes).toBe(150);
    expect(plan.totals.daysCovered).toBe(2);
    expect(plan.totals.platformsUsed).toEqual(["codeforces"]);
    expect(formatTimefoldSummary(plan)).toContain("2 rounds");
  });
});
