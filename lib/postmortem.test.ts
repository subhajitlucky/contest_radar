import { describe, expect, it } from "vitest";
import {
  CSCOSMOS_TOPICS_URL,
  POSTMORTEM_UPSOLVE_STORAGE_KEY,
  PostmortemFetchError,
  UPSOLVE_MAX_ITEMS_PER_SCOPE,
  UPSOLVE_MAX_SCOPES,
  buildContestAnalytics,
  buildPostMortemNarrative,
  buildPostmortemQuery,
  buildPostmortemSelection,
  buildTagInsights,
  buildUpsolveQueue,
  codeforcesContestUrl,
  codeforcesProblemUrl,
  codeforcesRatingApiUrl,
  codeforcesStandingsApiUrl,
  codeforcesStatusApiUrl,
  createPostmortemCaches,
  createTtlCache,
  describeUpsolveDue,
  dueState,
  fetchCodeforcesRatingResult,
  fetchCodeforcesStandings,
  fetchCodeforcesStatusResult,
  formatContestDate,
  formatDueDate,
  formatRatingDelta,
  formatSolveTime,
  getTagPracticeLink,
  getUpsolveItem,
  getUpsolveProblemKey,
  getUpsolveScopeKey,
  isValidPostmortemHandle,
  loadPostmortem,
  markUpsolved,
  normalizeContestStandings,
  normalizeContestSubmissions,
  normalizeRatingHistory,
  normalizeTags,
  parseContestId,
  parsePostmortemQuery,
  parseUpsolveStore,
  postmortemErrorStatus,
  practiceAgain,
  pruneStore,
  toPostMortemMarkdown,
  toggleUpsolve,
  type ContestAnalytics,
  type NormalizedStandingRow,
  type NormalizedStandings,
  type NormalizedStandingsProblem,
  type NormalizedSubmission,
  type PostmortemContestSummary,
  type PostmortemFetch,
} from "./postmortem";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const START = 1_800_000_000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeSub(
  overrides: Partial<NormalizedSubmission> & {
    contestId: number;
    index: string;
    verdict: string;
    creationTimeSeconds: number;
  },
): NormalizedSubmission {
  return {
    id: overrides.id ?? null,
    contestId: overrides.contestId,
    index: overrides.index,
    name: overrides.name ?? "",
    verdict: overrides.verdict,
    creationTimeSeconds: overrides.creationTimeSeconds,
    rating: overrides.rating ?? null,
    tags: overrides.tags ?? [],
    programmingLanguage: overrides.programmingLanguage ?? null,
  };
}

function makeStandings(input: {
  contestId?: number;
  name?: string;
  start?: number;
  duration?: number;
  problems: NormalizedStandingsProblem[];
  rows?: NormalizedStandingRow[];
}): NormalizedStandings {
  const start = input.start ?? START;
  const duration = input.duration ?? 7200;
  return {
    contest: {
      contestId: input.contestId ?? 2002,
      name: input.name ?? "Round 2002",
      startTimeSeconds: start,
      durationSeconds: duration,
      endTimeSeconds: start + duration,
    },
    problems: input.problems,
    rows: input.rows ?? [],
  };
}

function baseContest(overrides: Partial<PostmortemContestSummary> = {}): PostmortemContestSummary {
  return {
    contestId: 2002,
    contestName: "Round 2002",
    rank: 1200,
    ratingUpdateTimeSeconds: START + 7200,
    oldRating: 1400,
    newRating: 1440,
    delta: 40,
    ...overrides,
  };
}

function scenarioAnalytics(input: {
  oldRating?: number | null;
  submissions: NormalizedSubmission[];
  problems?: NormalizedStandingsProblem[];
  start?: number;
  duration?: number;
  contestId?: number;
  hasStandings?: boolean;
}): ContestAnalytics {
  const contestId = input.contestId ?? 2002;
  const start = input.start ?? START;
  const duration = input.duration ?? 7200;
  const useStandings = input.hasStandings ?? true;
  const oldRating = input.oldRating === undefined ? 1400 : input.oldRating;
  const standings = useStandings
    ? makeStandings({
        contestId,
        start,
        duration,
        problems: input.problems ?? [],
      })
    : null;
  return buildContestAnalytics({
    contest: {
      contestId,
      contestName: "Round 2002",
      rank: 1200,
      oldRating,
      newRating: oldRating === null ? null : oldRating + 10,
    },
    submissions: input.submissions,
    standings,
  });
}

/* -------------------------------------------------------------------------- */

describe("validators and formatting helpers", () => {
  it("validates Codeforces handles using the shared 1-32 character rule", () => {
    expect(isValidPostmortemHandle("tourist")).toBe(true);
    expect(isValidPostmortemHandle("  Benq._-1  ")).toBe(true);
    expect(isValidPostmortemHandle("bad handle")).toBe(false);
    expect(isValidPostmortemHandle("")).toBe(false);
    expect(isValidPostmortemHandle("a".repeat(33))).toBe(false);
    expect(isValidPostmortemHandle("a".repeat(32))).toBe(true);
    expect(isValidPostmortemHandle("a/b")).toBe(false);
    expect(isValidPostmortemHandle(null)).toBe(false);
  });

  it("parses positive contest ids from strings and numbers", () => {
    expect(parseContestId("2002")).toBe(2002);
    expect(parseContestId(" 42 ")).toBe(42);
    expect(parseContestId(123)).toBe(123);
    expect(parseContestId("0")).toBeNull();
    expect(parseContestId("-4")).toBeNull();
    expect(parseContestId("01")).toBeNull();
    expect(parseContestId("1.5")).toBeNull();
    expect(parseContestId("abc")).toBeNull();
    expect(parseContestId("2147483648")).toBeNull();
    expect(parseContestId(2147483648)).toBeNull();
    expect(parseContestId(1.5)).toBeNull();
    expect(parseContestId("")).toBeNull();
    expect(parseContestId(null)).toBeNull();
  });

  it("parses query strings, URLSearchParams, and records while validating fields", () => {
    expect(parsePostmortemQuery("?handle=MockUser&contestId=2002")).toEqual({
      handle: "MockUser",
      contestId: 2002,
    });
    expect(
      parsePostmortemQuery(new URLSearchParams("handle=tourist&contestId=bad")),
    ).toEqual({ handle: "tourist", contestId: null });
    expect(
      parsePostmortemQuery({ handle: ["a", "b"], contestId: "1999" }),
    ).toEqual({ handle: "a", contestId: 1999 });
    expect(parsePostmortemQuery({ handle: "sp ace", contestId: "-1" })).toEqual({
      handle: "",
      contestId: null,
    });
    expect(parsePostmortemQuery({ handle: "valid", contestId: ["77"] })).toEqual({
      handle: "valid",
      contestId: 77,
    });
    expect(parsePostmortemQuery(null)).toEqual({ handle: "", contestId: null });
    expect(parsePostmortemQuery("")).toEqual({ handle: "", contestId: null });
  });

  it("builds share query strings deterministically and omits invalid values", () => {
    expect(buildPostmortemQuery({ handle: "MockUser", contestId: 2002 })).toBe(
      "handle=MockUser&contestId=2002",
    );
    expect(buildPostmortemQuery({ handle: "bad handle", contestId: 0 })).toBe("");
    expect(buildPostmortemQuery({})).toBe("");
    expect(buildPostmortemQuery({ contestId: "77" })).toBe("contestId=77");
    expect(buildPostmortemQuery({ handle: "abc", contestId: "x" })).toBe("handle=abc");
  });

  it("formats solve times, deltas, and dates for display", () => {
    expect(formatSolveTime(45)).toBe("45s");
    expect(formatSolveTime(60)).toBe("1m");
    expect(formatSolveTime(65)).toBe("1m 5s");
    expect(formatSolveTime(3600)).toBe("1h");
    expect(formatSolveTime(3900)).toBe("1h 5m");
    expect(formatSolveTime(null)).toBe("—");
    expect(formatSolveTime(-3)).toBe("—");
    expect(formatSolveTime(Number.NaN)).toBe("—");

    expect(formatRatingDelta(27)).toBe("+27");
    expect(formatRatingDelta(-15)).toBe("-15");
    expect(formatRatingDelta(0)).toBe("0");
    expect(formatRatingDelta(null)).toBe("—");

    const contestSeconds = Date.UTC(2026, 11, 16, 12, 0, 0) / 1000;
    expect(formatContestDate(contestSeconds)).toBe("Dec 16, 2026");
    expect(formatContestDate(null)).toBe("—");
    expect(formatDueDate(Date.UTC(2026, 11, 20, 12, 0, 0))).toBe("Dec 20");
    expect(formatDueDate(null)).toBe("—");
  });

  it("normalizes tags by trimming, lowercasing, deduplicating, and bounding", () => {
    expect(normalizeTags(["Implementation", "implementation", "  Two   Pointers ", 5, ""])).toEqual([
      "implementation",
      "two pointers",
    ]);
    expect(normalizeTags("not-an-array")).toEqual([]);
    expect(normalizeTags(Array.from({ length: 20 }, (_, i) => `tag-${i}`))).toHaveLength(12);
  });
});

/* -------------------------------------------------------------------------- */

describe("normalizeRatingHistory", () => {
  const entries = [
    { contestId: 2001, contestName: "Round 2001", rank: 300, ratingUpdateTimeSeconds: 100, oldRating: 1400, newRating: 1410 },
    { contestId: 2007, contestName: "Round 2007", rank: 100, ratingUpdateTimeSeconds: 700, oldRating: 1500, newRating: 1530 },
    { contestId: 2002, contestName: "Round 2002", rank: 400, ratingUpdateTimeSeconds: 200, oldRating: 1410, newRating: 1420 },
    { contestId: 2006, contestName: "Round 2006", rank: 150, ratingUpdateTimeSeconds: 600, oldRating: 1470, newRating: 1500 },
    { contestId: 2005, contestName: "Round 2005", rank: 120, ratingUpdateTimeSeconds: 500, oldRating: 1450, newRating: 1470 },
    { contestId: 2004, contestName: "Round 2004", rank: 130, ratingUpdateTimeSeconds: 400, oldRating: 1430, newRating: 1450 },
    { contestId: 2003, contestName: "Round 2003", rank: 140, ratingUpdateTimeSeconds: 300, oldRating: 1420, newRating: 1430 },
  ];

  it("selects the latest five rated contests sorted newest-first with deltas", () => {
    const result = normalizeRatingHistory({ status: "OK", result: entries });
    expect(result.map((item) => item.contestId)).toEqual([2007, 2006, 2005, 2004, 2003]);
    expect(result[0]).toEqual({
      contestId: 2007,
      contestName: "Round 2007",
      rank: 100,
      ratingUpdateTimeSeconds: 700,
      oldRating: 1500,
      newRating: 1530,
      delta: 30,
    });
    expect(result[4].delta).toBe(10);
  });

  it("accepts a raw result array and honours a custom positive limit", () => {
    expect(normalizeRatingHistory(entries, 2).map((item) => item.contestId)).toEqual([2007, 2006]);
    expect(normalizeRatingHistory(entries, Number.POSITIVE_INFINITY)).toHaveLength(7);
    expect(normalizeRatingHistory(entries, 0)).toHaveLength(5);
    expect(normalizeRatingHistory(entries, -4)).toHaveLength(5);
    expect(normalizeRatingHistory(entries, 99999)).toHaveLength(7);
  });

  it("skips malformed rows, deduplicates contest ids keeping the newest, and falls back on missing names", () => {
    const result = normalizeRatingHistory({
      status: "OK",
      result: [
        null,
        "bad",
        { contestId: 10, contestName: "Old duplicate", rank: 5, ratingUpdateTimeSeconds: 50, oldRating: 1000, newRating: 1010 },
        { contestId: 10, contestName: "New duplicate", rank: 4, ratingUpdateTimeSeconds: 80, oldRating: 1010, newRating: 1030 },
        { contestId: -1, contestName: "Bad id", rank: 1, ratingUpdateTimeSeconds: 90, oldRating: 1, newRating: 2 },
        { contestId: 11, contestName: "Bad rank", rank: 0, ratingUpdateTimeSeconds: 90, oldRating: 1, newRating: 2 },
        { contestId: 12, contestName: "Bad time", rank: 3, ratingUpdateTimeSeconds: "x", oldRating: 1, newRating: 2 },
        { contestId: 13, contestName: "Bad ratings", rank: 3, ratingUpdateTimeSeconds: 91, oldRating: -1, newRating: 2 },
        { contestId: 14, contestName: "", rank: 7, ratingUpdateTimeSeconds: 95, oldRating: 0, newRating: 1200 },
      ],
    });
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      contestId: 14,
      contestName: "Contest 14",
      delta: 1200,
    });
    expect(result[1]).toMatchObject({
      contestId: 10,
      contestName: "New duplicate",
      delta: 20,
    });
  });

  it("returns an empty list for failed envelopes, nulls, and non-arrays", () => {
    expect(normalizeRatingHistory({ status: "FAILED", comment: "boom" })).toEqual([]);
    expect(normalizeRatingHistory({ status: "OK", result: "nope" })).toEqual([]);
    expect(normalizeRatingHistory(null)).toEqual([]);
    expect(normalizeRatingHistory(42)).toEqual([]);
  });

  it("caps very large histories at 2000 entries when unlimited", () => {
    const huge = Array.from({ length: 2005 }, (_, i) => ({
      contestId: i + 1,
      contestName: `Round ${i + 1}`,
      rank: 10,
      ratingUpdateTimeSeconds: i + 1,
      oldRating: 1000,
      newRating: 1001,
    }));
    expect(normalizeRatingHistory(huge, Number.POSITIVE_INFINITY)).toHaveLength(2000);
  });
});

/* -------------------------------------------------------------------------- */

describe("normalizeContestSubmissions", () => {
  it("filters by contest id, normalizes fields, and sorts chronologically", () => {
    const payload = {
      status: "OK",
      result: [
        {
          id: 3,
          contestId: 2002,
          creationTimeSeconds: 1_700_000_300,
          verdict: "ok",
          programmingLanguage: "GNU C++17",
          problem: { contestId: 2002, index: " a ", name: "Easy Sum", rating: 800, tags: ["Implementation", "math", "math", 5] },
        },
        {
          id: 1,
          contestId: 2002,
          creationTimeSeconds: 1_700_000_100,
          verdict: "WRONG_ANSWER",
          problem: { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
        },
        {
          id: 2,
          contestId: 9999,
          creationTimeSeconds: 1_700_000_150,
          verdict: "OK",
          problem: { index: "A", name: "Other contest", rating: 800 },
        },
        {
          id: 4,
          contestId: 2002,
          creationTimeSeconds: 1_700_000_050,
          verdict: "OK",
          problem: { contestId: 2002, index: "B", name: "No Metadata" },
        },
        { id: 5, contestId: 2002, creationTimeSeconds: 1_700_000_200, verdict: "", problem: { index: "A", name: "No verdict" } },
        { id: 6, contestId: 2002, creationTimeSeconds: 1_700_000_200, verdict: "OK", problem: { index: "bad index!", name: "Bad" } },
        { id: 7, contestId: 2002, creationTimeSeconds: -5, verdict: "OK", problem: { index: "C", name: "Bad time" } },
        {
          id: 8,
          contestId: 2002,
          creationTimeSeconds: 1_700_000_250,
          verdict: "COMPILATION_ERROR",
          problem: { index: "B", name: "No Metadata" },
        },
        null,
      ],
    };
    const result = normalizeContestSubmissions(payload, 2002);
    expect(result.map((item) => item.id)).toEqual([4, 1, 8, 3]);
    expect(result[3]).toEqual({
      id: 3,
      contestId: 2002,
      index: "A",
      name: "Easy Sum",
      verdict: "OK",
      creationTimeSeconds: 1_700_000_300,
      rating: 800,
      tags: ["implementation", "math"],
      programmingLanguage: "GNU C++17",
    });
    expect(result[0]).toMatchObject({
      index: "B",
      rating: null,
      tags: [],
      programmingLanguage: null,
      verdict: "OK",
    });
    expect(result[2]).toMatchObject({ index: "B", verdict: "COMPILATION_ERROR" });
  });

  it("uses problem.contestId when the top-level contestId is missing", () => {
    const result = normalizeContestSubmissions(
      [
        {
          id: 1,
          creationTimeSeconds: 10,
          verdict: "OK",
          problem: { contestId: 55, index: "A", name: "Nested contest id" },
        },
      ],
      55,
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ contestId: 55, index: "A" });
  });

  it("returns an empty list for invalid contest ids, failed envelopes, and non-arrays", () => {
    expect(normalizeContestSubmissions({ status: "OK", result: [] }, 0)).toEqual([]);
    expect(normalizeContestSubmissions({ status: "OK", result: [] }, 1.5)).toEqual([]);
    expect(normalizeContestSubmissions({ status: "FAILED", comment: "no" }, 2002)).toEqual([]);
    expect(normalizeContestSubmissions(null, 2002)).toEqual([]);
  });

  it("bounds status payloads to 10000 entries", () => {
    const huge = Array.from({ length: 10005 }, (_, i) => ({
      id: i + 1,
      contestId: 2002,
      creationTimeSeconds: 100 + i,
      verdict: "OK",
      problem: { index: "A", name: "P" },
    }));
    const result = normalizeContestSubmissions(huge, 2002);
    expect(result).toHaveLength(10000);
    expect(result[result.length - 1].creationTimeSeconds).toBe(100 + 9999);
  });

  it("keeps multiple attempts per problem and treats indices case-insensitively", () => {
    const result = normalizeContestSubmissions(
      [
        { id: 1, contestId: 7, creationTimeSeconds: 1, verdict: "WRONG_ANSWER", problem: { index: "c1", name: "C1" } },
        { id: 2, contestId: 7, creationTimeSeconds: 2, verdict: "OK", problem: { index: "C1", name: "C1" } },
      ],
      7,
    );
    expect(result.map((item) => [item.index, item.verdict])).toEqual([
      ["C1", "WRONG_ANSWER"],
      ["C1", "OK"],
    ]);
  });
});

/* -------------------------------------------------------------------------- */

describe("normalizeContestStandings", () => {
  const rawPayload = {
    status: "OK",
    result: {
      contest: { contestId: 2002, name: "Round 2002", startTimeSeconds: 1_700_000_000, durationSeconds: 7200 },
      problems: [
        { index: "a", name: "Easy Sum", rating: 800, tags: ["Implementation", "math", "math"] },
        { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
        { index: "A", name: "Duplicate index", rating: 900 },
        { index: "bad index!", name: "Bad" },
        null,
      ],
      rows: [
        {
          rank: 5,
          points: 1500.5,
          party: { members: [{ handle: "alice" }, { handle: " bob " }, { handle: "" }] },
          problemResults: [
            { index: "a", points: 500, rejectedAttemptCount: 2.9, bestSubmissionTimeSeconds: 1200, type: "FINAL" },
            { index: "bad!", points: 1 },
            null,
          ],
        },
        { rank: null, points: "x", party: null, problemResults: null },
        "bad row",
      ],
    },
  };

  it("normalizes contest timing, problem metadata, and rows from the envelope", () => {
    const standings = normalizeContestStandings(rawPayload);
    expect(standings).not.toBeNull();
    expect(standings?.contest).toEqual({
      contestId: 2002,
      name: "Round 2002",
      startTimeSeconds: 1_700_000_000,
      durationSeconds: 7200,
      endTimeSeconds: 1_700_007_200,
    });
    expect(standings?.problems).toEqual([
      { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation", "math"] },
      { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
    ]);
    expect(standings?.rows).toHaveLength(2);
    expect(standings?.rows[0]).toEqual({
      rank: 5,
      points: 1500.5,
      partyMembers: ["alice", "bob"],
      problemResults: [
        {
          index: "A",
          points: 500,
          rejectedAttemptCount: 2,
          bestSubmissionTimeSeconds: 1200,
          type: "FINAL",
        },
      ],
    });
    expect(standings?.rows[1]).toEqual({
      rank: null,
      points: null,
      partyMembers: [],
      problemResults: [],
    });
  });

  it("accepts a raw result object without an envelope", () => {
    const standings = normalizeContestStandings(rawPayload.result);
    expect(standings?.contest.contestId).toBe(2002);
    expect(standings?.problems).toHaveLength(2);
  });

  it("returns null for malformed payloads, failed envelopes, and missing problems", () => {
    expect(normalizeContestStandings(null)).toBeNull();
    expect(normalizeContestStandings({ status: "FAILED", comment: "no" })).toBeNull();
    expect(normalizeContestStandings({ status: "OK", result: { contest: {}, rows: [] } })).toBeNull();
    expect(normalizeContestStandings({ result: "nope" })).toBeNull();
  });

  it("handles missing contest info and negative optional row values gracefully", () => {
    const standings = normalizeContestStandings({
      status: "OK",
      result: {
        problems: [{ index: "A", name: "", tags: "bad" }, { index: "B", rating: 0 }],
        rows: [
          {
            rank: 0,
            points: 0,
            party: { members: [] },
            problemResults: [
              { index: "A", points: null, rejectedAttemptCount: -1, bestSubmissionTimeSeconds: -1, type: "" },
            ],
          },
        ],
      },
    });
    expect(standings?.contest).toEqual({
      contestId: null,
      name: null,
      startTimeSeconds: null,
      durationSeconds: null,
      endTimeSeconds: null,
    });
    expect(standings?.problems).toEqual([
      { index: "A", name: "Problem A", rating: null, tags: [] },
      { index: "B", name: "Problem B", rating: null, tags: [] },
    ]);
    expect(standings?.rows[0]).toEqual({
      rank: null,
      points: 0,
      partyMembers: [],
      problemResults: [
        {
          index: "A",
          points: null,
          rejectedAttemptCount: null,
          bestSubmissionTimeSeconds: null,
          type: null,
        },
      ],
    });
  });

  it("caps problems at 50 and rows at 1000", () => {
    const problems = Array.from({ length: 60 }, (_, i) => ({
      index: `P${i}`.slice(0, 6),
      name: `Problem ${i}`,
    }));
    // Use unique single-character-ish valid indices via base36.
    const uniqueProblems = Array.from({ length: 60 }, (_, i) => ({
      index: i.toString(36).toUpperCase().slice(0, 6),
      name: `Problem ${i}`,
    }));
    const rows = Array.from({ length: 1005 }, (_, i) => ({ rank: i + 1, points: i, party: { members: [] } }));
    const standings = normalizeContestStandings({
      status: "OK",
      result: { contest: { contestId: 1, name: "Big" }, problems: uniqueProblems.length ? uniqueProblems : problems, rows },
    });
    expect(standings?.problems).toHaveLength(50);
    expect(standings?.rows).toHaveLength(1000);
  });
});

/* -------------------------------------------------------------------------- */

describe("buildContestAnalytics", () => {
  it("computes per-problem status, attempts, wrong attempts before first OK, and solve times", () => {
    const submissions = [
      makeSub({ id: 1, contestId: 2002, index: "A", name: "Easy Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, rating: 800, tags: ["implementation"] }),
      makeSub({ id: 2, contestId: 2002, index: "A", name: "Easy Sum", verdict: "COMPILATION_ERROR", creationTimeSeconds: START + 400 }),
      makeSub({ id: 3, contestId: 2002, index: "A", name: "Easy Sum", verdict: "OK", creationTimeSeconds: START + 900 }),
      makeSub({ id: 4, contestId: 2002, index: "A", name: "Easy Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 1200 }),
      makeSub({ id: 5, contestId: 2002, index: "B", name: "Hard DP", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 1000, rating: 1800, tags: ["dp"] }),
      makeSub({ id: 6, contestId: 2002, index: "B", name: "Hard DP", verdict: "TIME_LIMIT_EXCEEDED", creationTimeSeconds: START + 1100 }),
      makeSub({ id: 7, contestId: 2002, index: "B", name: "Hard DP", verdict: "COMPILATION_ERROR", creationTimeSeconds: START + 1150 }),
    ];
    const analytics = buildContestAnalytics({
      contest: { contestId: 2002, contestName: "Round 2002", rank: 100, oldRating: 1400, newRating: 1450 },
      submissions,
      standings: makeStandings({
        problems: [
          { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
          { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
          { index: "C", name: "Unattempted Graph", rating: 2000, tags: ["graphs"] },
        ],
      }),
    });

    expect(analytics.problems.map((problem) => problem.index)).toEqual(["A", "B", "C"]);
    const [a, b, c] = analytics.problems;

    expect(a).toMatchObject({
      solved: true,
      status: "solved",
      attempts: 4,
      wrongAttempts: 1,
      cleanFirstSolve: false,
      firstOkTimeSeconds: START + 900,
      solveTimeSeconds: 900,
      lastSubmissionTimeSeconds: START + 1200,
      rating: 800,
      tags: ["implementation"],
      problemUrl: "https://codeforces.com/contest/2002/problem/A",
    });
    expect(b).toMatchObject({
      solved: false,
      status: "attempted-unsolved",
      attempts: 3,
      wrongAttempts: 2,
      cleanFirstSolve: false,
      firstOkTimeSeconds: null,
      solveTimeSeconds: null,
      lastSubmissionTimeSeconds: START + 1150,
    });
    expect(c).toMatchObject({
      solved: false,
      status: "unattempted",
      attempts: 0,
      wrongAttempts: 0,
      firstOkTimeSeconds: null,
      solveTimeSeconds: null,
      lastSubmissionTimeSeconds: null,
      name: "Unattempted Graph",
      rating: 2000,
      tags: ["graphs"],
    });
    expect(analytics.solvedProblems.map((p) => p.index)).toEqual(["A"]);
    expect(analytics.attemptedUnsolvedProblems.map((p) => p.index)).toEqual(["B"]);
    expect(analytics.unattemptedProblems.map((p) => p.index)).toEqual(["C"]);
    expect(analytics.contest).toMatchObject({
      contestId: 2002,
      oldRating: 1400,
      newRating: 1450,
      delta: 50,
      rank: 100,
      startTimeSeconds: START,
      durationSeconds: 7200,
      hasStandings: true,
    });
  });

  it("derives problem metadata from submissions when standings are unavailable", () => {
    const analytics = buildContestAnalytics({
      contest: { contestId: 2002, contestName: "Round", oldRating: 1200, newRating: 1210 },
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "OK", creationTimeSeconds: 100, rating: 800, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "OK", creationTimeSeconds: 200, tags: ["math"] }),
        makeSub({ contestId: 9999, index: "B", name: "Other contest", verdict: "OK", creationTimeSeconds: 150, rating: 2000 }),
      ],
      standings: null,
    });
    expect(analytics.problems).toHaveLength(1);
    expect(analytics.problems[0]).toMatchObject({
      index: "A",
      name: "Easy Sum",
      rating: 800,
      tags: ["implementation", "math"],
      solved: true,
      cleanFirstSolve: true,
      attempts: 2,
      solveTimeSeconds: null,
    });
    expect(analytics.contest.hasStandings).toBe(false);
    expect(analytics.contest.startTimeSeconds).toBeNull();
    expect(analytics.contest.delta).toBe(10);
  });

  it("treats a first-submission OK as a clean first solve even with later submissions", () => {
    const analytics = buildContestAnalytics({
      contest: { contestId: 2002, contestName: "Round", oldRating: 1200, newRating: 1210 },
      submissions: [
        makeSub({ id: 1, contestId: 2002, index: "A", verdict: "OK", creationTimeSeconds: 100 }),
        makeSub({ id: 2, contestId: 2002, index: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: 200 }),
        makeSub({ id: 3, contestId: 2002, index: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: 100 }),
        makeSub({ id: 4, contestId: 2002, index: "B", verdict: "OK", creationTimeSeconds: 200 }),
      ],
    });
    const [a, b] = analytics.problems;
    expect(a.cleanFirstSolve).toBe(true);
    expect(a.wrongAttempts).toBe(0);
    expect(a.attempts).toBe(2);
    expect(b.cleanFirstSolve).toBe(false);
    expect(b.wrongAttempts).toBe(1);
    expect(analytics.stats.cleanFirstSolveCount).toBe(1);
    expect(analytics.stats.wrongSubmissions).toBe(1);
    expect(analytics.stats.firstSolveRate).toBe(50);
  });

  it("computes averages, rating gap, median, fastest, and attempt load", () => {
    const analytics = buildContestAnalytics({
      contest: { contestId: 2002, contestName: "Round", oldRating: 1000, newRating: 1020 },
      submissions: [
        makeSub({ contestId: 2002, index: "A", verdict: "OK", creationTimeSeconds: START + 600, rating: 800 }),
        makeSub({ contestId: 2002, index: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 1200, rating: 1300 }),
        makeSub({ contestId: 2002, index: "B", verdict: "OK", creationTimeSeconds: START + 3600, rating: 1300 }),
      ],
      standings: makeStandings({
        problems: [
          { index: "A", name: "A", rating: 800, tags: [] },
          { index: "B", name: "B", rating: 1300, tags: [] },
          { index: "C", name: "C", rating: 1700, tags: [] },
        ],
      }),
    });
    expect(analytics.stats).toMatchObject({
      solvedCount: 2,
      attemptedCount: 2,
      unsolvedAttemptedCount: 0,
      unattemptedCount: 1,
      totalProblems: 3,
      totalSubmissions: 3,
      wrongSubmissions: 1,
      cleanFirstSolveCount: 1,
      averageSolvedRating: 1050,
      maxSolvedRating: 1300,
      ratingGap: 50,
      fastestSolve: 600,
      medianSolveTime: 2100,
      attemptLoadMinutes: 80,
      firstSolveRate: 50,
    });
    expect(analytics.stats.timingBuckets).toEqual({
      under15: 1,
      from15To30: 0,
      from30To60: 0,
      from60To120: 1,
      over120: 0,
    });
  });

  it("buckets solve times and computes median for odd counts", () => {
    const offsets = [15 * 60 - 1, 15 * 60, 30 * 60, 60 * 60, 5 * 3600];
    const problems: NormalizedStandingsProblem[] = offsets.map((_, i) => ({
      index: String.fromCharCode(65 + i),
      name: `P${i}`,
      rating: 1000,
      tags: [],
    }));
    const submissions = offsets.map((offset, i) =>
      makeSub({
        contestId: 2002,
        index: String.fromCharCode(65 + i),
        verdict: "OK",
        creationTimeSeconds: START + offset,
      }),
    );
    const analytics = scenarioAnalytics({ submissions, problems });
    expect(analytics.stats.timingBuckets).toEqual({
      under15: 1,
      from15To30: 1,
      from30To60: 1,
      from60To120: 1,
      over120: 1,
    });
    expect(analytics.stats.fastestSolve).toBe(899);
    expect(analytics.stats.medianSolveTime).toBe(1800);
  });

  it("handles contests with no solved problems or no submissions", () => {
    const noSolved = buildContestAnalytics({
      contest: { contestId: 2002, contestName: "Round", oldRating: 1400, newRating: 1380 },
      submissions: [makeSub({ contestId: 2002, index: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: 50 })],
    });
    expect(noSolved.stats).toMatchObject({
      solvedCount: 0,
      attemptedCount: 1,
      unsolvedAttemptedCount: 1,
      averageSolvedRating: null,
      maxSolvedRating: null,
      ratingGap: null,
      fastestSolve: null,
      medianSolveTime: null,
      wrongSubmissions: 1,
      attemptLoadMinutes: 10,
      cleanFirstSolveCount: 0,
      firstSolveRate: 0,
    });

    const empty = buildContestAnalytics({
      contest: { contestId: 1999, contestName: "Empty", rank: 0, oldRating: null, newRating: null },
      submissions: [],
    });
    expect(empty.problems).toEqual([]);
    expect(empty.stats).toMatchObject({
      solvedCount: 0,
      attemptedCount: 0,
      totalProblems: 0,
      wrongSubmissions: 0,
      attemptLoadMinutes: 0,
      firstSolveRate: null,
    });
    expect(empty.contest).toMatchObject({
      rank: null,
      oldRating: null,
      newRating: null,
      delta: null,
      hasStandings: false,
    });
  });

  it("keeps unchecked submissions for the requested contest only and preserves standings order", () => {
    const analytics = buildContestAnalytics({
      contest: { contestId: 55, contestName: "Mixed", oldRating: 1000, newRating: 1010 },
      submissions: [
        makeSub({ contestId: 55, index: "B", verdict: "OK", creationTimeSeconds: 10 }),
        makeSub({ contestId: 56, index: "A", verdict: "OK", creationTimeSeconds: 11 }),
        makeSub({ contestId: 55, index: "invalid index", verdict: "OK", creationTimeSeconds: 12 }),
        makeSub({ contestId: 55, index: "Z", verdict: "WRONG_ANSWER", creationTimeSeconds: 13 }),
      ],
      standings: makeStandings({
        contestId: 55,
        problems: [
          { index: "B", name: "Second in standings first", rating: 1000, tags: [] },
          { index: "A", name: "Unattempted A", rating: 800, tags: [] },
        ],
      }),
    });
    expect(analytics.problems.map((problem) => problem.index)).toEqual(["B", "A", "Z"]);
    expect(analytics.problems[2]).toMatchObject({ status: "attempted-unsolved", attempts: 1 });
  });

  it("leaves timing fields null and avoid crashing when start time is unknown", () => {
    const analytics = buildContestAnalytics({
      contest: { contestId: 2002, contestName: "No start", oldRating: 1200, newRating: 1210 },
      submissions: [makeSub({ contestId: 2002, index: "A", verdict: "OK", creationTimeSeconds: 500 })],
      standings: { contest: { contestId: 2002, name: null, startTimeSeconds: null, durationSeconds: null, endTimeSeconds: null }, problems: [{ index: "A", name: "A", rating: 800, tags: [] }], rows: [] },
    });
    expect(analytics.problems[0].solveTimeSeconds).toBeNull();
    expect(analytics.stats.fastestSolve).toBeNull();
    expect(analytics.stats.medianSolveTime).toBeNull();
    expect(analytics.stats.attemptLoadMinutes).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */

describe("tag insights and CSCosmos practice links", () => {
  it("maps known tags to verified CSCosmos pages and falls back to the topics index", () => {
    expect(getTagPracticeLink("DP")).toEqual({
      label: "CSCosmos: Dynamic Programming",
      href: "https://cscosmos.vercel.app/dsa/dynamic-programming-state-transitions",
    });
    expect(getTagPracticeLink("Binary   Search").href).toBe(
      "https://cscosmos.vercel.app/dsa/binary-search-monotonic-search",
    );
    expect(getTagPracticeLink("unknown-tag")).toEqual({
      label: "CSCosmos: Browse topics",
      href: CSCOSMOS_TOPICS_URL,
    });
    for (const tag of [
      "implementation",
      "sortings",
      "hashing",
      "strings",
      "tries",
      "number theory",
      "math",
      "matrices",
      "dsu",
      "shortest paths",
      "graphs",
      "dfs and similar",
      "segment tree",
      "geometry",
      "recursion",
    ]) {
      expect(getTagPracticeLink(tag).href.startsWith("https://cscosmos.vercel.app/")).toBe(true);
    }
    expect(CSCOSMOS_TOPICS_URL).toBe("https://cscosmos.vercel.app/topics");
  });

  it("ranks strengths by no-unsolved tags, clean solves, and solved counts", () => {
    const analytics = scenarioAnalytics({
      submissions: [
        makeSub({ contestId: 2002, index: "A", verdict: "OK", creationTimeSeconds: START + 100, tags: ["implementation", "math"] }),
        makeSub({ contestId: 2002, index: "B", verdict: "OK", creationTimeSeconds: START + 200, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "C", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "D", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 310, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "D", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 320, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "E", verdict: "OK", creationTimeSeconds: START + 400, tags: ["greedy"] }),
        makeSub({ contestId: 2002, index: "F", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 500, tags: ["greedy"] }),
      ],
    });
    const strengths = analytics.tagInsights.strengths;
    expect(strengths.map((item) => item.tag)).toEqual([
      "implementation",
      "math",
      "greedy",
    ]);
    expect(strengths[0]).toMatchObject({
      solvedCount: 2,
      unsolvedCount: 0,
      attemptedCount: 2,
      cleanSolvedCount: 2,
      accuracy: 100,
      practice: { href: "https://cscosmos.vercel.app/dsa/arrayviz" },
    });
    expect(strengths[2]).toMatchObject({ tag: "greedy", solvedCount: 1, unsolvedCount: 1, accuracy: 50 });
  });

  it("ranks focus tags from unsolved misses by misses, wrong attempts, and tag name", () => {
    const analytics = scenarioAnalytics({
      submissions: [
        makeSub({ contestId: 2002, index: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 100, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 110, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 200, tags: ["graphs"] }),
        makeSub({ contestId: 2002, index: "C", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, tags: ["dp", "graphs"] }),
        makeSub({ contestId: 2002, index: "D", verdict: "OK", creationTimeSeconds: START + 400, tags: ["implementation"] }),
      ],
    });
    const focus = analytics.tagInsights.focusTags;
    expect(focus[0]).toMatchObject({
      tag: "dp",
      solvedCount: 0,
      unsolvedCount: 2,
      wrongAttempts: 3,
      accuracy: 0,
    });
    expect(focus[1]).toMatchObject({
      tag: "graphs",
      solvedCount: 0,
      unsolvedCount: 2,
      wrongAttempts: 2,
    });
    expect(focus.every((item) => item.unsolvedCount > 0)).toBe(true);
    expect(focus.length).toBeLessThanOrEqual(4);
  });

  it("falls back to least practiced core tags when there are no misses", () => {
    const analytics = scenarioAnalytics({
      submissions: [
        makeSub({ contestId: 2002, index: "A", verdict: "OK", creationTimeSeconds: START + 100, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "B", verdict: "OK", creationTimeSeconds: START + 200, tags: ["greedy"] }),
      ],
      problems: [
        { index: "A", name: "A", rating: 800, tags: ["implementation"] },
        { index: "B", name: "B", rating: 900, tags: ["greedy"] },
        { index: "C", name: "C", rating: 2000, tags: ["rare-unpracticed-tag"] },
      ],
    });
    const focus = analytics.tagInsights.focusTags;
    expect(focus.map((item) => item.tag)).toEqual(["math", "dp", "binary search", "sortings"]);
    expect(focus.every((item) => item.unsolvedCount === 0 && item.solvedCount === 0)).toBe(true);
    expect(focus[0].practice.href).toBe(
      "https://cscosmos.vercel.app/dsa/number-theory-gcd-modulo",
    );
    // Unattempted problem tags never count as practiced.
    const tags = [
      ...analytics.tagInsights.strengths.map((item) => item.tag),
      ...focus.map((item) => item.tag),
    ];
    expect(tags).not.toContain("rare-unpracticed-tag");
  });

  it("limits tag insights and ignores unattempted problems for tag counts", () => {
    const submissions = Array.from({ length: 6 }, (_, i) =>
      makeSub({
        contestId: 2002,
        index: String.fromCharCode(65 + i),
        verdict: "OK",
        creationTimeSeconds: START + 100 + i,
        tags: [`tag-${i}`],
      }),
    );
    const analytics = scenarioAnalytics({
      submissions,
      problems: [
        { index: "A", name: "A", rating: 800, tags: ["tag-0"] },
        { index: "G", name: "G", rating: 2000, tags: ["never-attempted-tag"] },
      ],
    });
    expect(analytics.tagInsights.strengths).toHaveLength(4);
    expect(analytics.tagInsights.strengths.map((item) => item.tag)).toEqual([
      "tag-0",
      "tag-1",
      "tag-2",
      "tag-3",
    ]);
    const allTagNames = [
      ...analytics.tagInsights.strengths.map((item) => item.tag),
      ...analytics.tagInsights.focusTags.map((item) => item.tag),
    ];
    expect(allTagNames).not.toContain("never-attempted-tag");
    const direct = buildTagInsights(analytics.problems, 2);
    expect(direct.strengths).toHaveLength(2);
    expect(direct.focusTags).toHaveLength(2);
  });
});

/* -------------------------------------------------------------------------- */

describe("buildUpsolveQueue", () => {
  function queueScenario(): ContestAnalytics {
    return scenarioAnalytics({
      oldRating: 1400,
      submissions: [
        makeSub({ contestId: 2002, index: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 100, rating: 1000, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 200, rating: 1500, tags: ["graphs"] }),
        makeSub({ contestId: 2002, index: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 210, rating: 1500, tags: ["graphs"] }),
        makeSub({ contestId: 2002, index: "C", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, rating: 1500, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "D", verdict: "OK", creationTimeSeconds: START + 400, rating: 800, tags: ["implementation"] }),
      ],
      problems: [
        { index: "A", name: "Below Band", rating: 1000, tags: ["dp"] },
        { index: "B", name: "At Band", rating: 1500, tags: ["graphs"] },
        { index: "C", name: "At Band Two", rating: 1500, tags: ["implementation"] },
        { index: "D", name: "Solved", rating: 800, tags: ["implementation"] },
        { index: "E", name: "Unattempted Close", rating: 1600, tags: ["math"] },
        { index: "F", name: "Unattempted Far", rating: 2200, tags: ["geometry"] },
        { index: "G", name: "Unattempted Far Two", rating: 2400, tags: [] },
      ],
    });
  }

  it("sorts attempted-unsolved problems by rating proximity, wrong attempts, attempts, then index", () => {
    const queue = buildUpsolveQueue(queueScenario());
    expect(queue.map((item) => item.index)).toEqual(["B", "C", "A", "E", "F"]);
    expect(queue[0]).toMatchObject({
      contestId: 2002,
      index: "B",
      name: "At Band",
      rating: 1500,
      attempts: 2,
      wrongAttempts: 2,
      problemUrl: "https://codeforces.com/contest/2002/problem/B",
      unattempted: false,
      actions: [
        { id: "open", label: "Open on Codeforces", href: "https://codeforces.com/contest/2002/problem/B" },
        { id: "practice", label: "CSCosmos: BFS Traversal", href: "https://cscosmos.vercel.app/dsa/graph-traversal-bfs-level-order" },
      ],
    });
    expect(queue[2]).toMatchObject({ index: "A", attempts: 1, wrongAttempts: 1 });
  });

  it("adds up to two nearest unattempted problems flagged as unattempted", () => {
    const queue = buildUpsolveQueue(queueScenario());
    const unattempted = queue.filter((item) => item.unattempted);
    expect(unattempted.map((item) => item.index)).toEqual(["E", "F"]);
    expect(unattempted[0]).toMatchObject({
      rating: 1600,
      attempts: 0,
      wrongAttempts: 0,
      problemUrl: "https://codeforces.com/contest/2002/problem/E",
    });
  });

  it("caps the queue at six total, attempted problems first, and adds no unattempted without metadata", () => {
    const submissions = Array.from({ length: 7 }, (_, i) =>
      makeSub({
        contestId: 2002,
        index: String.fromCharCode(65 + i),
        verdict: "WRONG_ANSWER",
        creationTimeSeconds: START + 100 + i,
        rating: 1400 + i * 10,
        tags: [],
      }),
    );
    const withMetadata = scenarioAnalytics({
      oldRating: 1400,
      submissions,
      problems: [
        ...Array.from({ length: 7 }, (_, i) => ({
          index: String.fromCharCode(65 + i),
          name: `P${i}`,
          rating: 1400 + i * 10,
          tags: [],
        })),
        { index: "Z", name: "Extra unattempted", rating: 1410, tags: [] },
      ],
    });
    const queue = buildUpsolveQueue(withMetadata);
    expect(queue).toHaveLength(6);
    expect(queue.every((item) => !item.unattempted)).toBe(true);

    const noMetadata = scenarioAnalytics({
      oldRating: 1400,
      submissions: [
        makeSub({ contestId: 2002, index: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 100, rating: 1400, tags: [] }),
      ],
      hasStandings: false,
    });
    expect(noMetadata.problems).toHaveLength(1);
    const noMetaQueue = buildUpsolveQueue(noMetadata);
    expect(noMetaQueue).toHaveLength(1);
    expect(noMetaQueue[0].unattempted).toBe(false);
    expect(noMetaQueue[0].actions).toEqual([
      { id: "open", label: "Open on Codeforces", href: "https://codeforces.com/contest/2002/problem/A" },
    ]);
  });

  it("handles missing concern ratings, null old rating, and zero attempted-unsolved gracefully", () => {
    const analytics = scenarioAnalytics({
      oldRating: null,
      submissions: [],
      problems: [
        { index: "A", name: "No rating A", rating: null, tags: [] },
        { index: "B", name: "Rated B", rating: 1200, tags: [] },
        { index: "C", name: "Rated C", rating: 900, tags: [] },
      ],
    });
    const queue = buildUpsolveQueue(analytics);
    expect(queue).toHaveLength(2);
    expect(queue.map((item) => item.index)).toEqual(["C", "B"]);
    expect(queue.every((item) => item.unattempted)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */

describe("buildPostMortemNarrative", () => {
  it("celebrates a clean full clear and suggests stepping up", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1400,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "OK", creationTimeSeconds: START + 300, rating: 1300, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "B", name: "DP Intro", verdict: "OK", creationTimeSeconds: START + 600, rating: 1500, tags: ["dp"] }),
      ],
      problems: [
        { index: "A", name: "Easy Sum", rating: 1300, tags: ["implementation"] },
        { index: "B", name: "DP Intro", rating: 1500, tags: ["dp"] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.wentWell.join(" ")).toContain("Solved 2 of 2 problems — a full clear.");
    expect(narrative.wentWell.join(" ")).toContain(
      "Average solved rating (1400) matched or exceeded your pre-contest rating (1400).",
    );
    expect(narrative.wentWell.join(" ")).toContain("Fastest accepted solve landed in 5m.");
    expect(narrative.wentWell.join(" ")).toContain("Clean starts");
    expect(narrative.wentWell.join(" ")).toContain("Zero wrong submissions");
    expect(narrative.timeLeaks[0]).toContain("No major time leaks crossed the thresholds");
    expect(narrative.patterns.join(" ")).toContain("Solved problems lean on dp and implementation.");
    expect(narrative.patterns.join(" ")).toContain("Full clear of all 2 known problems");
    expect(narrative.nextSteps.join(" ")).toContain("Add a first greedy rep this week");
    expect(narrative.nextSteps.join(" ")).toContain("Step up to a harder division");
    expect(narrative.wentWell.length).toBeLessThanOrEqual(5);
  });

  it("flags unsolved attempts, repeated wrong answers, slow first solve, negative rating gap, and missing hard attempts", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1400,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, rating: 800, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 600 }),
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 900 }),
        makeSub({ contestId: 2002, index: "A", name: "Easy Sum", verdict: "OK", creationTimeSeconds: START + 3600 }),
        makeSub({ contestId: 2002, index: "B", name: "Greedy Pick", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 1000, rating: 1300, tags: ["greedy"] }),
        makeSub({ contestId: 2002, index: "B", name: "Greedy Pick", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 1100 }),
      ],
      problems: [
        { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
        { index: "B", name: "Greedy Pick", rating: 1300, tags: ["greedy"] },
        { index: "C", name: "Hard DP", rating: 1700, tags: ["dp"] },
        { index: "D", name: "Hard Graph", rating: 2000, tags: ["graphs"] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.wentWell.join(" ")).toContain("Solved 1 of 4 problems.");
    expect(narrative.wentWell.join(" ")).toContain("Strongest solved tag: implementation");
    expect(narrative.timeLeaks.join(" ")).toContain(
      "1 attempted problem stayed unsolved across 2 submissions.",
    );
    expect(narrative.timeLeaks.join(" ")).toContain("A Easy Sum took 3 wrong attempts before the accepted solve.");
    expect(narrative.timeLeaks.join(" ")).toContain(
      "Your first accepted solve came after 1h — the opening 30 minutes produced no accepted submission.",
    );
    expect(narrative.patterns.join(" ")).toContain("Unsolved attempts cluster in greedy (1 unsolved).");
    expect(narrative.patterns.join(" ")).toContain(
      "Average solved rating (800) sits 600 points below your pre-contest rating (1400)",
    );
    expect(narrative.patterns.join(" ")).toContain("No attempts on problems rated 1600+");
    expect(narrative.patterns.join(" ")).toContain("5 wrong submissions across the round");
    expect(narrative.nextSteps.join(" ")).toContain("Upsolve B Greedy Pick (1300) first");
    expect(narrative.nextSteps.join(" ")).toContain("Run one greedy drill");
    expect(narrative.nextSteps.join(" ")).toContain("Spend 30 minutes on one problem rated 1600+");
    expect(narrative.nextSteps.join(" ")).toContain("run the sample plus one hand-made edge case");
  });

  it("flags a slow median solve time and suggests an earlier scan", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1200,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "A", verdict: "OK", creationTimeSeconds: START + 3000, rating: 800, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "B", name: "B", verdict: "OK", creationTimeSeconds: START + 4800, rating: 1000, tags: ["implementation"] }),
      ],
      problems: [
        { index: "A", name: "A", rating: 800, tags: ["implementation"] },
        { index: "B", name: "B", rating: 1000, tags: ["implementation"] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.timeLeaks.join(" ")).toContain("Median accepted solve time was 1h 5m");
    expect(narrative.timeLeaks.join(" ")).toContain("Your first accepted solve came after 50m");
    expect(narrative.patterns.join(" ")).toContain("300 points below your pre-contest rating (1200)");
  });

  it("flags low first-solve rates and wrong-submission volume without crowding other rules", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1000,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 100, rating: 1000, tags: [] }),
        makeSub({ contestId: 2002, index: "A", name: "A", verdict: "OK", creationTimeSeconds: START + 200 }),
        makeSub({ contestId: 2002, index: "B", name: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, rating: 1000, tags: [] }),
        makeSub({ contestId: 2002, index: "B", name: "B", verdict: "OK", creationTimeSeconds: START + 400 }),
      ],
      problems: [
        { index: "A", name: "A", rating: 1000, tags: [] },
        { index: "B", name: "B", rating: 1000, tags: [] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.patterns.join(" ")).toContain(
      "Fewer than a third of attempted problems were accepted on the first submission",
    );
    expect(
      narrative.nextSteps.some((line) => line.includes("sample plus one hand-made edge case")),
    ).toBe(false);
  });

  it("notes accepted solves that landed after the contest window", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1400,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "A", verdict: "OK", creationTimeSeconds: START + 300, rating: 1300, tags: ["implementation"] }),
        makeSub({ contestId: 2002, index: "B", name: "B", verdict: "OK", creationTimeSeconds: START + 9000, rating: 1500, tags: ["dp"] }),
      ],
      problems: [
        { index: "A", name: "A", rating: 1300, tags: ["implementation"] },
        { index: "B", name: "B", rating: 1500, tags: ["dp"] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.patterns.join(" ")).toContain(
      "1 accepted solve landed after the contest window ended — treat it as a practice upsolve, not a live solve.",
    );
  });

  it("handles a round with zero solved problems", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1500,
      submissions: [
        makeSub({ contestId: 2002, index: "B", name: "Hard Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 100, rating: 1800, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "B", name: "Hard Sum", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 200 }),
      ],
      problems: [
        { index: "A", name: "Untouched", rating: 800, tags: ["implementation"] },
        { index: "B", name: "Hard Sum", rating: 1800, tags: ["dp"] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.wentWell.join(" ")).toContain(
      "Submitted attempts on 1 problem — you engaged with the round",
    );
    expect(narrative.timeLeaks.join(" ")).toContain(
      "1 attempted problem stayed unsolved across 2 submissions.",
    );
    expect(narrative.patterns.join(" ")).toContain(
      "No accepted solves this round: 1 attempted problem ended without an OK verdict.",
    );
    expect(narrative.patterns.join(" ")).toContain("Unsolved attempts cluster in dp (1 unsolved).");
    expect(narrative.nextSteps.join(" ")).toContain("Upsolve B Hard Sum (1800) first");
    expect(narrative.nextSteps.join(" ")).toContain("Run one dp drill");
  });

  it("handles no submissions/data deterministically with non-empty sections", () => {
    const analytics = buildContestAnalytics({
      contest: { contestId: 1999, contestName: "Empty Round", rank: 50, oldRating: 1400, newRating: 1380 },
      submissions: [],
    });
    const first = buildPostMortemNarrative(analytics);
    const second = buildPostMortemNarrative(analytics);
    expect(first).toEqual(second);
    expect(first.wentWell[0]).toContain("No problems or submissions were recorded");
    expect(first.timeLeaks[0]).toContain("No submission timings are available");
    expect(first.patterns[0]).toContain("Not enough problem data");
    expect(first.nextSteps.length).toBeGreaterThan(0);
    expect(first.nextSteps.join(" ")).toContain("submit one attempt");
    expect(first.wentWell.length).toBeLessThanOrEqual(5);
  });

  it("does not claim a full clear when standings metadata is unavailable", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1400,
      hasStandings: false,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "A", verdict: "OK", creationTimeSeconds: START + 100, rating: 1500, tags: ["implementation"] }),
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    expect(narrative.wentWell.join(" ")).not.toContain("full clear");
    expect(narrative.patterns.join(" ")).not.toContain("Full clear");
    expect(narrative.patterns.join(" ")).toContain("100 points above your pre-contest rating");
  });

  it("keeps every section non-empty and bounded for an unusual all-attempted scenario", () => {
    const analytics = scenarioAnalytics({
      oldRating: 1000,
      submissions: [
        makeSub({ contestId: 2002, index: "A", name: "A", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 100, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "B", name: "B", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 200, tags: ["dp"] }),
        makeSub({ contestId: 2002, index: "C", name: "C", verdict: "WRONG_ANSWER", creationTimeSeconds: START + 300, tags: ["dp"] }),
      ],
      problems: [
        { index: "A", name: "A", rating: 1200, tags: ["dp"] },
        { index: "B", name: "B", rating: 1200, tags: ["dp"] },
        { index: "C", name: "C", rating: 1200, tags: ["dp"] },
      ],
    });
    const narrative = buildPostMortemNarrative(analytics);
    for (const section of [
      narrative.wentWell,
      narrative.timeLeaks,
      narrative.patterns,
      narrative.nextSteps,
    ]) {
      expect(section.length).toBeGreaterThan(0);
      expect(section.length).toBeLessThanOrEqual(5);
    }
  });
});

/* -------------------------------------------------------------------------- */

describe("selection builder and Markdown export", () => {
  function selectionScenario() {
    return buildPostmortemSelection({
      contest: baseContest(),
      submissions: normalizeContestSubmissions(
        {
          status: "OK",
          result: [
            {
              id: 1,
              contestId: 2002,
              creationTimeSeconds: START + 300,
              verdict: "WRONG_ANSWER",
              problem: { index: "A", name: "Easy | Sum", rating: 800, tags: ["implementation"] },
            },
            {
              id: 2,
              contestId: 2002,
              creationTimeSeconds: START + 900,
              verdict: "OK",
              problem: { index: "A", name: "Easy | Sum", rating: 800, tags: ["implementation"] },
            },
            {
              id: 3,
              contestId: 2002,
              creationTimeSeconds: START + 1200,
              verdict: "WRONG_ANSWER",
              problem: { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
            },
          ],
        },
        2002,
      ),
      standings: makeStandings({
        problems: [
          { index: "A", name: "Easy | Sum", rating: 800, tags: ["implementation"] },
          { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
          { index: "C", name: "Extra Graph", rating: 1900, tags: ["graphs"] },
        ],
      }),
    });
  }

  it("composes analytics, upsolve queue, and narrative for a contest", () => {
    const selection = selectionScenario();
    expect(selection.contest.contestId).toBe(2002);
    expect(selection.analytics.stats.solvedCount).toBe(1);
    expect(selection.analytics.stats.unsolvedAttemptedCount).toBe(1);
    expect(selection.upsolveQueue.map((item) => item.index)).toEqual(["B", "C"]);
    expect(selection.narrative.nextSteps.length).toBeGreaterThan(0);
  });

  it("renders a deterministic Markdown report with tables, narrative, and practice links", () => {
    const selection = selectionScenario();
    const markdown = toPostMortemMarkdown({ handle: "mockuser", ...selection });
    expect(markdown).toBe(toPostMortemMarkdown({ handle: "mockuser", ...selection }));
    expect(markdown).toContain("# Contest Post-Mortem — mockuser");
    expect(markdown).toContain("**Contest:** [Round 2002](https://codeforces.com/contest/2002)");
    expect(markdown).toContain("Rating 1400 → 1440 (+40)");
    expect(markdown).toContain("## Summary");
    expect(markdown).toContain("## What went well");
    expect(markdown).toContain("## Where time leaked");
    expect(markdown).toContain("## Patterns to fix");
    expect(markdown).toContain("## Next steps");
    expect(markdown).toContain("## Solved problems");
    expect(markdown).toContain("## Upsolve queue");
    expect(markdown).toContain("## Tag insights");
    expect(markdown).toContain("### Strengths");
    expect(markdown).toContain("### Focus tags");
    expect(markdown).toContain("[A — Easy \\| Sum](https://codeforces.com/contest/2002/problem/A)");
    expect(markdown).toContain(
      "| [B — Hard DP](https://codeforces.com/contest/2002/problem/B) | 1800 | dp | 1 | 1 | Attempted, unsolved |",
    );
    expect(markdown).toContain(
      "| [C — Extra Graph](https://codeforces.com/contest/2002/problem/C) | 1900 | graphs | 0 | 0 | Unattempted |",
    );
    expect(markdown).toContain("https://cscosmos.vercel.app/dsa/arrayviz");
    expect(markdown).toContain("not an official Codeforces penalty");
  });

  it("escapes Markdown special characters in handles, contest names, and problem names", () => {
    const selection = buildPostmortemSelection({
      contest: baseContest({ contestName: "Round *Stars* [x]" }),
      submissions: [
        makeSub({
          contestId: 2002,
          index: "A",
          name: "Pipe | _under_ `tick`\nline",
          verdict: "OK",
          creationTimeSeconds: START + 100,
          rating: 800,
          tags: ["implementation"],
        }),
      ],
      standings: null,
    });
    const markdown = toPostMortemMarkdown({ handle: "user_*one", ...selection });
    expect(markdown).toContain("# Contest Post-Mortem — user\\_\\*one");
    expect(markdown).toContain("Round \\*Stars\\* \\[x\\]");
    expect(markdown).toContain("Pipe \\| \\_under\\_ \\`tick\\` line");
  });

  it("handles empty analytics and an empty upsolve queue in Markdown", () => {
    const selection = buildPostmortemSelection({
      contest: baseContest({ oldRating: 1000, newRating: 1000, delta: 0, rank: 3 }),
      submissions: [],
      standings: null,
    });
    const markdown = toPostMortemMarkdown({ handle: "newbie", ...selection });
    expect(markdown).toContain("_No solved problems recorded for this contest._");
    expect(markdown).toContain("_No upsolve recommendations for this contest._");
    expect(markdown).toContain("**Solved:** 0 problems");
    expect(markdown).toContain("_No solved-problem tag strengths yet._");
  });
});

/* -------------------------------------------------------------------------- */

describe("spaced upsolve state helpers", () => {
  const HANDLE = "MockUser";
  const CONTEST = 2002;
  const KEY = "2002:A";

  it("uses the documented storage key and scope/problem key helpers", () => {
    expect(POSTMORTEM_UPSOLVE_STORAGE_KEY).toBe("contestradar:postmortem:upsolve:v1");
    expect(getUpsolveScopeKey(" MockUser ", CONTEST)).toBe("mockuser:2002");
    expect(getUpsolveProblemKey(CONTEST, " a ")).toBe("2002:A");
  });

  it("safely parses malformed input and drops invalid scopes and items", () => {
    expect(parseUpsolveStore(null)).toEqual({});
    expect(parseUpsolveStore("")).toEqual({});
    expect(parseUpsolveStore("not json")).toEqual({});
    expect(parseUpsolveStore("[1,2]")).toEqual({});
    const parsed = parseUpsolveStore(
      JSON.stringify({
        "MockUser:2002": { "2002:A": { status: "queued", addedAt: 10, dueAt: 10 } },
        "bad handle:2002": { "2002:A": { status: "queued", addedAt: 10, dueAt: 10 } },
        "mockuser:0": { "2002:A": { status: "queued", addedAt: 10, dueAt: 10 } },
        "mockuser:2002": {
          "2002:A": { status: "archived", addedAt: 10, dueAt: 10 },
          "2002:B": { status: "queued", addedAt: 0, dueAt: 10 },
          "2002:C": { status: "queued", addedAt: 10, dueAt: "x" },
          "bad key!": { status: "queued", addedAt: 10, dueAt: 10 },
          "2002:D": { status: "done", addedAt: 10, dueAt: 20, reviews: 9, extra: true },
          "2002:E": { status: "queued", addedAt: 11, dueAt: 11, reviews: -3 },
        },
      }),
    );
    expect(Object.keys(parsed)).toEqual(["mockuser:2002"]);
    expect(parsed["mockuser:2002"]["2002:A"]).toBeUndefined();
    expect(parsed["mockuser:2002"]["2002:D"]).toEqual({
      status: "done",
      addedAt: 10,
      dueAt: 20,
      reviews: 2,
    });
    expect(parsed["mockuser:2002"]["2002:E"]).toEqual({
      status: "queued",
      addedAt: 11,
      dueAt: 11,
      reviews: 0,
    });
  });

  it("enforces parse caps for raw length, scopes, and items per scope", () => {
    expect(parseUpsolveStore(`{${" ".repeat(200_001)}}`)).toEqual({});
    const manyScopes: Record<string, unknown> = {};
    for (let i = 0; i < 55; i += 1) {
      manyScopes[`user${i}:1`] = {
        "1:A": { status: "queued", addedAt: 100 + i, dueAt: 100 + i },
      };
    }
    expect(Object.keys(parseUpsolveStore(JSON.stringify(manyScopes)))).toHaveLength(
      UPSOLVE_MAX_SCOPES,
    );

    const manyItems: Record<string, unknown> = {};
    for (let i = 0; i < 55; i += 1) {
      manyItems[`2002:P${i}`] = { status: "queued", addedAt: 100 + i, dueAt: 100 + i };
    }
    const parsed = parseUpsolveStore(JSON.stringify({ "mockuser:2002": manyItems }));
    expect(Object.keys(parsed["mockuser:2002"])).toHaveLength(UPSOLVE_MAX_ITEMS_PER_SCOPE);
  });

  it("toggles an upsolve item on (queued due today) and off (removes empty scope)", () => {
    const added = toggleUpsolve("", HANDLE, CONTEST, KEY, NOW);
    const parsed = JSON.parse(added) as Record<string, Record<string, unknown>>;
    expect(Object.keys(parsed)).toEqual(["mockuser:2002"]);
    expect(parsed["mockuser:2002"]["2002:A"]).toEqual({
      status: "queued",
      addedAt: NOW,
      dueAt: NOW,
      reviews: 0,
    });
    expect(getUpsolveItem(added, "mockuser", CONTEST, KEY)).toEqual(parsed["mockuser:2002"]["2002:A"]);

    const removed = toggleUpsolve(added, HANDLE, CONTEST, KEY, NOW + 100);
    expect(parseUpsolveStore(removed)).toEqual({});
    expect(removed).toBe("{}");

    // Invalid inputs are no-ops that still return a sanitized store.
    expect(toggleUpsolve("", "bad handle", CONTEST, KEY, NOW)).toBe("{}");
    expect(toggleUpsolve("", HANDLE, 0, KEY, NOW)).toBe("{}");
    expect(toggleUpsolve("", HANDLE, CONTEST, "bad key!", NOW)).toBe("{}");
    expect(toggleUpsolve(added, "bad handle", CONTEST, KEY, NOW)).toBe(added);
  });

  it("schedules reviews on a 3-day then 7-day ladder, archiving on the third completion", () => {
    const first = markUpsolved("", HANDLE, CONTEST, KEY, NOW);
    expect(getUpsolveItem(first, HANDLE, CONTEST, KEY)).toEqual({
      status: "done",
      addedAt: NOW,
      dueAt: NOW + 3 * DAY_MS,
      reviews: 1,
    });

    const requeued = practiceAgain(first, HANDLE, CONTEST, KEY, NOW + DAY_MS);
    expect(getUpsolveItem(requeued, HANDLE, CONTEST, KEY)).toEqual({
      status: "queued",
      addedAt: NOW,
      dueAt: NOW + DAY_MS,
      reviews: 1,
    });

    const second = markUpsolved(requeued, HANDLE, CONTEST, KEY, NOW + 2 * DAY_MS);
    expect(getUpsolveItem(second, HANDLE, CONTEST, KEY)).toEqual({
      status: "done",
      addedAt: NOW,
      dueAt: NOW + 2 * DAY_MS + 7 * DAY_MS,
      reviews: 2,
    });

    const requeuedAgain = practiceAgain(second, HANDLE, CONTEST, KEY, NOW + 3 * DAY_MS);
    expect(getUpsolveItem(requeuedAgain, HANDLE, CONTEST, KEY)).toMatchObject({
      status: "queued",
      reviews: 2,
      dueAt: NOW + 3 * DAY_MS,
    });

    const archived = markUpsolved(requeuedAgain, HANDLE, CONTEST, KEY, NOW + 4 * DAY_MS);
    expect(parseUpsolveStore(archived)).toEqual({});
  });

  it("practiceAgain recreates missing items as queued and preserves addedAt when present", () => {
    const created = practiceAgain("", HANDLE, CONTEST, KEY, NOW);
    expect(getUpsolveItem(created, HANDLE, CONTEST, KEY)).toEqual({
      status: "queued",
      addedAt: NOW,
      dueAt: NOW,
      reviews: 0,
    });
    const added = toggleUpsolve("", HANDLE, CONTEST, KEY, NOW);
    const moved = practiceAgain(added, HANDLE, CONTEST, KEY, NOW + 5000);
    expect(getUpsolveItem(moved, HANDLE, CONTEST, KEY)).toEqual({
      status: "queued",
      addedAt: NOW,
      dueAt: NOW + 5000,
      reviews: 0,
    });
  });

  it("reports dueState for all queued and done states", () => {
    expect(dueState(null, NOW)).toBe("not-added");
    const queuedDue = { status: "queued" as const, addedAt: NOW, dueAt: NOW, reviews: 0 };
    const queuedLater = { status: "queued" as const, addedAt: NOW, dueAt: NOW + DAY_MS, reviews: 0 };
    const doneLater = { status: "done" as const, addedAt: NOW, dueAt: NOW + 3 * DAY_MS, reviews: 1 };
    const doneDue = { status: "done" as const, addedAt: NOW, dueAt: NOW, reviews: 1 };
    expect(dueState(queuedDue, NOW)).toBe("due");
    expect(dueState(queuedDue, NOW - 1)).toBe("scheduled");
    expect(dueState(queuedLater, NOW)).toBe("scheduled");
    expect(dueState(doneLater, NOW)).toBe("scheduled");
    expect(dueState(doneDue, NOW)).toBe("review-due");
  });

  it("describes due labels deterministically", () => {
    const queuedDue = { status: "queued" as const, addedAt: NOW, dueAt: NOW, reviews: 0 };
    expect(describeUpsolveDue(null, NOW)).toBe("Not in upsolve");
    expect(describeUpsolveDue(queuedDue, NOW)).toBe("Due today");
    expect(describeUpsolveDue(queuedDue, NOW + DAY_MS)).toBe("Overdue");
    expect(
      describeUpsolveDue(
        { status: "queued", addedAt: NOW, dueAt: NOW + 2 * DAY_MS, reviews: 0 },
        NOW,
      ),
    ).toBe("Due in 2 days");
    const done = { status: "done" as const, addedAt: NOW, dueAt: NOW + 3 * DAY_MS, reviews: 1 };
    expect(describeUpsolveDue(done, NOW)).toBe("Next review in 3 days");
    expect(describeUpsolveDue(done, NOW + 3 * DAY_MS)).toBe("Review due — practice again");
  });

  it("prunes stale items and enforces caps in newest-first order", () => {
    const raw = JSON.stringify({
      "alice:1": {
        "1:old": { status: "queued", addedAt: NOW - 200 * DAY_MS, dueAt: NOW - 200 * DAY_MS, reviews: 0 },
        "1:mid": { status: "queued", addedAt: NOW - 10 * DAY_MS, dueAt: NOW - 10 * DAY_MS, reviews: 0 },
      },
      "bob:2": {
        "2:fresh": { status: "queued", addedAt: NOW - 2 * DAY_MS, dueAt: NOW - 2 * DAY_MS, reviews: 0 },
        "2:older": { status: "queued", addedAt: NOW - 20 * DAY_MS, dueAt: NOW - 20 * DAY_MS, reviews: 0 },
      },
    });
    const pruned = JSON.parse(pruneStore(raw, NOW)) as Record<string, Record<string, unknown>>;
    expect(Object.keys(pruned)).toEqual(["bob:2", "alice:1"]);
    expect(Object.keys(pruned["alice:1"])).toEqual(["1:mid"]);
    expect(Object.keys(pruned["bob:2"])).toEqual(["2:fresh", "2:older"]);

    const capped = JSON.parse(
      pruneStore(raw, NOW, { maxAgeDays: 3650, maxScopes: 1, maxItemsPerScope: 1 }),
    ) as Record<string, Record<string, unknown>>;
    expect(Object.keys(capped)).toEqual(["bob:2"]);
    expect(Object.keys(capped["bob:2"])).toEqual(["2:fresh"]);

    expect(pruneStore("not json", NOW)).toBe("{}");
  });

  it("caps items added to a scope at the per-scope maximum", () => {
    let raw = "";
    for (let i = 0; i < UPSOLVE_MAX_ITEMS_PER_SCOPE + 3; i += 1) {
      raw = toggleUpsolve(raw, HANDLE, CONTEST, `2002:P${i}`, NOW + i);
    }
    const parsed = parseUpsolveStore(raw);
    expect(Object.keys(parsed["mockuser:2002"])).toHaveLength(UPSOLVE_MAX_ITEMS_PER_SCOPE);
    expect(parsed["mockuser:2002"]["2002:P52"]).toBeDefined();
    expect(parsed["mockuser:2002"]["2002:P0"]).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */

describe("Codeforces fetch helpers, TTL cache, and loadPostmortem", () => {
  const ratingEntries = [
    {
      contestId: 2002,
      contestName: "Round 2002",
      rank: 1200,
      ratingUpdateTimeSeconds: START + 7200,
      oldRating: 1400,
      newRating: 1440,
    },
    {
      contestId: 2001,
      contestName: "Round 2001",
      rank: 900,
      ratingUpdateTimeSeconds: START - 100_000,
      oldRating: 1390,
      newRating: 1400,
    },
  ];

  function rawStatusResult() {
    return [
      {
        id: 1,
        contestId: 2002,
        creationTimeSeconds: START + 300,
        verdict: "WRONG_ANSWER",
        problem: { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
      },
      {
        id: 2,
        contestId: 2002,
        creationTimeSeconds: START + 900,
        verdict: "OK",
        problem: { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
      },
      {
        id: 3,
        contestId: 2002,
        creationTimeSeconds: START + 1200,
        verdict: "WRONG_ANSWER",
        problem: { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
      },
      {
        id: 4,
        contestId: 2001,
        creationTimeSeconds: START - 100_000 + 600,
        verdict: "OK",
        problem: { index: "A", name: "Old A", rating: 900, tags: ["implementation"] },
      },
    ];
  }

  function standingsFor(contestId: number) {
    return {
      status: "OK",
      result: {
        contest: {
          contestId,
          name: `Round ${contestId}`,
          startTimeSeconds: contestId === 2002 ? START : START - 100_000,
          durationSeconds: 7200,
        },
        problems:
          contestId === 2002
            ? [
                { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
                { index: "B", name: "Hard DP", rating: 1800, tags: ["dp"] },
                { index: "C", name: "Hard Graph", rating: 2200, tags: ["graphs"] },
              ]
            : [{ index: "A", name: "Old A", rating: 900, tags: ["implementation"] }],
        rows: [],
      },
    };
  }

  function createMockFetch(overrides?: {
    calls?: string[];
    rating?: () => Response | Promise<Response>;
    status?: () => Response | Promise<Response>;
    standings?: (contestId: number, url: string) => Response | Promise<Response>;
  }): PostmortemFetch {
    return async (url, init) => {
      overrides?.calls?.push(url);
      expect(init?.method ?? "GET").toBeTruthy();
      if (url.startsWith("https://codeforces.com/api/user.rating?")) {
        return overrides?.rating
          ? overrides.rating()
          : jsonResponse({ status: "OK", result: ratingEntries });
      }
      if (url.startsWith("https://codeforces.com/api/user.status?")) {
        return overrides?.status
          ? overrides.status()
          : jsonResponse({ status: "OK", result: rawStatusResult() });
      }
      if (url.startsWith("https://codeforces.com/api/contest.standings?")) {
        const parsed = new URL(url);
        const contestId = Number(parsed.searchParams.get("contestId"));
        return overrides?.standings
          ? overrides.standings(contestId, url)
          : jsonResponse(standingsFor(contestId));
      }
      throw new Error(`Unexpected URL: ${url}`);
    };
  }

  it("builds fixed hardcoded Codeforces API URLs and page URLs", () => {
    expect(codeforcesRatingApiUrl("Mock User")).toBe(
      "https://codeforces.com/api/user.rating?handle=Mock%20User",
    );
    expect(codeforcesRatingApiUrl("tourist")).toBe(
      "https://codeforces.com/api/user.rating?handle=tourist",
    );
    expect(codeforcesStatusApiUrl("tourist")).toBe(
      "https://codeforces.com/api/user.status?handle=tourist&from=1&count=10000",
    );
    expect(codeforcesStandingsApiUrl(2002)).toBe(
      "https://codeforces.com/api/contest.standings?contestId=2002&from=1&count=1",
    );
    expect(codeforcesContestUrl(2002)).toBe("https://codeforces.com/contest/2002");
    expect(codeforcesProblemUrl(2002, "B1")).toBe(
      "https://codeforces.com/contest/2002/problem/B1",
    );
  });

  it("creates TTL caches that expire entries and evict the oldest key at capacity", () => {
    const cache = createTtlCache<number>(1_000, 2);
    cache.set("a", 1, 0);
    expect(cache.get("a", 999)).toBe(1);
    expect(cache.get("a", 1_000)).toBeUndefined();
    expect(cache.size()).toBe(0);

    cache.set("a", 1, 0);
    cache.set("b", 2, 0);
    expect(cache.get("a", 500)).toBe(1);
    cache.set("c", 3, 10);
    expect(cache.get("a", 10)).toBeUndefined();
    expect(cache.get("b", 10)).toBe(2);
    expect(cache.get("c", 10)).toBe(3);
    expect(cache.size()).toBe(2);

    cache.delete("b");
    expect(cache.get("b", 10)).toBeUndefined();
    cache.clear();
    expect(cache.size()).toBe(0);
  });

  it("fetches user.rating with safe request options and validates handles/payloads", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl: PostmortemFetch = async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ status: "OK", result: ratingEntries });
    };
    const result = await fetchCodeforcesRatingResult("MockUser", { fetchImpl });
    expect(result).toEqual(ratingEntries);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://codeforces.com/api/user.rating?handle=MockUser");
    expect(calls[0].init?.method).toBe("GET");
    expect(calls[0].init?.redirect).toBe("error");
    expect(calls[0].init?.signal).toBeDefined();
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe("ContestRadar/1.0");
    expect(headers.Accept).toBe("application/json");

    let badCalls = 0;
    await expect(
      fetchCodeforcesRatingResult("bad handle", {
        fetchImpl: async () => {
          badCalls += 1;
          return jsonResponse({ status: "OK", result: [] });
        },
      }),
    ).rejects.toMatchObject({ code: "invalid_handle" });
    expect(badCalls).toBe(0);

    await expect(
      fetchCodeforcesRatingResult("tourist", {
        fetchImpl: async () => jsonResponse({ status: "OK", result: { not: "array" } }),
      }),
    ).rejects.toMatchObject({ code: "upstream_unavailable" });
  });

  it("fetches user.status with fixed params and slices at 10000 entries", async () => {
    const urls: string[] = [];
    const many = Array.from({ length: 10005 }, (_, i) => ({ id: i + 1 }));
    const result = await fetchCodeforcesStatusResult("tourist", {
      fetchImpl: async (url) => {
        urls.push(url);
        return jsonResponse({ status: "OK", result: many });
      },
    });
    expect(urls).toEqual([
      "https://codeforces.com/api/user.status?handle=tourist&from=1&count=10000",
    ]);
    expect(result).toHaveLength(10000);
  });

  it("fetches and normalizes contest.standings, rejecting invalid contest ids", async () => {
    const urls: string[] = [];
    const standings = await fetchCodeforcesStandings(2002, {
      fetchImpl: async (url) => {
        urls.push(url);
        return jsonResponse(standingsFor(2002));
      },
    });
    expect(urls).toEqual([
      "https://codeforces.com/api/contest.standings?contestId=2002&from=1&count=1",
    ]);
    expect(standings?.contest.contestId).toBe(2002);
    expect(standings?.problems).toHaveLength(3);
    await expect(
      fetchCodeforcesStandings(0, {
        fetchImpl: async () => jsonResponse({ status: "OK", result: {} }),
      }),
    ).rejects.toMatchObject({ code: "invalid_contest" });
  });

  it("maps Codeforces envelope failures, HTTP statuses, network errors, and bad JSON to friendly errors", async () => {
    const cases: Array<{
      fetchImpl: PostmortemFetch;
      code: string;
    }> = [
      {
        fetchImpl: async () => jsonResponse({ status: "FAILED", comment: "handle: nope not found" }),
        code: "handle_not_found",
      },
      {
        fetchImpl: async () =>
          jsonResponse({ status: "FAILED", comment: "Call limit exceeded" }),
        code: "rate_limited",
      },
      {
        fetchImpl: async () => jsonResponse({ status: "FAILED", comment: "internal oops" }),
        code: "upstream_unavailable",
      },
      {
        fetchImpl: async () => jsonResponse({}, 429),
        code: "rate_limited",
      },
      {
        fetchImpl: async () => jsonResponse({}, 400),
        code: "handle_not_found",
      },
      {
        fetchImpl: async () => jsonResponse({}, 503),
        code: "upstream_unavailable",
      },
      {
        fetchImpl: async () => {
          throw new TypeError("socket failed");
        },
        code: "upstream_unavailable",
      },
      {
        fetchImpl: async () => new Response("not json", { status: 200 }),
        code: "upstream_unavailable",
      },
      {
        fetchImpl: async () => jsonResponse({ status: "WEIRD", result: [] }),
        code: "upstream_unavailable",
      },
    ];
    for (const testCase of cases) {
      await expect(
        fetchCodeforcesRatingResult("tourist", { fetchImpl: testCase.fetchImpl }),
      ).rejects.toMatchObject({ code: testCase.code });
    }
  });

  it("never leaks raw upstream response bodies in error messages", async () => {
    const secret = "SECRET_UPSTREAM_BODY_12345";
    let caught: unknown;
    try {
      await fetchCodeforcesRatingResult("tourist", {
        fetchImpl: async () =>
          new Response(secret, { status: 500, headers: { "Content-Type": "text/plain" } }),
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(PostmortemFetchError);
    expect((caught as Error).message).not.toContain(secret);
    expect((caught as PostmortemFetchError).message).toBe(
      "Could not reach Codeforces right now. Try again shortly.",
    );
  });

  it("aborts upstream requests after the configured timeout", async () => {
    const pendingFetch: PostmortemFetch = () => new Promise<Response>(() => {});
    await expect(
      fetchCodeforcesRatingResult("tourist", { fetchImpl: pendingFetch, timeoutMs: 10 }),
    ).rejects.toMatchObject({ code: "upstream_unavailable" });
  });

  it("maps postmortem error codes to HTTP statuses", () => {
    expect(postmortemErrorStatus("invalid_handle")).toBe(400);
    expect(postmortemErrorStatus("invalid_contest")).toBe(400);
    expect(postmortemErrorStatus("handle_not_found")).toBe(404);
    expect(postmortemErrorStatus("contest_not_found")).toBe(404);
    expect(postmortemErrorStatus("rate_limited")).toBe(429);
    expect(postmortemErrorStatus("upstream_unavailable")).toBe(502);
  });

  it("loads a full post-mortem response from mocked Codeforces payloads", async () => {
    const calls: string[] = [];
    const response = await loadPostmortem(
      { handle: "MockUser" },
      {
        fetchImpl: createMockFetch({ calls }),
        caches: createPostmortemCaches(),
        now: () => NOW,
      },
    );
    expect(calls).toEqual([
      "https://codeforces.com/api/user.rating?handle=MockUser",
      "https://codeforces.com/api/user.status?handle=MockUser&from=1&count=10000",
      "https://codeforces.com/api/contest.standings?contestId=2002&from=1&count=1",
    ]);
    expect(response.ok).toBe(true);
    expect(response.profile).toEqual({ handle: "MockUser" });
    expect(response.fetchedAt).toBe(new Date(NOW).toISOString());
    expect(response.contests.map((item) => item.contestId)).toEqual([2002, 2001]);
    expect(response.selected?.contest).toEqual(baseContest());
    expect(response.selected?.analytics.stats).toMatchObject({
      solvedCount: 1,
      attemptedCount: 2,
      unsolvedAttemptedCount: 1,
      unattemptedCount: 1,
      totalProblems: 3,
      wrongSubmissions: 2,
      averageSolvedRating: 800,
      ratingGap: -600,
      fastestSolve: 900,
      medianSolveTime: 900,
    });
    expect(response.selected?.analytics.contest.hasStandings).toBe(true);
    expect(response.selected?.upsolveQueue.map((item) => item.index)).toEqual(["B", "C"]);
    expect(response.selected?.narrative.nextSteps.length).toBeGreaterThan(0);
  });

  it("selects an older rated contest when contestId is supplied and returns contests as the recent five", async () => {
    const history = Array.from({ length: 6 }, (_, i) => ({
      contestId: 3000 + i,
      contestName: `Round ${3000 + i}`,
      rank: 100 + i,
      ratingUpdateTimeSeconds: START - (5 - i) * 10_000,
      oldRating: 1300 + i * 10,
      newRating: 1310 + i * 10,
    }));
    const status = {
      status: "OK",
      result: [
        {
          id: 1,
          contestId: 3000,
          creationTimeSeconds: START - 50_000 + 300,
          verdict: "OK",
          problem: { index: "A", name: "Oldest A", rating: 1100, tags: ["implementation"] },
        },
      ],
    };
    const fetchImpl: PostmortemFetch = async (url) => {
      if (url.includes("user.rating")) return jsonResponse({ status: "OK", result: history });
      if (url.includes("user.status")) return jsonResponse(status);
      return jsonResponse({
        status: "OK",
        result: {
          contest: {
            contestId: 3000,
            name: "Round 3000",
            startTimeSeconds: START - 50_000,
            durationSeconds: 7200,
          },
          problems: [{ index: "A", name: "Oldest A", rating: 1100, tags: ["implementation"] }],
          rows: [],
        },
      });
    };
    const response = await loadPostmortem(
      { handle: "oldfrog", contestId: 3000 },
      { fetchImpl, caches: createPostmortemCaches(), now: () => NOW },
    );
    expect(response.contests).toHaveLength(5);
    expect(response.contests.map((item) => item.contestId)).toEqual([
      3005, 3004, 3003, 3002, 3001,
    ]);
    expect(response.selected?.contest.contestId).toBe(3000);
    expect(response.selected?.analytics.stats.solvedCount).toBe(1);
    expect(response.selected?.analytics.contest.oldRating).toBe(1300);
  });

  it("rejects unknown contests, invalid inputs, and handles with no rated contests", async () => {
    const calls: string[] = [];
    const fetchImpl = createMockFetch({ calls });

    await expect(
      loadPostmortem({ handle: "bad handle" }, { fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_handle" });
    await expect(
      loadPostmortem({ handle: "tourist", contestId: 0 }, { fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_contest" });
    await expect(
      loadPostmortem({ handle: "tourist", contestId: 9999 }, { fetchImpl }),
    ).rejects.toMatchObject({ code: "contest_not_found" });
    expect(calls).toHaveLength(1);
  });

  it("returns contests: [] and selected: null when a handle has no rated contests", async () => {
    const calls: string[] = [];
    const response = await loadPostmortem(
      { handle: "unrated" },
      {
        fetchImpl: createMockFetch({
          calls,
          rating: () => jsonResponse({ status: "OK", result: [] }),
        }),
        caches: createPostmortemCaches(),
        now: () => NOW,
      },
    );
    expect(response).toEqual({
      ok: true,
      profile: { handle: "unrated" },
      contests: [],
      selected: null,
      fetchedAt: new Date(NOW).toISOString(),
    });
    expect(calls).toHaveLength(1);
  });

  it("degrades gracefully when contest standings are unavailable", async () => {
    const calls: string[] = [];
    const response = await loadPostmortem(
      { handle: "MockUser" },
      {
        fetchImpl: createMockFetch({
          calls,
          standings: () => jsonResponse({ status: "FAILED", comment: "contest unavailable" }),
        }),
        caches: createPostmortemCaches(),
        now: () => NOW,
      },
    );
    expect(response.ok).toBe(true);
    expect(response.selected?.analytics.contest.hasStandings).toBe(false);
    expect(response.selected?.analytics.problems.map((problem) => problem.index)).toEqual(["A", "B"]);
    expect(response.selected?.analytics.stats.solvedCount).toBe(1);
    expect(response.selected?.analytics.stats.fastestSolve).toBeNull();
    expect(response.selected?.upsolveQueue.map((item) => item.index)).toEqual(["B"]);
    expect(calls).toHaveLength(3);
  });

  it("caches rating/status for 60s and standings for 5min across repeated requests", async () => {
    let clock = NOW;
    const calls: string[] = [];
    const caches = createPostmortemCaches();
    const fetchImpl = createMockFetch({ calls });
    const deps = { fetchImpl, caches, now: () => clock };

    await loadPostmortem({ handle: "MockUser" }, deps);
    expect(calls).toHaveLength(3);
    await loadPostmortem({ handle: "mockuser" }, deps);
    expect(calls).toHaveLength(3);

    clock = NOW + 60_001;
    await loadPostmortem({ handle: "MockUser" }, deps);
    expect(calls).toHaveLength(5);
    expect(calls.filter((url) => url.includes("user.rating"))).toHaveLength(2);
    expect(calls.filter((url) => url.includes("user.status"))).toHaveLength(2);
    expect(calls.filter((url) => url.includes("contest.standings"))).toHaveLength(1);

    clock = NOW + 300_001;
    await loadPostmortem({ handle: "MockUser" }, deps);
    expect(calls.filter((url) => url.includes("user.rating"))).toHaveLength(3);
    expect(calls.filter((url) => url.includes("user.status"))).toHaveLength(3);
    expect(calls.filter((url) => url.includes("contest.standings"))).toHaveLength(2);
  });

  it("propagates rating and status upstream failures from loadPostmortem", async () => {
    await expect(
      loadPostmortem(
        { handle: "nope" },
        {
          fetchImpl: createMockFetch({
            rating: () => jsonResponse({ status: "FAILED", comment: "handle: nope not found" }),
          }),
        },
      ),
    ).rejects.toBeInstanceOf(PostmortemFetchError);

    await expect(
      loadPostmortem(
        { handle: "nope" },
        {
          fetchImpl: createMockFetch({
            rating: () => jsonResponse({ status: "FAILED", comment: "handle: nope not found" }),
          }),
        },
      ),
    ).rejects.toMatchObject({ code: "handle_not_found" });

    await expect(
      loadPostmortem(
        { handle: "tourist" },
        {
          fetchImpl: createMockFetch({ rating: () => jsonResponse({}, 502) }),
        },
      ),
    ).rejects.toMatchObject({ code: "upstream_unavailable" });

    await expect(
      loadPostmortem(
        { handle: "tourist" },
        {
          fetchImpl: createMockFetch({
            status: () => jsonResponse({ status: "FAILED", comment: "Call limit exceeded" }),
          }),
        },
      ),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });
});
