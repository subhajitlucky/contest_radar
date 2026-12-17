import { describe, expect, it } from "vitest";
import type { Contest } from "./contestTypes";
import {
  CALENDAR_DAY_MS,
  DEFAULT_CALENDAR_PREFS,
  buildCalendarFeedMeta,
  buildCalendarFeedPath,
  buildCalendarFeedQuery,
  buildClashMap,
  computeCalendarSelection,
  contestDurationMinutes,
  contestsOverlap,
  detectClashes,
  filterCalendarContests,
  formatMinutesCompact,
  intervalsOverlap,
  isContestInWindow,
  normalizeCalendarPrefs,
  normalizePlatforms,
  parseCalendarFeedParams,
  parseCalendarPrefs,
  parseFeedDays,
  parseFeedPlatforms,
  pickConflictFreeContests,
  serializeCalendarPrefs,
  suggestConflictFreeExclusions,
  summarizeContests,
} from "./calendarPlan";

const NOW = new Date("2026-12-16T12:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

function makeContest(overrides: Partial<Contest> & { key?: string } = {}): Contest {
  const { key, ...rest } = overrides;
  const startTime = rest.startTime ?? "2026-12-17T10:00:00.000Z";
  const endTime =
    rest.endTime ?? new Date(Date.parse(startTime) + 2 * HOUR_MS).toISOString();

  return {
    id: key ?? "round-1",
    name: "Round 1",
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime,
    endTime,
    duration: Math.round((Date.parse(endTime) - Date.parse(startTime)) / 60_000),
    type: "Div. 2",
    url: "https://codeforces.com/contest/1",
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...rest,
  };
}

function at(day: number, hour: number, minute = 0): string {
  return new Date(
    Date.parse("2026-12-16T00:00:00.000Z") +
      day * CALENDAR_DAY_MS +
      hour * HOUR_MS +
      minute * 60_000
  ).toISOString();
}

describe("normalizePlatforms", () => {
  it("validates keys with Object.hasOwn, trims, dedupes and sorts canonically", () => {
    expect(
      normalizePlatforms([
        " LeetCode ",
        "codeforces",
        "leetcode",
        "bogus",
        "__proto__",
        "constructor",
        "toString",
      ])
    ).toEqual(["codeforces", "leetcode"]);
  });

  it("returns an empty array for null, undefined or empty input", () => {
    expect(normalizePlatforms(null)).toEqual([]);
    expect(normalizePlatforms(undefined)).toEqual([]);
    expect(normalizePlatforms([])).toEqual([]);
  });
});

describe("parseFeedPlatforms and parseCalendarFeedParams", () => {
  it("supports repeated platform params", () => {
    const params = new URLSearchParams("platform=leetcode&platform=codeforces");
    expect(parseFeedPlatforms(params)).toEqual(["codeforces", "leetcode"]);
  });

  it("supports comma-separated platforms params and combines both styles", () => {
    const params = new URLSearchParams(
      "platform=leetcode&platforms=atcoder,codeforces&platforms=bogus,__proto__"
    );
    expect(parseFeedPlatforms(params)).toEqual([
      "codeforces",
      "leetcode",
      "atcoder",
    ]);
  });

  it("keeps legacy single-platform behaviour and ignores invalid values", () => {
    expect(parseCalendarFeedParams(new URLSearchParams("platform=codeforces"))).toEqual({
      platforms: ["codeforces"],
      days: null,
    });

    expect(parseCalendarFeedParams(new URLSearchParams("platform=not-real"))).toEqual({
      platforms: null,
      days: null,
    });

    expect(
      parseCalendarFeedParams(new URLSearchParams("platform=codeforces&platform=__proto__"))
    ).toEqual({
      platforms: ["codeforces"],
      days: null,
    });

    expect(parseCalendarFeedParams(new URLSearchParams(""))).toEqual({
      platforms: null,
      days: null,
    });
  });

  it("parses and clamps days", () => {
    expect(parseFeedDays("7")).toBe(7);
    expect(parseFeedDays("30")).toBe(30);
    expect(parseFeedDays("90")).toBe(90);
    expect(parseFeedDays("0")).toBe(1);
    expect(parseFeedDays("-5")).toBe(1);
    expect(parseFeedDays("999")).toBe(365);
    expect(parseFeedDays("30.9")).toBe(30);
    expect(parseFeedDays(" 14 ")).toBe(14);
    expect(parseFeedDays("abc")).toBeNull();
    expect(parseFeedDays("Infinity")).toBeNull();
    expect(parseFeedDays("")).toBeNull();
    expect(parseFeedDays(null)).toBeNull();
    expect(parseFeedDays(undefined)).toBeNull();
  });

  it("reads platforms, platforms list and days together", () => {
    const params = new URLSearchParams(
      "platforms=leetcode,codeforces&days=7&platform=atcoder"
    );
    expect(parseCalendarFeedParams(params)).toEqual({
      platforms: ["codeforces", "leetcode", "atcoder"],
      days: 7,
    });
  });
});

describe("isContestInWindow", () => {
  it("includes live contests and excludes ended ones", () => {
    const live = makeContest({
      startTime: new Date(NOW.getTime() - HOUR_MS).toISOString(),
      endTime: new Date(NOW.getTime() + HOUR_MS).toISOString(),
    });
    const ended = makeContest({
      startTime: new Date(NOW.getTime() - 3 * HOUR_MS).toISOString(),
      endTime: new Date(NOW.getTime() - 1).toISOString(),
    });
    const endsNow = makeContest({
      startTime: new Date(NOW.getTime() - 2 * HOUR_MS).toISOString(),
      endTime: NOW.toISOString(),
    });

    expect(isContestInWindow(live, 7, NOW)).toBe(true);
    expect(isContestInWindow(ended, 7, NOW)).toBe(false);
    expect(isContestInWindow(endsNow, 7, NOW)).toBe(true);
  });

  it("includes starts up to the window end and excludes later starts", () => {
    const windowEnd = NOW.getTime() + 7 * CALENDAR_DAY_MS;
    const exact = makeContest({
      startTime: new Date(windowEnd).toISOString(),
      endTime: new Date(windowEnd + HOUR_MS).toISOString(),
    });
    const tooLate = makeContest({
      startTime: new Date(windowEnd + 1).toISOString(),
      endTime: new Date(windowEnd + HOUR_MS).toISOString(),
    });

    expect(isContestInWindow(exact, 7, NOW)).toBe(true);
    expect(isContestInWindow(tooLate, 7, NOW)).toBe(false);
    expect(isContestInWindow(tooLate, 30, NOW)).toBe(true);
  });

  it("rejects invalid dates", () => {
    expect(
      isContestInWindow(
        { startTime: "not-a-date", endTime: NOW.toISOString() },
        7,
        NOW
      )
    ).toBe(false);
  });
});

describe("filterCalendarContests", () => {
  const contests = [
    makeContest({ key: "cf-live", platformKey: "codeforces", platform: "Codeforces", startTime: at(0, 11), endTime: at(0, 14) }),
    makeContest({ key: "lc-2d", platformKey: "leetcode", platform: "LeetCode", startTime: at(2, 10), endTime: at(2, 12) }),
    makeContest({ key: "cc-10d", platformKey: "codechef", platform: "CodeChef", startTime: at(10, 10), endTime: at(10, 12) }),
    makeContest({ key: "ac-45d", platformKey: "atcoder", platform: "AtCoder", startTime: at(45, 10), endTime: at(45, 12) }),
    makeContest({ key: "cf-ended", platformKey: "codeforces", platform: "Codeforces", startTime: at(-2, 10), endTime: at(-2, 12) }),
  ];

  it("filters by multiple selected platforms", () => {
    const result = filterCalendarContests(contests, {
      platforms: ["leetcode", "codeforces"],
      days: 30,
      now: NOW,
    });
    expect(result.map((contest) => contest.id)).toEqual(["cf-live", "lc-2d"]);
  });

  it("treats null as all platforms and an empty selection as none", () => {
    const all = filterCalendarContests(contests, { platforms: null, days: 7, now: NOW });
    expect(all.map((contest) => contest.id)).toEqual(["cf-live", "lc-2d"]);

    const none = filterCalendarContests(contests, { platforms: [], days: 30, now: NOW });
    expect(none).toEqual([]);

    const invalidOnly = filterCalendarContests(contests, {
      platforms: ["bogus", "__proto__"],
      days: 30,
      now: NOW,
    });
    expect(invalidOnly).toEqual([]);
  });

  it("applies 7/30/90 day windows from now, including live rounds", () => {
    const seven = filterCalendarContests(contests, { days: 7, now: NOW });
    expect(seven.map((contest) => contest.id)).toEqual(["cf-live", "lc-2d"]);

    const thirty = filterCalendarContests(contests, { days: 30, now: NOW });
    expect(thirty.map((contest) => contest.id)).toEqual(["cf-live", "lc-2d", "cc-10d"]);

    const ninety = filterCalendarContests(contests, { days: 90, now: NOW });
    expect(ninety.map((contest) => contest.id)).toEqual([
      "cf-live",
      "lc-2d",
      "cc-10d",
      "ac-45d",
    ]);
  });

  it("filters by favorite keys only when favoritesOnly is enabled", () => {
    const favoriteKeys = ["leetcode:lc-2d", "atcoder:ac-45d"];
    const favorites = filterCalendarContests(contests, {
      days: 90,
      favoritesOnly: true,
      favoriteKeys,
      now: NOW,
    });
    expect(favorites.map((contest) => contest.id)).toEqual(["lc-2d", "ac-45d"]);

    const ignored = filterCalendarContests(contests, {
      days: 7,
      favoriteKeys,
      now: NOW,
    });
    expect(ignored.map((contest) => contest.id)).toEqual(["cf-live", "lc-2d"]);

    const missingKeys = filterCalendarContests(contests, {
      days: 90,
      favoritesOnly: true,
      now: NOW,
    });
    expect(missingKeys).toEqual([]);
  });

  it("returns results sorted by start time without mutating input", () => {
    const original = [...contests];
    const result = filterCalendarContests(contests, { days: 90, now: NOW });
    expect(result[0].id).toBe("cf-live");
    expect(contests).toEqual(original);
  });

  it("supports disabling the window with days: null for feeds", () => {
    const result = filterCalendarContests(contests, { platforms: ["codeforces"], days: null, now: NOW });
    expect(result.map((contest) => contest.id)).toEqual(["cf-ended", "cf-live"]);
  });
});

describe("overlap detection", () => {
  it("uses strict half-open interval overlap", () => {
    const a = { startMs: 10, endMs: 12 };
    const b = { startMs: 11, endMs: 13 };
    const touching = { startMs: 12, endMs: 14 };
    expect(intervalsOverlap(a, b)).toBe(true);
    expect(intervalsOverlap(a, touching)).toBe(false);
    expect(intervalsOverlap(touching, a)).toBe(false);
  });

  it("reports overlap duration in minutes, ignores touching intervals", () => {
    const a = makeContest({ key: "a", startTime: at(1, 10), endTime: at(1, 12) });
    const b = makeContest({
      key: "b",
      platformKey: "leetcode",
      platform: "LeetCode",
      startTime: at(1, 11, 15),
      endTime: at(1, 13),
    });
    const c = makeContest({
      key: "c",
      platformKey: "codechef",
      platform: "CodeChef",
      startTime: at(1, 12),
      endTime: at(1, 13),
    });

    const clashes = detectClashes([c, b, a]);
    expect(clashes).toHaveLength(2);
    expect(clashes[0]).toMatchObject({
      aKey: "codeforces:a",
      bKey: "leetcode:b",
      overlapMinutes: 45,
    });
    expect(clashes[1]).toMatchObject({
      aKey: "leetcode:b",
      bKey: "codechef:c",
      overlapMinutes: 60,
    });
    expect(contestsOverlap(a, c)).toBe(false);
  });

  it("handles containment and three-way overlaps with every pair", () => {
    const outer = makeContest({ key: "outer", startTime: at(1, 10), endTime: at(1, 14) });
    const inner = makeContest({ key: "inner", startTime: at(1, 11), endTime: at(1, 12) });
    expect(detectClashes([outer, inner])).toMatchObject([
      { aKey: "codeforces:outer", bKey: "codeforces:inner", overlapMinutes: 60 },
    ]);

    const x = makeContest({ key: "x", startTime: at(1, 10), endTime: at(1, 12) });
    const y = makeContest({ key: "y", startTime: at(1, 10, 30), endTime: at(1, 11, 30) });
    const z = makeContest({ key: "z", startTime: at(1, 11), endTime: at(1, 13) });
    const pairs = detectClashes([x, y, z]).map(
      (clash) => `${clash.aKey}|${clash.bKey}|${clash.overlapMinutes}`
    );
    expect(pairs).toEqual([
      "codeforces:x|codeforces:y|60",
      "codeforces:x|codeforces:z|60",
      "codeforces:y|codeforces:z|30",
    ]);
  });

  it("rounds fractional overlap minutes up and ignores invalid intervals", () => {
    const a = makeContest({ key: "a", startTime: "2026-12-17T10:00:00.000Z", endTime: "2026-12-17T11:00:00.000Z" });
    const b = makeContest({ key: "b", startTime: "2026-12-17T10:59:30.000Z", endTime: "2026-12-17T11:30:00.000Z" });
    expect(detectClashes([a, b])[0].overlapMinutes).toBe(1);

    const zero = makeContest({ key: "zero", startTime: at(1, 10), endTime: at(1, 10) });
    const invalid = makeContest({ key: "bad", startTime: "nope", endTime: "nope" });
    expect(detectClashes([a, zero, invalid])).toEqual([]);
  });

  it("builds a per-contest clash map with both directions", () => {
    const a = makeContest({ key: "a", startTime: at(1, 10), endTime: at(1, 12) });
    const b = makeContest({ key: "b", startTime: at(1, 11), endTime: at(1, 13) });
    const clashes = detectClashes([a, b]);
    const map = buildClashMap(clashes);

    expect(map.get("codeforces:a")).toEqual([{ contest: b, overlapMinutes: 60 }]);
    expect(map.get("codeforces:b")).toEqual([{ contest: a, overlapMinutes: 60 }]);
    expect(map.get("codeforces:missing")).toBeUndefined();
  });
});

describe("selection, metrics and conflict-free suggestions", () => {
  const a = makeContest({
    key: "a",
    startTime: at(1, 10),
    endTime: at(1, 11, 30),
  });
  const b = makeContest({
    key: "b",
    platformKey: "leetcode",
    platform: "LeetCode",
    startTime: at(1, 11),
    endTime: at(1, 13),
  });
  const c = makeContest({
    key: "c",
    platformKey: "codechef",
    platform: "CodeChef",
    startTime: at(2, 10),
    endTime: at(2, 10, 45),
  });

  it("defaults to keeping every contest and recomputes clashes as events are excluded", () => {
    const initial = computeCalendarSelection([a, b, c]);
    expect(initial.included.map((contest) => contest.id)).toEqual(["a", "b", "c"]);
    expect(initial.excluded).toEqual([]);
    expect(initial.clashes).toHaveLength(1);
    expect(initial.metrics.count).toBe(3);

    const resolved = computeCalendarSelection([a, b, c], ["leetcode:b"]);
    expect(resolved.included.map((contest) => contest.id)).toEqual(["a", "c"]);
    expect(resolved.excluded.map((contest) => contest.id)).toEqual(["b"]);
    expect(resolved.clashes).toEqual([]);
    expect(resolved.metrics).toEqual({
      count: 2,
      totalMinutes: 135,
      totalHours: 2.3,
      platforms: ["codeforces", "codechef"],
      platformCounts: { codeforces: 1, codechef: 1 },
    });
  });

  it("suggests exclusions that keep the maximum number of non-overlapping contests", () => {
    expect(suggestConflictFreeExclusions([c])).toEqual([]);

    const chainA = makeContest({ key: "a", startTime: at(1, 10), endTime: at(1, 12) });
    const chainB = makeContest({ key: "b", startTime: at(1, 11), endTime: at(1, 13) });
    const chainC = makeContest({ key: "c", startTime: at(1, 12), endTime: at(1, 14) });
    expect(suggestConflictFreeExclusions([chainA, chainB, chainC])).toEqual([
      "codeforces:b",
    ]);
    expect(pickConflictFreeContests([chainA, chainB, chainC]).map((contest) => contest.id)).toEqual([
      "a",
      "c",
    ]);

    const long = makeContest({ key: "long", startTime: at(3, 10), endTime: at(3, 16) });
    const short1 = makeContest({ key: "s1", startTime: at(3, 10), endTime: at(3, 11) });
    const short2 = makeContest({ key: "s2", startTime: at(3, 11), endTime: at(3, 12) });
    const short3 = makeContest({ key: "s3", startTime: at(3, 12), endTime: at(3, 13) });
    const exclusions = suggestConflictFreeExclusions([long, short1, short2, short3]);
    expect(exclusions).toEqual(["codeforces:long"]);

    const kept = [long, short1, short2, short3].filter(
      (contest) => !exclusions.includes(`codeforces:${contest.id}`)
    );
    expect(detectClashes(kept)).toEqual([]);
  });

  it("summarizes count, total hours and platform breakdown", () => {
    const metrics = summarizeContests([a, b, c]);
    expect(metrics).toEqual({
      count: 3,
      totalMinutes: 255,
      totalHours: 4.3,
      platforms: ["codeforces", "leetcode", "codechef"],
      platformCounts: { codeforces: 1, leetcode: 1, codechef: 1 },
    });
    expect(summarizeContests([])).toEqual({
      count: 0,
      totalMinutes: 0,
      totalHours: 0,
      platforms: [],
      platformCounts: {},
    });
  });

  it("falls back to the declared duration when timestamps are unusable", () => {
    expect(
      contestDurationMinutes({ startTime: "bad", endTime: "bad", duration: 75 })
    ).toBe(75);
    expect(
      contestDurationMinutes({ startTime: at(2, 10), endTime: at(2, 9), duration: 40 })
    ).toBe(40);
    expect(formatMinutesCompact(0)).toBe("0m");
    expect(formatMinutesCompact(45)).toBe("45m");
    expect(formatMinutesCompact(60)).toBe("1h");
    expect(formatMinutesCompact(90)).toBe("1h 30m");
    expect(formatMinutesCompact(120)).toBe("2h");
  });
});

describe("feed metadata and query builders", () => {
  it("keeps legacy single-platform filenames and calendar names", () => {
    expect(buildCalendarFeedMeta(null, null)).toEqual({
      filename: "contestradar.ics",
      calendarName: "ContestRadar",
    });
    expect(buildCalendarFeedMeta(["codeforces"], null)).toEqual({
      filename: "contestradar-codeforces.ics",
      calendarName: "ContestRadar Codeforces",
    });
  });

  it("includes multiple platforms and window days in canonical order", () => {
    expect(buildCalendarFeedMeta(["leetcode", "codeforces"], null)).toEqual({
      filename: "contestradar-codeforces-leetcode.ics",
      calendarName: "ContestRadar Codeforces + LeetCode",
    });
    expect(buildCalendarFeedMeta(["codeforces"], 7)).toEqual({
      filename: "contestradar-codeforces-7d.ics",
      calendarName: "ContestRadar Codeforces (next 7 days)",
    });
    expect(buildCalendarFeedMeta(null, 30)).toEqual({
      filename: "contestradar-30d.ics",
      calendarName: "ContestRadar (next 30 days)",
    });
    expect(buildCalendarFeedMeta([], 1)).toEqual({
      filename: "contestradar-1d.ics",
      calendarName: "ContestRadar (next 1 day)",
    });
    expect(buildCalendarFeedMeta(["bogus", "constructor"], 400)).toEqual({
      filename: "contestradar-365d.ics",
      calendarName: "ContestRadar (next 365 days)",
    });
  });

  it("builds canonical subscribe feed queries and paths", () => {
    expect(buildCalendarFeedQuery(["leetcode", "codeforces", "leetcode"], 30)).toBe(
      "platforms=codeforces,leetcode&days=30"
    );
    expect(buildCalendarFeedPath(["codeforces"], 7)).toBe(
      "/api/calendar.ics?platforms=codeforces&days=7"
    );
    expect(buildCalendarFeedPath(["bogus"], 0)).toBe("/api/calendar.ics?days=1");
    expect(buildCalendarFeedPath(null, 999)).toBe("/api/calendar.ics?days=365");
  });
});

describe("saved calendar preferences", () => {
  it("defaults to all platforms and 30 days", () => {
    expect(DEFAULT_CALENDAR_PREFS).toEqual({
      platforms: ["codeforces", "leetcode", "codechef", "atcoder", "hackerrank"],
      days: 30,
    });
    expect(parseCalendarPrefs(null)).toEqual(DEFAULT_CALENDAR_PREFS);
    expect(parseCalendarPrefs("not json")).toEqual(DEFAULT_CALENDAR_PREFS);
  });

  it("restores valid preferences, sanitizing keys and invalid windows", () => {
    expect(
      parseCalendarPrefs(JSON.stringify({ platforms: ["leetcode", "codeforces"], days: 7 }))
    ).toEqual({ platforms: ["codeforces", "leetcode"], days: 7 });

    expect(
      parseCalendarPrefs(JSON.stringify({ platforms: ["leetcode", "bogus"], days: 14 }))
    ).toEqual({ platforms: ["leetcode"], days: 30 });

    expect(
      parseCalendarPrefs(JSON.stringify({ platforms: [], days: 90 }))
    ).toEqual({ platforms: [], days: 90 });

    expect(parseCalendarPrefs(JSON.stringify({ platforms: "codeforces", days: "7" }))).toEqual(
      DEFAULT_CALENDAR_PREFS
    );
    expect(normalizeCalendarPrefs(null)).toEqual(DEFAULT_CALENDAR_PREFS);
  });

  it("serializes normalized preferences", () => {
    expect(
      serializeCalendarPrefs({ platforms: ["leetcode", "codeforces"], days: 90 })
    ).toBe(JSON.stringify({ platforms: ["codeforces", "leetcode"], days: 90 }));
  });
});
