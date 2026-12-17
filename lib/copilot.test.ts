import { describe, expect, it } from "vitest";
import type { Contest, PlatformName } from "@/lib/contestTypes";
import {
  COPILOT_CHECKLIST_STORAGE_KEY,
  COPILOT_UPSOLVE_STORAGE_KEY,
  UPSOLVE_ITEMS,
  buildCopilotPlan,
  buildRecap,
  buildWeeklyPlan,
  checklistScopeKey,
  classifyContest,
  classifyTier,
  deltaDirectionOf,
  evaluateFit,
  formatDelta,
  getCheckedTaskIds,
  getCheckedUpsolveIds,
  getWeekRangeLabel,
  getWeekStartKey,
  isValidCodeforcesHandle,
  parseCopilotStorage,
  recommendContests,
  toggleChecklistItem,
  toggleUpsolveItem,
  type CopilotHistoryEntry,
  type CopilotPlanInput,
} from "./copilot";

const NOW = Date.parse("2026-12-16T10:00:00.000Z"); // Wednesday
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function hoursFromNow(hours: number): string {
  return new Date(NOW + hours * HOUR).toISOString();
}

function makeContest(
  input: Pick<Contest, "id" | "name" | "platform" | "platformKey" | "startTime"> &
    Partial<Contest>,
): Contest {
  const startMs = new Date(input.startTime).getTime();
  return {
    endTime: Number.isFinite(startMs)
      ? new Date(startMs + 2 * HOUR).toISOString()
      : input.startTime,
    duration: 120,
    type: "Contest",
    url: "https://example.com/contest",
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...input,
  };
}

function cf(
  id: number,
  name: string,
  startTime: string,
  extra: Partial<Contest> = {},
): Contest {
  return makeContest({
    id,
    name,
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime,
    url: `https://codeforces.com/contest/${id}`,
    ...extra,
  });
}

function other(
  platformKey: "leetcode" | "atcoder" | "codechef" | "hackerrank",
  id: number,
  name: string,
  startTime: string,
  extra: Partial<Contest> = {},
): Contest {
  const platform: PlatformName =
    platformKey === "leetcode"
      ? "LeetCode"
      : platformKey === "atcoder"
        ? "AtCoder"
        : platformKey === "codechef"
          ? "CodeChef"
          : "HackerRank";
  return makeContest({
    id,
    name,
    platform,
    platformKey,
    startTime,
    ...extra,
  });
}

function ratingEntry(
  contestId: number,
  contestName: string,
  rank: number,
  timestampMs: number,
  oldRating: number,
  newRating: number,
): CopilotHistoryEntry {
  return {
    contestId,
    contestName,
    rank,
    timestamp: Math.floor(timestampMs / 1000),
    oldRating,
    newRating,
    delta: newRating - oldRating,
  };
}

describe("handle validation and formatting helpers", () => {
  it("accepts valid Codeforces handles", () => {
    expect(isValidCodeforcesHandle("tourist")).toBe(true);
    expect(isValidCodeforcesHandle("a.b-c_1")).toBe(true);
    expect(isValidCodeforcesHandle(" tourist ")).toBe(true);
    expect(isValidCodeforcesHandle("A".repeat(32))).toBe(true);
  });

  it("rejects invalid handles", () => {
    expect(isValidCodeforcesHandle("")).toBe(false);
    expect(isValidCodeforcesHandle("   ")).toBe(false);
    expect(isValidCodeforcesHandle("A".repeat(33))).toBe(false);
    expect(isValidCodeforcesHandle("bad handle")).toBe(false);
    expect(isValidCodeforcesHandle("bad/handle")).toBe(false);
    expect(isValidCodeforcesHandle("üser")).toBe(false);
  });

  it("formats signed rating deltas", () => {
    expect(formatDelta(42)).toBe("+42");
    expect(formatDelta(-17)).toBe("-17");
    expect(formatDelta(0)).toBe("0");
    expect(formatDelta(-0.2)).toBe("0");
  });
});

describe("classifyTier", () => {
  it("treats unrated profiles as Newcomers", () => {
    const tier = classifyTier(null);
    expect(tier.id).toBe("newcomer");
    expect(tier.label).toBe("Newcomer");
    expect(tier.level).toBe(0);
    expect(tier.rangeLabel).toBe("Under 1200");
    expect(tier.nextTier).toEqual({ label: "Pupil", minRating: 1200 });
    expect(tier.pointsToNext).toBe(1200);
    expect(classifyTier(undefined).id).toBe("newcomer");
  });

  it.each([
    [0, "newcomer", "Newcomer"],
    [1199, "newcomer", "Newcomer"],
    [1200, "pupil", "Pupil"],
    [1399, "pupil", "Pupil"],
    [1400, "specialist", "Specialist"],
    [1599, "specialist", "Specialist"],
    [1600, "expert", "Expert"],
    [1899, "expert", "Expert"],
    [1900, "candidate-master", "Candidate Master"],
    [2099, "candidate-master", "Candidate Master"],
    [2100, "master", "Master"],
    [2399, "master", "Master"],
    [2400, "grandmaster", "Grandmaster"],
    [3600, "grandmaster", "Grandmaster"],
  ])("maps rating %i to %s", (rating, id, label) => {
    const tier = classifyTier(rating);
    expect(tier.id).toBe(id);
    expect(tier.label).toBe(label);
  });

  it("reports points to the next tier and no ceiling at Grandmaster", () => {
    expect(classifyTier(1450)).toMatchObject({
      id: "specialist",
      nextTier: { label: "Expert", minRating: 1600 },
      pointsToNext: 150,
    });
    expect(classifyTier(2500)).toMatchObject({
      id: "grandmaster",
      nextTier: null,
      pointsToNext: null,
    });
  });
});

describe("classifyContest name heuristics", () => {
  it.each([
    ["Codeforces Round 1000 (Div. 4)", "codeforces", "Contest", "Div. 4"],
    ["Codeforces Round 1001 (Div. 3)", "codeforces", "Contest", "Div. 3"],
    ["Codeforces Round 1002 (Div. 2)", "codeforces", "Contest", "Div. 2"],
    ["Codeforces Round 1003 (Div. 1)", "codeforces", "Contest", "Div. 1"],
    ["Codeforces Round 1004 (Div. 1 + Div. 2)", "codeforces", "Contest", "Div. 1 + Div. 2"],
    ["Educational Codeforces Round 180 (Rated for Div. 2)", "codeforces", "Contest", "Educational"],
    ["Codeforces Global Round 30", "codeforces", "Contest", "Global"],
    ["Good Bye 2026", "codeforces", "Good Bye", "Special Round"],
    ["Kotlin Heroes: Episode 12", "codeforces", "Kotlin", "Kotlin Round"],
    ["Codeforces Special", "codeforces", "Div. 4", "Div. 4"],
    ["AtCoder Beginner Contest 400", "atcoder", "ABC", "AtCoder ABC"],
    ["AtCoder Regular Contest 200", "atcoder", "ARC", "AtCoder ARC"],
    ["AtCoder Grand Contest 070", "atcoder", "AGC", "AtCoder AGC"],
    ["LeetCode Weekly Contest 450", "leetcode", "Weekly", "LeetCode Weekly"],
    ["LeetCode Biweekly Contest 170", "leetcode", "Biweekly", "LeetCode Biweekly"],
    ["CodeChef Starters 190", "codechef", "Starters", "CodeChef Starters"],
  ])("classifies %s as %s", (name, platformKey, type, expected) => {
    const fit = classifyContest({
      name,
      platformKey: platformKey as Contest["platformKey"],
      type,
    });
    expect(fit.formatLabel).toBe(expected);
  });

  it("gives tier-appropriate bands for major formats", () => {
    const div4 = classifyContest({ name: "Round (Div. 4)", platformKey: "codeforces", type: "Contest" });
    expect(div4.minLevel).toBe(0);
    expect(div4.maxLevel).toBe(1);

    const div1 = classifyContest({ name: "Round (Div. 1)", platformKey: "codeforces", type: "Contest" });
    expect(div1.minLevel).toBeGreaterThanOrEqual(5);

    const abc = classifyContest({ name: "AtCoder Beginner Contest 400", platformKey: "atcoder", type: "ABC" });
    expect(abc.maxLevel).toBeLessThanOrEqual(2);

    const arc = classifyContest({ name: "AtCoder Regular Contest 200", platformKey: "atcoder", type: "ARC" });
    expect(arc.minLevel).toBeGreaterThanOrEqual(3);

    const leetcode = classifyContest({ name: "Weekly Contest 450", platformKey: "leetcode", type: "Weekly" });
    expect(leetcode.targetLevel).toBeLessThanOrEqual(2);

    const starters = classifyContest({ name: "Starters 190", platformKey: "codechef", type: "Starters" });
    expect(starters.maxLevel).toBeLessThanOrEqual(2);

    const hackerrank = classifyContest({ name: "HourRank 40", platformKey: "hackerrank", type: "Contest" });
    expect(hackerrank.maxLevel).toBeLessThanOrEqual(1);
  });
});

describe("evaluateFit", () => {
  it("rates a Div. 3 round as a strong fit for a Pupil", () => {
    const tier = classifyTier(1300);
    const fit = classifyContest({ name: "Round (Div. 3)", platformKey: "codeforces", type: "Div. 3" });
    const result = evaluateFit(fit, tier);
    expect(result.kind).toBe("strong");
    expect(result.label).toBe("Strong fit");
    expect(result.gap).toBe(0);
    expect(result.fitScore).toBe(43);
    expect(result.reason).toContain("Pupil");
    expect(result.skipAdvice.length).toBeGreaterThan(10);
  });

  it("rates Div. 2 as a stretch for a Pupil", () => {
    const tier = classifyTier(1300);
    const fit = classifyContest({ name: "Round (Div. 2)", platformKey: "codeforces", type: "Contest" });
    const result = evaluateFit(fit, tier);
    expect(result.kind).toBe("stretch");
    expect(result.label).toBe("Stretch pick");
    expect(result.gap).toBe(1);
    expect(result.fitScore).toBe(30);
    expect(result.reason).toContain("above your Pupil band");
    expect(result.skipAdvice).toContain("Skip");
  });

  it("flags far-above rounds as too advanced with a skip explanation", () => {
    const tier = classifyTier(900);
    const fit = classifyContest({ name: "Round (Div. 1)", platformKey: "codeforces", type: "Contest" });
    const result = evaluateFit(fit, tier);
    expect(result.kind).toBe("too-advanced");
    expect(result.label).toBe("Too advanced");
    expect(result.gap).toBe(5);
    expect(result.reason).toContain("Skip it for now");
    expect(result.reason).toContain("above your Newcomer band");
    expect(result.skipAdvice).toContain("not official");
  });

  it("flags far-below rounds as too easy", () => {
    const tier = classifyTier(2500);
    const fit = classifyContest({ name: "HourRank 40", platformKey: "hackerrank", type: "Contest" });
    const result = evaluateFit(fit, tier);
    expect(result.kind).toBe("too-easy");
    expect(result.label).toBe("Too easy");
    expect(result.gap).toBe(5);
    expect(result.skipAdvice).toContain("Skip");
  });

  it("labels in-band but off-target rounds as a good fit", () => {
    const tier = classifyTier(1750); // Expert, level 3
    const fit = classifyContest({ name: "LeetCode Weekly Contest 450", platformKey: "leetcode", type: "Weekly" });
    const result = evaluateFit(fit, tier);
    expect(result.kind).toBe("good");
    expect(result.label).toBe("Good fit");
    expect(result.fitScore).toBe(40);
  });
});

describe("recommendContests", () => {
  it("returns an empty plan when no contests are supplied", () => {
    const plan = recommendContests([], 1500, { now: NOW });
    expect(plan).toEqual({
      windowDays: 10,
      windowContestCount: 0,
      recommendations: [],
      skip: [],
    });
  });

  it("filters past, live, invalid and out-of-window contests", () => {
    const contests = [
      cf(1, "Past Round (Div. 2)", hoursFromNow(-2)),
      cf(2, "Just started (Div. 2)", hoursFromNow(0)),
      cf(3, "In window (Div. 2)", hoursFromNow(24)),
      cf(4, "Too far (Div. 2)", hoursFromNow(10 * 24 + 1)),
      cf(5, "Exactly at edge (Div. 2)", hoursFromNow(10 * 24)),
      cf(6, "Broken date (Div. 2)", "not-a-date"),
    ];
    const plan = recommendContests(contests, 1500, { now: NOW });
    expect(plan.windowDays).toBe(10);
    expect(plan.windowContestCount).toBe(2);
    expect(plan.recommendations.map((item) => item.key)).toEqual([
      "codeforces:3",
      "codeforces:5",
    ]);

    const shortWindow = recommendContests(
      [cf(10, "Eight days out (Div. 2)", hoursFromNow(8 * 24))],
      1500,
      { now: NOW, windowDays: 7 },
    );
    expect(shortWindow.windowDays).toBe(7);
    expect(shortWindow.windowContestCount).toBe(0);
    expect(shortWindow.recommendations).toEqual([]);
  });

  it("picks diverse strong-fit rounds for a Specialist and lists Div. 1 in skip", () => {
    const contests = [
      other("leetcode", 500, "LeetCode Weekly Contest 450", hoursFromNow(12)),
      cf(101, "Codeforces Round 1000 (Div. 2)", hoursFromNow(24)),
      cf(102, "Educational Codeforces Round 180", hoursFromNow(48)),
      other("atcoder", 400, "AtCoder Regular Contest 200", hoursFromNow(72)),
      cf(103, "Codeforces Round 1001 (Div. 1)", hoursFromNow(36), { type: "Div. 1" }),
      cf(104, "Codeforces Round 1002 (Div. 4)", hoursFromNow(20), { type: "Div. 4" }),
      other("codechef", 190, "CodeChef Starters 190", hoursFromNow(30)),
    ];

    const plan = recommendContests(contests, 1500, { now: NOW });
    expect(plan.windowContestCount).toBe(7);
    expect(plan.recommendations).toHaveLength(3);
    expect(plan.recommendations.map((item) => item.key)).toEqual([
      "leetcode:500",
      "codeforces:101",
      "codechef:190",
    ]);
    expect(new Set(plan.recommendations.map((item) => item.contest.platformKey)).size).toBe(3);
    expect(plan.recommendations.every((item) => item.fitKind === "strong")).toBe(true);
    expect(plan.recommendations[1].formatLabel).toBe("Div. 2");

    expect(plan.skip).toHaveLength(1);
    expect(plan.skip[0].key).toBe("codeforces:103");
    expect(plan.skip[0].fitKind).toBe("too-advanced");
    expect(plan.skip[0].fitLabel).toBe("Too advanced");
    expect(plan.skip[0].reason).toContain("Skip it for now");
  });

  it("keeps Newcomers away from too-advanced rounds", () => {
    const contests = [
      cf(1, "Codeforces Round 1 (Div. 2)", hoursFromNow(5)),
      cf(2, "Codeforces Round 2 (Div. 4)", hoursFromNow(24), { type: "Div. 4" }),
      cf(3, "Codeforces Round 3 (Div. 3)", hoursFromNow(36), { type: "Div. 3" }),
      other("atcoder", 400, "AtCoder Beginner Contest 400", hoursFromNow(48)),
      other("codechef", 190, "CodeChef Starters 190", hoursFromNow(60)),
      other("leetcode", 450, "LeetCode Weekly Contest 450", hoursFromNow(72)),
    ];

    const plan = recommendContests(contests, 900, { now: NOW });
    expect(plan.recommendations).toHaveLength(3);
    expect(plan.recommendations.every((item) => item.key !== "codeforces:1")).toBe(true);
    expect(plan.recommendations.every((item) => item.fitKind !== "too-advanced")).toBe(true);
    expect(plan.recommendations[0].key).toBe("codeforces:2");
    expect(plan.recommendations[0].fitKind).toBe("strong");
    expect(plan.skip.map((item) => item.key)).toEqual(["codeforces:1"]);
    expect(plan.skip[0].fitKind).toBe("too-advanced");
  });

  it("recommends Div. 1 and AGC to Grandmasters and ignores easy rounds", () => {
    const contests = [
      cf(1, "Codeforces Round 1 (Div. 1)", hoursFromNow(12), { type: "Div. 1" }),
      other("atcoder", 70, "AtCoder Grand Contest 070", hoursFromNow(24)),
      cf(2, "Codeforces Round 2 (Div. 2)", hoursFromNow(2), { type: "Div. 2" }),
      cf(3, "Codeforces Round 3 (Div. 4)", hoursFromNow(3), { type: "Div. 4" }),
    ];

    const plan = recommendContests(contests, 2500, { now: NOW });
    expect(plan.recommendations.map((item) => item.key)).toEqual([
      "codeforces:1",
      "atcoder:70",
    ]);
    expect(plan.recommendations.every((item) => item.fitKind === "strong")).toBe(true);
    expect(plan.skip).toEqual([]);
  });

  it("boosts favorited contests above otherwise similar rounds", () => {
    const contests = [
      cf(1, "Codeforces Round 1 (Div. 2)", hoursFromNow(24)),
      cf(2, "Codeforces Round 2 (Div. 2)", hoursFromNow(72)),
    ];
    const plain = recommendContests(contests, 1500, { now: NOW });
    expect(plain.recommendations[0].key).toBe("codeforces:1");
    expect(plain.recommendations[0].isFavorite).toBe(false);

    const withFavorite = recommendContests(contests, 1500, {
      now: NOW,
      favorites: ["codeforces:2"],
    });
    expect(withFavorite.recommendations[0].key).toBe("codeforces:2");
    expect(withFavorite.recommendations[0].isFavorite).toBe(true);
    expect(withFavorite.recommendations[1].isFavorite).toBe(false);
  });

  it("splits picks across platforms when scores are close", () => {
    const contests = [
      cf(1, "Codeforces Round 1 (Div. 2)", hoursFromNow(12)),
      cf(2, "Codeforces Round 2 (Div. 2)", hoursFromNow(24)),
      cf(3, "Codeforces Round 3 (Div. 2)", hoursFromNow(36)),
      other("leetcode", 450, "LeetCode Weekly Contest 450", hoursFromNow(60)),
    ];
    const plan = recommendContests(contests, 1500, { now: NOW });
    expect(plan.recommendations.map((item) => item.key)).toEqual([
      "codeforces:1",
      "leetcode:450",
      "codeforces:2",
    ]);
    expect(plan.recommendations.map((item) => item.contest.platformKey)).toEqual([
      "codeforces",
      "leetcode",
      "codeforces",
    ]);
  });

  it("returns no recommendations and a skip list when only too-advanced rounds exist", () => {
    const contests = [cf(1, "Codeforces Round 1 (Div. 1)", hoursFromNow(24), { type: "Div. 1" })];
    const plan = recommendContests(contests, 800, { now: NOW });
    expect(plan.windowContestCount).toBe(1);
    expect(plan.recommendations).toEqual([]);
    expect(plan.skip).toHaveLength(1);
    expect(plan.skip[0].fitLabel).toBe("Too advanced");
  });

  it("deduplicates contests with the same platform key and respects limit", () => {
    const contest = cf(1, "Codeforces Round 1 (Div. 2)", hoursFromNow(24));
    const contests = [
      contest,
      contest,
      other("leetcode", 450, "LeetCode Weekly Contest 450", hoursFromNow(30)),
      other("codechef", 190, "CodeChef Starters 190", hoursFromNow(36)),
    ];
    const plan = recommendContests(contests, 1500, { now: NOW, limit: 1 });
    expect(plan.windowContestCount).toBe(3);
    expect(plan.recommendations).toHaveLength(1);
    expect(plan.recommendations[0].key).toBe("codeforces:1");
  });
});

describe("week helpers", () => {
  it("computes Monday UTC week starts", () => {
    expect(getWeekStartKey(Date.parse("2026-12-16T10:00:00.000Z"))).toBe("2026-12-14");
    expect(getWeekStartKey(Date.parse("2026-12-14T00:00:00.000Z"))).toBe("2026-12-14");
    expect(getWeekStartKey(Date.parse("2026-12-20T23:59:59.000Z"))).toBe("2026-12-14");
    expect(getWeekStartKey(Date.parse("2026-12-21T00:00:00.000Z"))).toBe("2026-12-21");
    expect(getWeekStartKey(Date.parse("2027-01-01T12:00:00.000Z"))).toBe("2026-12-28");
    expect(getWeekStartKey(new Date("2026-12-16T10:00:00.000Z"))).toBe("2026-12-14");
  });

  it("formats week ranges", () => {
    expect(getWeekRangeLabel("2026-12-14")).toBe("Dec 14 – Dec 20, 2026");
    expect(getWeekRangeLabel("2026-12-28")).toBe("Dec 28 – Jan 3, 2027");
    expect(getWeekRangeLabel("not-a-date")).toBe("not-a-date");
  });
});

const VERIFIED_CSCOSMOS_PATHS = new Set([
  "/dsa/arrayviz",
  "/dsa/sorting-algorithms-stability-complexity",
  "/interview/dsa/two-sum-brute-force-to-hashmap",
  "/dsa/recursion-visualizer-call-stack",
  "/dsa/binary-search-monotonic-search",
  "/dsa/hash-table-hashing-collisions",
  "/dsa/stringalgoviz",
  "/dsa/graph-traversal-bfs-level-order",
  "/dsa/trie-prefix-tree",
  "/dsa/number-theory-gcd-modulo",
  "/dsa/dynamic-programming-state-transitions",
  "/dsa/disjoint-set-union-union-find",
  "/dsa/shortest-path-algorithms-relaxation",
  "/dsa/segment-tree-range-queries",
  "/dsa/fenwick-tree-bit-prefix-sums",
  "/dsa/strongly-connected-components-graph-cycles",
  "/dsa/matrix-exponentiation-fast-power",
  "/dsa/string-dynamic-programming-patterns",
  "/dsa/knapsack-problem-constraints",
  "/dsa/computational-geometry-points-lines",
  "/dsa/minimum-spanning-tree-greedy-cuts",
]);

function assertWellFormedPlan(
  plan: ReturnType<typeof buildWeeklyPlan>,
  expectedTierId: string,
) {
  expect(plan.tier.id).toBe(expectedTierId);
  expect(plan.tasks.length).toBeGreaterThanOrEqual(5);
  expect(plan.tasks.length).toBeLessThanOrEqual(7);
  const ids = plan.tasks.map((task) => task.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const task of plan.tasks) {
    expect(task.title.length).toBeGreaterThan(5);
    expect(task.detail.length).toBeGreaterThan(20);
    expect(task.reason.length).toBeGreaterThan(5);
    expect(task.minutes).toBeGreaterThan(0);
    expect(task.link).toBeDefined();
    expect(task.link?.href).toMatch(/^(https:\/\/|\/)/);
    expect(task.link?.label.length).toBeGreaterThan(2);
  }
  const focusTasks = plan.tasks.filter((task) => task.id === "focus-a" || task.id === "focus-b");
  expect(focusTasks).toHaveLength(2);
  for (const task of focusTasks) {
    expect(task.link?.href.startsWith("https://cscosmos.vercel.app/")).toBe(true);
    const path = task.link?.href.replace("https://cscosmos.vercel.app", "") ?? "";
    expect(VERIFIED_CSCOSMOS_PATHS.has(path)).toBe(true);
  }
  expect(plan.insights.summary.length).toBeGreaterThan(20);
}

describe("buildWeeklyPlan", () => {
  it("builds a deterministic Newcomer plan with no history", () => {
    const plan = buildWeeklyPlan({ handle: "newbie", rating: null, now: NOW });
    expect(plan.handle).toBe("newbie");
    expect(plan.weekStart).toBe("2026-12-14");
    expect(plan.weekLabel).toBe("Dec 14 – Dec 20, 2026");
    assertWellFormedPlan(plan, "newcomer");
    expect(plan.tasks.map((task) => task.id)).toEqual([
      "upsolve",
      "virtual",
      "focus-a",
      "focus-b",
      "review",
      "volume",
    ]);
    const upsolve = plan.tasks.find((task) => task.id === "upsolve");
    expect(upsolve?.title).toContain("starter problems");
    expect(upsolve?.link?.href).toBe(
      "https://codeforces.com/problemset?order=BY_RATING_ASC&tags=implementation",
    );
    const virtual = plan.tasks.find((task) => task.id === "virtual");
    expect(virtual?.title).toContain("60-min");
    const volume = plan.tasks.find((task) => task.id === "volume");
    expect(volume?.link?.href).toBe("/contests");
    expect(volume?.detail).toContain("0 in the last 90 days");
    expect(plan.insights.lowVolume).toBe(true);
    expect(plan.insights.recentCount).toBe(0);
    expect(plan.insights.summary).toContain("No rated rounds");
  });

  it("is deterministic within a week and rotates focus between weeks", () => {
    const input = {
      handle: "pupil1",
      rating: 1300,
      stats: { contests: 8 },
      history: [
        ratingEntry(1, "Round A (Div. 3)", 2000, NOW - 30 * DAY, 1250, 1300),
        ratingEntry(2, "Round B (Div. 3)", 1800, NOW - 20 * DAY, 1300, 1280),
        ratingEntry(3, "Round C (Div. 3)", 1900, NOW - 10 * DAY, 1280, 1320),
      ],
      now: NOW,
    };
    const first = buildWeeklyPlan(input);
    const laterInWeek = buildWeeklyPlan({ ...input, now: NOW + 2 * DAY });
    expect(laterInWeek.weekStart).toBe(first.weekStart);
    expect(laterInWeek.tasks).toEqual(first.tasks);
    expect(laterInWeek.focusLabel).toBe(first.focusLabel);

    const nextWeek = buildWeeklyPlan({
      ...input,
      weekStart: "2026-12-21",
    });
    expect(nextWeek.tasks).not.toEqual(first.tasks);
    expect(nextWeek.tasks.find((task) => task.id === "focus-a")?.link?.href).not.toBe(
      first.tasks.find((task) => task.id === "focus-a")?.link?.href,
    );
  });

  it("adds recovery tasks when recent deltas are negative", () => {
    const history = [
      ratingEntry(1, "Round A (Div. 2)", 2200, NOW - 20 * DAY, 1550, 1500),
      ratingEntry(2, "Round B (Div. 2)", 2600, NOW - 10 * DAY, 1500, 1460),
      ratingEntry(3, "Round C (Div. 2)", 3100, NOW - 2 * DAY, 1460, 1425),
    ];
    const plan = buildWeeklyPlan({
      handle: "dipper",
      rating: 1425,
      stats: { contests: 10 },
      history,
      now: NOW,
    });
    assertWellFormedPlan(plan, "specialist");
    expect(plan.tasks.map((task) => task.id)).toContain("rebuild");
    expect(plan.tasks.map((task) => task.id)).not.toContain("volume");
    expect(plan.tasks.map((task) => task.id)).not.toContain("stretch");
    const rebuild = plan.tasks.find((task) => task.id === "rebuild");
    expect(rebuild?.detail).toContain("Round C (Div. 2)");
    expect(rebuild?.detail).toContain("lost 35 rating");
    expect(rebuild?.link?.href).toBe("https://codeforces.com/contest/3");
    const upsolve = plan.tasks.find((task) => task.id === "upsolve");
    expect(upsolve?.detail).toContain("Round C (Div. 2)");
    expect(upsolve?.link?.href).toBe("https://codeforces.com/contest/3");
    expect(plan.insights.negativeRecent).toBe(true);
    expect(plan.insights.recentCount).toBe(3);
    expect(plan.insights.recentAverageDelta).toBe(-42);
    expect(plan.insights.summary).toContain("negative");
    expect(plan.insights.summary).toContain("-125");
  });

  it("adds a live-round task for low recent volume", () => {
    const history = [ratingEntry(1, "Old Round (Div. 2)", 1500, NOW - 200 * DAY, 1480, 1500)];
    const plan = buildWeeklyPlan({
      handle: "returning",
      rating: 1500,
      stats: { contests: 1 },
      history,
      now: NOW,
    });
    assertWellFormedPlan(plan, "specialist");
    expect(plan.tasks.map((task) => task.id)).toContain("volume");
    expect(plan.tasks.map((task) => task.id)).not.toContain("rebuild");
    const volume = plan.tasks.find((task) => task.id === "volume");
    expect(volume?.link?.href).toBe("/contests");
    expect(volume?.detail).toContain("1 rated round on record and 0 in the last 90 days");
    expect(plan.insights.lowVolume).toBe(true);
    expect(plan.insights.summary).toContain("Only 0 rated rounds in the last 90 days");
  });

  it("adds a controlled stretch task during a positive streak", () => {
    const history = [
      ratingEntry(1, "Round A (Div. 2)", 900, NOW - 25 * DAY, 1690, 1710),
      ratingEntry(2, "Round B (Div. 2)", 850, NOW - 14 * DAY, 1710, 1735),
      ratingEntry(3, "Round C (Div. 2)", 800, NOW - 3 * DAY, 1735, 1753),
    ];
    const plan = buildWeeklyPlan({
      handle: "climber",
      rating: 1753,
      stats: { contests: 12 },
      history,
      now: NOW,
    });
    assertWellFormedPlan(plan, "expert");
    expect(plan.insights.streakUp).toBe(3);
    expect(plan.tasks.map((task) => task.id)).toContain("stretch");
    const stretch = plan.tasks.find((task) => task.id === "stretch");
    expect(stretch?.detail).toContain("3-round up streak");
    expect(stretch?.detail).toContain("1953");
    expect(stretch?.link?.href).toBe(
      "https://codeforces.com/problemset?order=BY_RATING_ASC",
    );
    expect(plan.insights.summary).toContain("up streak");
  });

  it("adds a stabilization task when deltas are volatile", () => {
    const history = [
      ratingEntry(1, "Round A (Div. 2)", 700, NOW - 30 * DAY, 1580, 1700),
      ratingEntry(2, "Round B (Div. 2)", 1900, NOW - 18 * DAY, 1700, 1570),
      ratingEntry(3, "Round C (Div. 2)", 750, NOW - 4 * DAY, 1570, 1690),
    ];
    const plan = buildWeeklyPlan({
      handle: "swingy",
      rating: 1690,
      stats: { contests: 15 },
      history,
      now: NOW,
    });
    assertWellFormedPlan(plan, "expert");
    expect(plan.insights.volatility).toBe(118);
    expect(plan.tasks.map((task) => task.id)).toContain("stabilize");
    const stabilize = plan.tasks.find((task) => task.id === "stabilize");
    expect(stabilize?.detail).toContain("about 118 points");
    expect(plan.insights.summary).toContain("standard deviation is about 118");
  });

  it("caps the plan at seven tasks when several flags fire together", () => {
    const history = [
      ratingEntry(1, "Round A (Div. 2)", 2400, NOW - 12 * DAY, 1510, 1490),
      ratingEntry(2, "Round B (Div. 2)", 2600, NOW - 2 * DAY, 1490, 1460),
    ];
    const plan = buildWeeklyPlan({
      handle: "toughweek",
      rating: 1460,
      stats: { contests: 2 },
      history,
      now: NOW,
    });
    assertWellFormedPlan(plan, "specialist");
    expect(plan.tasks).toHaveLength(7);
    expect(plan.tasks.map((task) => task.id)).toEqual([
      "upsolve",
      "virtual",
      "focus-a",
      "focus-b",
      "review",
      "rebuild",
      "volume",
    ]);
  });

  it("uses tier-appropriate focus links, virtual lengths, and task counts", () => {
    const cases: Array<[number | null, string, string]> = [
      [900, "newcomer", "60-min"],
      [1300, "pupil", "60-min"],
      [1500, "specialist", "90-min"],
      [1750, "expert", "90-min"],
      [2000, "candidate-master", "120-min"],
      [2250, "master", "120-min"],
      [2600, "grandmaster", "120-min"],
    ];
    for (const [rating, tierId, virtualLabel] of cases) {
      const plan = buildWeeklyPlan({
        handle: `tier-${tierId}`,
        rating,
        now: NOW,
        weekStart: "2026-12-14",
      });
      assertWellFormedPlan(plan, tierId);
      const virtual = plan.tasks.find((task) => task.id === "virtual");
      expect(virtual?.title).toContain(virtualLabel);
    }
  });

  it("falls back to the current week for an invalid weekStart", () => {
    const plan = buildWeeklyPlan({
      handle: "fallback",
      rating: 1500,
      now: NOW,
      weekStart: "banana",
    });
    expect(plan.weekStart).toBe("2026-12-14");
  });
});

describe("buildRecap", () => {
  function buildSampleHistory(): CopilotHistoryEntry[] {
    return [
      ratingEntry(1, "Round A", 600, NOW - 50 * DAY, 1475, 1470),
      ratingEntry(2, "Round B", 900, NOW - 40 * DAY, 1470, 1480),
      ratingEntry(5, "Round E", 1200, NOW - 4 * DAY, 1490, 1520),
      ratingEntry(3, "Round C", 3000, NOW - 30 * DAY, 1480, 1465),
      ratingEntry(4, "Round D", 450, NOW - 20 * DAY, 1465, 1485),
    ];
  }

  it("returns an empty recap with a clear empty state", () => {
    const recap = buildRecap([]);
    expect(recap.empty).toBe(true);
    expect(recap.contests).toEqual([]);
    expect(recap.summary).toEqual({
      count: 0,
      bestRank: null,
      avgDelta: 0,
      totalDelta: 0,
      streak: { direction: "none", count: 0, label: "No active streak" },
      volatility: { stdDev: 0, label: "insufficient" },
      form: "mixed",
      formLabel: "Mixed form",
      insight:
        "No rated contests yet. Once you complete a rated Codeforces round, your recap and upsolve plan will appear here.",
    });
  });

  it("sorts recent contests newest-first and computes insights", () => {
    const recap = buildRecap(buildSampleHistory());
    expect(recap.empty).toBe(false);
    expect(recap.contests.map((contest) => contest.contestId)).toEqual([5, 4, 3, 2, 1]);

    const latest = recap.contests[0];
    expect(latest.contestName).toBe("Round E");
    expect(latest.rank).toBe(1200);
    expect(latest.oldRating).toBe(1490);
    expect(latest.newRating).toBe(1520);
    expect(latest.delta).toBe(30);
    expect(latest.deltaDirection).toBe("positive");
    expect(latest.url).toBe("https://codeforces.com/contest/5");
    expect(latest.date).toBe(new Date((NOW - 4 * DAY)).toISOString());
    expect(latest.upsolve.map((item) => item.id)).toEqual(UPSOLVE_ITEMS.map((item) => item.id));
    expect(latest.upsolve).toHaveLength(3);

    expect(recap.summary.count).toBe(5);
    expect(recap.summary.bestRank).toEqual({
      rank: 450,
      contestName: "Round D",
      contestId: 4,
    });
    expect(recap.summary.avgDelta).toBe(8);
    expect(recap.summary.totalDelta).toBe(40);
    expect(recap.summary.streak).toEqual({
      direction: "up",
      count: 2,
      label: "2-contest up streak",
    });
    expect(recap.summary.volatility).toEqual({ stdDev: 16, label: "steady" });
    expect(recap.summary.form).toBe("climbing");
    expect(recap.summary.formLabel).toBe("Climbing");
    expect(recap.summary.insight).toContain("+8");
    expect(recap.summary.insight).toContain("+40");
    expect(recap.summary.insight).toContain("rank 450");
    expect(recap.summary.insight).toContain("Round D");
    expect(recap.summary.insight).toContain("climbing");
  });

  it("respects the recap limit", () => {
    const recap = buildRecap(buildSampleHistory(), { limit: 3 });
    expect(recap.contests.map((contest) => contest.contestId)).toEqual([5, 4, 3]);
    expect(recap.summary.count).toBe(3);
    expect(recap.summary.bestRank?.contestId).toBe(4);
    expect(recap.summary.totalDelta).toBe(35);
    // Deltas +30, +20, -15 -> sum 35, avg 12, streak up count 2
    expect(recap.summary.avgDelta).toBe(12);
    expect(recap.summary.streak.count).toBe(2);
  });

  it("detects a down streak and cooling form", () => {
    const recap = buildRecap([
      ratingEntry(1, "Round A", 1000, NOW - 30 * DAY, 1500, 1505),
      ratingEntry(2, "Round B", 1500, NOW - 20 * DAY, 1505, 1495),
      ratingEntry(3, "Round C", 1700, NOW - 5 * DAY, 1495, 1475),
    ]);
    expect(recap.summary.streak).toEqual({
      direction: "down",
      count: 2,
      label: "2-contest down streak",
    });
    expect(recap.summary.avgDelta).toBe(-8);
    expect(recap.summary.totalDelta).toBe(-25);
    expect(recap.summary.form).toBe("cooling");
    expect(recap.summary.formLabel).toBe("Cooling off");
    expect(recap.summary.insight).toContain("cooling off");
  });

  it("treats a latest neutral delta as no active streak", () => {
    const recap = buildRecap([
      ratingEntry(1, "Round A", 1000, NOW - 10 * DAY, 1500, 1590),
      ratingEntry(2, "Round B", 900, NOW - 2 * DAY, 1590, 1590),
    ]);
    expect(recap.contests[0].delta).toBe(0);
    expect(recap.contests[0].deltaDirection).toBe("neutral");
    expect(recap.summary.streak).toEqual({
      direction: "none",
      count: 0,
      label: "No active streak",
    });
    expect(recap.summary.avgDelta).toBe(45);
    expect(recap.summary.volatility).toEqual({ stdDev: 45, label: "moderate" });
    expect(recap.summary.form).toBe("mixed");
  });

  it("flags volatile swings and builds a single-contest insight", () => {
    const moderateRecap = buildRecap([
      ratingEntry(1, "Round A", 1000, NOW - 10 * DAY, 1600, 1560),
      ratingEntry(2, "Round B", 300, NOW - 2 * DAY, 1560, 1610),
    ]);
    // deltas [-40, +50] -> mean 5, stddev 45 -> moderate
    expect(moderateRecap.summary.volatility).toEqual({
      stdDev: 45,
      label: "moderate",
    });

    const veryVolatile = buildRecap([
      ratingEntry(1, "Round A", 1000, NOW - 10 * DAY, 1700, 1600),
      ratingEntry(2, "Round B", 300, NOW - 2 * DAY, 1600, 1720),
    ]);
    // deltas [-100, +120] -> mean 10, stddev 110 -> volatile
    expect(veryVolatile.summary.volatility).toEqual({
      stdDev: 110,
      label: "volatile",
    });
    expect(veryVolatile.summary.streak.count).toBe(1);
    expect(veryVolatile.summary.form).toBe("swingy");

    const single = buildRecap([ratingEntry(7, "Solo Round", 512, NOW - DAY, 1400, 1422)]);
    expect(single.summary.count).toBe(1);
    expect(single.summary.avgDelta).toBe(22);
    expect(single.summary.bestRank).toEqual({
      rank: 512,
      contestName: "Solo Round",
      contestId: 7,
    });
    expect(single.summary.volatility.label).toBe("insufficient");
    expect(single.summary.insight).toContain("Solo Round");
    expect(single.summary.insight).toContain("rank 512");
    expect(single.summary.insight).toContain("+22");
  });

  it("derives delta from old/new rating and classifies directions", () => {
    const recap = buildRecap([
      {
        ...ratingEntry(1, "Round A", 100, NOW - DAY, 1500, 1540),
        delta: 999,
      },
    ]);
    expect(recap.contests[0].delta).toBe(40);
    expect(recap.contests[0].deltaDirection).toBe("positive");
    expect(deltaDirectionOf(0)).toBe("neutral");
    expect(deltaDirectionOf(-5)).toBe("negative");
    expect(deltaDirectionOf(5)).toBe("positive");
  });
});

describe("localStorage persistence helpers", () => {
  it("exposes the expected storage keys", () => {
    expect(COPILOT_CHECKLIST_STORAGE_KEY).toBe("contestradar:copilot:checklist:v1");
    expect(COPILOT_UPSOLVE_STORAGE_KEY).toBe("contestradar:copilot:upsolve:v1");
  });

  it("parses only arrays of strings and survives malformed data", () => {
    expect(parseCopilotStorage(null)).toEqual({});
    expect(parseCopilotStorage("")).toEqual({});
    expect(parseCopilotStorage("not json")).toEqual({});
    expect(parseCopilotStorage("[]")).toEqual({});
    expect(parseCopilotStorage('"text"')).toEqual({});
    expect(parseCopilotStorage('{"a":["x",1,null,"y"],"b":"nope","c":{}}')).toEqual({
      a: ["x", "y"],
    });
  });

  it("toggles checklist items scoped by handle and week start", () => {
    expect(checklistScopeKey(" Tourist ", "2026-12-14")).toBe("tourist:2026-12-14");

    const raw1 = toggleChecklistItem(null, "Tourist", "2026-12-14", "focus-b");
    expect(JSON.parse(raw1)).toEqual({ "tourist:2026-12-14": ["focus-b"] });
    expect(getCheckedTaskIds(raw1, "tourist", "2026-12-14")).toEqual(["focus-b"]);

    const raw2 = toggleChecklistItem(raw1, "tourist", "2026-12-14", "focus-a");
    expect(getCheckedTaskIds(raw2, "TOURIST", "2026-12-14")).toEqual(["focus-a", "focus-b"]);

    const raw3 = toggleChecklistItem(raw2, "tourist", "2026-12-21", "upsolve");
    expect(getCheckedTaskIds(raw3, "tourist", "2026-12-14")).toEqual(["focus-a", "focus-b"]);
    expect(getCheckedTaskIds(raw3, "tourist", "2026-12-21")).toEqual(["upsolve"]);
    expect(getCheckedTaskIds(raw3, "other", "2026-12-14")).toEqual([]);

    const raw4 = toggleChecklistItem(raw3, "tourist", "2026-12-14", "focus-a");
    expect(getCheckedTaskIds(raw4, "tourist", "2026-12-14")).toEqual(["focus-b"]);

    const raw5 = toggleChecklistItem(raw4, "tourist", "2026-12-14", "focus-b");
    expect(getCheckedTaskIds(raw5, "tourist", "2026-12-14")).toEqual([]);
    expect(getCheckedTaskIds(raw5, "tourist", "2026-12-21")).toEqual(["upsolve"]);

    const recovered = toggleChecklistItem("garbage", "tourist", "2026-12-14", "virtual");
    expect(getCheckedTaskIds(recovered, "tourist", "2026-12-14")).toEqual(["virtual"]);
  });

  it("toggles upsolve items scoped by contest id", () => {
    const raw1 = toggleUpsolveItem(null, 2200, "read-editorial");
    expect(getCheckedUpsolveIds(raw1, 2200)).toEqual(["read-editorial"]);
    expect(getCheckedUpsolveIds(raw1, "2200")).toEqual(["read-editorial"]);

    const raw2 = toggleUpsolveItem(raw1, 2201, "upsolve-unsolved");
    const raw3 = toggleUpsolveItem(raw2, 2200, "write-takeaway");
    expect(getCheckedUpsolveIds(raw3, 2200)).toEqual(["read-editorial", "write-takeaway"]);
    expect(getCheckedUpsolveIds(raw3, 2201)).toEqual(["upsolve-unsolved"]);
    expect(getCheckedUpsolveIds(raw3, 9999)).toEqual([]);

    const raw4 = toggleUpsolveItem(raw3, 2201, "upsolve-unsolved");
    expect(getCheckedUpsolveIds(raw4, 2201)).toEqual([]);
    expect(JSON.parse(raw4)).not.toHaveProperty("2201");
  });
});

describe("buildCopilotPlan", () => {
  it("combines tier, recommendations, weekly plan, and recap", () => {
    const input: CopilotPlanInput = {
      handle: "specialist1",
      rating: 1500,
      stats: { contests: 12, bestRank: 400, maxDelta: 80 },
      history: [
        ratingEntry(10, "Codeforces Round 990 (Div. 2)", 1200, NOW - 20 * DAY, 1480, 1500),
        ratingEntry(11, "Codeforces Round 991 (Div. 2)", 800, NOW - 5 * DAY, 1500, 1530),
      ],
      contests: [
        cf(1, "Codeforces Round 1000 (Div. 2)", hoursFromNow(24)),
        other("atcoder", 400, "AtCoder Regular Contest 200", hoursFromNow(48)),
        other("codechef", 190, "CodeChef Starters 190", hoursFromNow(72)),
        cf(2, "Codeforces Round 1001 (Div. 1)", hoursFromNow(30), { type: "Div. 1" }),
      ],
      favorites: ["codechef:190"],
      now: NOW,
    };
    const plan = buildCopilotPlan(input);
    expect(plan.tier.id).toBe("specialist");
    expect(plan.recommendations.windowContestCount).toBe(4);
    expect(plan.recommendations.recommendations).toHaveLength(3);
    expect(plan.recommendations.skip[0].key).toBe("codeforces:2");
    expect(plan.weekly.weekStart).toBe("2026-12-14");
    expect(plan.weekly.tasks.length).toBeGreaterThanOrEqual(5);
    expect(plan.weekly.tasks.length).toBeLessThanOrEqual(7);
    expect(plan.recap.empty).toBe(false);
    expect(plan.recap.contests).toHaveLength(2);
    expect(plan.recap.summary.bestRank?.rank).toBe(800);
  });

  it("handles missing optional inputs gracefully", () => {
    const plan = buildCopilotPlan({ handle: "empty", rating: null, now: NOW });
    expect(plan.tier.id).toBe("newcomer");
    expect(plan.recommendations.recommendations).toEqual([]);
    expect(plan.weekly.tasks.length).toBeGreaterThanOrEqual(5);
    expect(plan.weekly.tasks.length).toBeLessThanOrEqual(7);
    expect(plan.recap.empty).toBe(true);
  });
});
