import { describe, expect, it } from "vitest";
import {
  CSCOSMOS_PRACTICE_FALLBACK_URL,
  LEETCODE_GRAPHQL_QUERY,
  MAX_PERFORMANCE_HANDLES,
  PERFORMANCE_ADAPTER_TIMEOUT_MS,
  PERFORMANCE_CACHE_TTL_MS,
  PERFORMANCE_PLATFORMS,
  PERFORMANCE_PLATFORM_META,
  aggregateCodeforcesSubmissions,
  atcoderRankTitle,
  buildPerformanceInsights,
  codechefStarsFromRating,
  coercePerformanceProfile,
  fetchAtCoderProfile,
  fetchCodeChefProfile,
  fetchCodeforcesProfile,
  fetchHackerRankProfile,
  fetchLeetCodeProfile,
  formatRatingDelta,
  isCacheFresh,
  isCodeChefChallengeHtml,
  lookupPracticeTopic,
  mergeRecentPerformanceSelection,
  parseCodeChefProfileHtml,
  parsePerformanceQuery,
  parseRecentPerformanceSelections,
  performanceSharePath,
  practiceLinkForTag,
  serializePerformanceQuery,
  titleCaseWords,
  validatePerformanceHandle,
  type FetchLike,
  type PerformancePlatform,
  type PerformanceProfile,
  type RatingPoint,
} from "./performance";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html" },
  });
}

type FetchCall = { url: string; init?: RequestInit };

function createFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): { fetchImpl: FetchLike; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fetchImpl, calls };
}

function hangingFetch(fetchImplCalls?: FetchCall[]): FetchLike {
  return (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      fetchImplCalls?.push({ url: String(_input), init });
      const signal = init?.signal;
      if (!signal) return;
      if (signal.aborted) {
        reject(new Error("aborted"));
        return;
      }
      signal.addEventListener("abort", () => reject(new Error("aborted")), {
        once: true,
      });
    });
}

function headersRecord(init?: RequestInit): Record<string, string> {
  const headers = init?.headers;
  if (!headers || headers instanceof Headers) return {};
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return headers as Record<string, string>;
}

/* -------------------------------------------------------------------------- */
/* Metadata, validation, helpers                                              */
/* -------------------------------------------------------------------------- */

describe("platform metadata and handle validation", () => {
  it("lists five platforms with honest capability flags", () => {
    expect([...PERFORMANCE_PLATFORMS]).toEqual([
      "codeforces",
      "atcoder",
      "leetcode",
      "codechef",
      "hackerrank",
    ]);
    expect(PERFORMANCE_PLATFORM_META.codeforces.capabilities).toEqual({
      ratingHistory: true,
      tags: true,
    });
    expect(PERFORMANCE_PLATFORM_META.atcoder.capabilities).toEqual({
      ratingHistory: true,
      tags: false,
    });
    expect(PERFORMANCE_PLATFORM_META.leetcode.capabilities).toEqual({
      ratingHistory: true,
      tags: true,
    });
    expect(PERFORMANCE_PLATFORM_META.codechef.capabilities).toEqual({
      ratingHistory: false,
      tags: false,
    });
    expect(PERFORMANCE_PLATFORM_META.hackerrank.capabilities).toEqual({
      ratingHistory: false,
      tags: false,
    });
    expect(PERFORMANCE_ADAPTER_TIMEOUT_MS).toBeGreaterThanOrEqual(8000);
    expect(PERFORMANCE_ADAPTER_TIMEOUT_MS).toBeLessThanOrEqual(10000);
  });

  it("validates handles, preserves display case, and lowercases normalized values", () => {
    const cf = validatePerformanceHandle("codeforces", "  Tourist ");
    expect(cf).toEqual({
      ok: true,
      platform: "codeforces",
      handle: "Tourist",
      normalizedHandle: "tourist",
      profileUrl: "https://codeforces.com/profile/Tourist",
    });

    const atcoder = validatePerformanceHandle("atcoder", "Choku_Dai");
    expect(atcoder.ok && atcoder.profileUrl).toBe(
      "https://atcoder.jp/users/Choku_Dai",
    );
    const leetcode = validatePerformanceHandle("leetcode", "Neal-Wu");
    expect(leetcode.ok && leetcode.profileUrl).toBe(
      "https://leetcode.com/u/Neal-Wu/",
    );
    const codechef = validatePerformanceHandle("codechef", "coder_1");
    expect(codechef.ok && codechef.profileUrl).toBe(
      "https://www.codechef.com/users/coder_1",
    );
    const hackerrank = validatePerformanceHandle("hackerrank", "ab");
    expect(hackerrank.ok && hackerrank.profileUrl).toBe(
      "https://www.hackerrank.com/profile/ab",
    );
  });

  it("enforces each platform's handle regex and length limits", () => {
    expect(validatePerformanceHandle("codeforces", "a".repeat(64)).ok).toBe(true);
    expect(validatePerformanceHandle("codeforces", "a".repeat(65)).ok).toBe(false);
    expect(validatePerformanceHandle("codeforces", "bad handle").ok).toBe(false);
    expect(validatePerformanceHandle("codeforces", "a.b-c_1").ok).toBe(true);

    expect(validatePerformanceHandle("atcoder", "ab").ok).toBe(false);
    expect(validatePerformanceHandle("atcoder", "abc").ok).toBe(true);
    expect(validatePerformanceHandle("atcoder", "a".repeat(20)).ok).toBe(true);
    expect(validatePerformanceHandle("atcoder", "a".repeat(21)).ok).toBe(false);
    expect(validatePerformanceHandle("atcoder", "bad-handle").ok).toBe(false);

    expect(validatePerformanceHandle("leetcode", "a".repeat(40)).ok).toBe(true);
    expect(validatePerformanceHandle("leetcode", "a".repeat(41)).ok).toBe(false);
    expect(validatePerformanceHandle("leetcode", "neal-wu_1").ok).toBe(true);
    expect(validatePerformanceHandle("leetcode", "bad handle").ok).toBe(false);

    expect(validatePerformanceHandle("codechef", "ab").ok).toBe(false);
    expect(validatePerformanceHandle("codechef", "abc").ok).toBe(true);
    expect(validatePerformanceHandle("codechef", "a".repeat(21)).ok).toBe(false);
    expect(validatePerformanceHandle("codechef", "bad-name").ok).toBe(false);

    expect(validatePerformanceHandle("hackerrank", "a").ok).toBe(false);
    expect(validatePerformanceHandle("hackerrank", "ab").ok).toBe(true);
    expect(validatePerformanceHandle("hackerrank", "a".repeat(41)).ok).toBe(false);
    expect(validatePerformanceHandle("hackerrank", "bad-name").ok).toBe(false);
  });

  it("rejects unknown platforms and empty or non-string handles", () => {
    expect(validatePerformanceHandle("codeforces", "")).toMatchObject({ ok: false });
    expect(validatePerformanceHandle("codeforces", "   ")).toMatchObject({ ok: false });
    expect(validatePerformanceHandle("codeforces", null)).toMatchObject({ ok: false });
    expect(validatePerformanceHandle("codeforces", 123)).toMatchObject({ ok: false });
    expect(validatePerformanceHandle("unknown", "tourist")).toEqual({
      ok: false,
      error: "Choose a supported platform.",
    });
    expect(validatePerformanceHandle("constructor", "tourist")).toEqual({
      ok: false,
      error: "Choose a supported platform.",
    });
  });

  it("maps AtCoder rating bands and CodeChef stars", () => {
    expect(atcoderRankTitle(null)).toBe("Unrated");
    expect(atcoderRankTitle(-1)).toBe("Unrated");
    expect(atcoderRankTitle(399)).toBe("Gray");
    expect(atcoderRankTitle(400)).toBe("Brown");
    expect(atcoderRankTitle(800)).toBe("Green");
    expect(atcoderRankTitle(1200)).toBe("Cyan");
    expect(atcoderRankTitle(1600)).toBe("Blue");
    expect(atcoderRankTitle(2000)).toBe("Yellow");
    expect(atcoderRankTitle(2400)).toBe("Orange");
    expect(atcoderRankTitle(2800)).toBe("Red");

    expect(codechefStarsFromRating(null)).toBe("Unrated");
    expect(codechefStarsFromRating(0)).toBe("Unrated");
    expect(codechefStarsFromRating(900)).toBe("1★");
    expect(codechefStarsFromRating(1400)).toBe("2★");
    expect(codechefStarsFromRating(1750)).toBe("3★");
    expect(codechefStarsFromRating(2000)).toBe("5★");
    expect(codechefStarsFromRating(2600)).toBe("7★");
  });

  it("formats rank titles and rating deltas", () => {
    expect(titleCaseWords("legendary grandmaster")).toBe("Legendary Grandmaster");
    expect(titleCaseWords("  candidate   master ")).toBe("Candidate Master");
    expect(formatRatingDelta(25)).toBe("+25");
    expect(formatRatingDelta(-13)).toBe("-13");
    expect(formatRatingDelta(0)).toBe("0");
    expect(formatRatingDelta(-0.2)).toBe("0");
    expect(formatRatingDelta(Number.NaN)).toBe("0");
    expect(formatRatingDelta(12.6)).toBe("+13");
  });
});

/* -------------------------------------------------------------------------- */
/* Query + cache + coercion helpers                                           */
/* -------------------------------------------------------------------------- */

describe("shareable query and recent storage helpers", () => {
  it("parses query strings, URLSearchParams, and records in canonical order", () => {
    const fromString = parsePerformanceQuery(
      "?leetcode=neal&codeforces=tourist&unknown=value&atcoder=bad-handle",
    );
    expect(fromString).toEqual([
      {
        platform: "codeforces",
        handle: "tourist",
        normalizedHandle: "tourist",
      },
      { platform: "leetcode", handle: "neal", normalizedHandle: "neal" },
    ]);

    const fromParams = parsePerformanceQuery(
      new URLSearchParams("codechef=coder_1&codeforces=Tourist"),
    );
    expect(fromParams.map((item) => [item.platform, item.handle])).toEqual([
      ["codeforces", "Tourist"],
      ["codechef", "coder_1"],
    ]);

    const fromRecord = parsePerformanceQuery({
      hackerrank: "coder",
      atcoder: ["bad handle", "valid_1"],
      leetcode: "neal",
    });
    expect(fromRecord.map((item) => item.platform)).toEqual([
      "atcoder",
      "leetcode",
      "hackerrank",
    ]);
    expect(fromRecord[0].handle).toBe("valid_1");
  });

  it("deduplicates repeated query keys, skips invalid first values, and caps at five", () => {
    expect(parsePerformanceQuery(null)).toEqual([]);
    expect(parsePerformanceQuery("")).toEqual([]);
    expect(parsePerformanceQuery({})).toEqual([]);
    expect(parsePerformanceQuery("codeforces=bad+handle&codeforces=tourist")).toEqual([
      {
        platform: "codeforces",
        handle: "tourist",
        normalizedHandle: "tourist",
      },
    ]);
    const all = parsePerformanceQuery({
      codeforces: "a",
      atcoder: "abc",
      leetcode: "lc",
      codechef: "cc_1",
      hackerrank: "hr",
      extra: "ignored",
    });
    expect(all).toHaveLength(MAX_PERFORMANCE_HANDLES);
    expect(all).toHaveLength(5);
  });

  it("serializes selected handles deterministically and round-trips", () => {
    const query = serializePerformanceQuery([
      { platform: "leetcode", handle: "neal" },
      { platform: "codeforces", handle: "tourist" },
      { platform: "codeforces", handle: "ignored-duplicate" },
      { platform: "nope", handle: "x" },
      { platform: "atcoder", handle: "bad handle" },
    ]);
    expect(query).toBe("codeforces=tourist&leetcode=neal");
    expect(performanceSharePath([{ platform: "leetcode", handle: "neal" }])).toBe(
      "/performance?leetcode=neal",
    );
    expect(performanceSharePath([])).toBe("/performance");
    expect(parsePerformanceQuery(`?${query}`)).toEqual([
      { platform: "codeforces", handle: "tourist", normalizedHandle: "tourist" },
      { platform: "leetcode", handle: "neal", normalizedHandle: "neal" },
    ]);
  });

  it("parses and merges recent handle lists defensively", () => {
    expect(parseRecentPerformanceSelections("not json")).toEqual([]);
    expect(parseRecentPerformanceSelections(null)).toEqual([]);
    expect(parseRecentPerformanceSelections({ platform: "codeforces" })).toEqual([]);
    const parsed = parseRecentPerformanceSelections(
      JSON.stringify([
        { platform: "codeforces", handle: "Tourist" },
        { platform: "codeforces", handle: "tourist" },
        { platform: "nope", handle: "x" },
        { platform: "leetcode", handle: "neal" },
      ]),
    );
    expect(parsed).toEqual([
      { platform: "codeforces", handle: "Tourist", normalizedHandle: "tourist" },
      { platform: "leetcode", handle: "neal", normalizedHandle: "neal" },
    ]);
    expect(parseRecentPerformanceSelections(parsed, 1)).toHaveLength(1);

    const merged = mergeRecentPerformanceSelection(parsed, {
      platform: "codeforces",
      handle: "new_handle",
      normalizedHandle: "new_handle",
    });
    expect(merged.map((item) => `${item.platform}:${item.handle}`)).toEqual([
      "codeforces:new_handle",
      "codeforces:Tourist",
      "leetcode:neal",
    ]);
    const capped = mergeRecentPerformanceSelection(parsed, parsed[0], 1);
    expect(capped).toHaveLength(1);
  });

  it("checks cache freshness within the one hour TTL and rejects clock outliers", () => {
    const now = Date.parse("2026-12-17T12:00:00.000Z");
    expect(PERFORMANCE_CACHE_TTL_MS).toBe(60 * 60 * 1000);
    expect(isCacheFresh(new Date(now - 59 * 60 * 1000), now)).toBe(true);
    expect(isCacheFresh(new Date(now - 60 * 60 * 1000), now)).toBe(false);
    expect(isCacheFresh(new Date(now - 61 * 60 * 1000), now)).toBe(false);
    expect(isCacheFresh(new Date(now + 30 * 1000), now)).toBe(true);
    expect(isCacheFresh(new Date(now + 2 * 60 * 1000), now)).toBe(false);
    expect(isCacheFresh(now - 1000, now)).toBe(true);
    expect(isCacheFresh("2026-12-17T11:30:00.000Z", now)).toBe(true);
    expect(isCacheFresh("not-a-date", now)).toBe(false);
    expect(isCacheFresh(null, now)).toBe(false);
    expect(isCacheFresh(undefined, now)).toBe(false);
  });

  it("coerces cached profiles safely and rebuilds URLs/capabilities from metadata", () => {
    const coerced = coercePerformanceProfile(
      {
        platform: "codeforces",
        handle: "  Tourist ",
        profileUrl: "https://evil.example/phish",
        rating: 1800,
        maxRating: 1900,
        rankTitle: "Expert",
        contestsCount: 3.9,
        history: [
          {
            contestName: "Round 1",
            date: "2026-12-01T00:00:00.000Z",
            rating: 1500,
            delta: 10,
            rank: 5,
          },
          { rating: "bad" },
        ],
        tagStats: { dp: 4, bad: -1, junk: "x" },
        difficulties: { Easy: 2, Hard: -3 },
        topPercentage: 3.2,
        globalRanking: 44,
        capabilities: { ratingHistory: false, tags: false },
      },
      "codeforces",
      "tourist",
    );
    expect(coerced).not.toBeNull();
    expect(coerced?.handle).toBe("Tourist");
    expect(coerced?.profileUrl).toBe("https://codeforces.com/profile/Tourist");
    expect(coerced?.rating).toBe(1800);
    expect(coerced?.contestsCount).toBe(3);
    expect(coerced?.history).toHaveLength(1);
    expect(coerced?.history[0]).toMatchObject({
      contestName: "Round 1",
      rating: 1500,
      delta: 10,
      rank: 5,
    });
    expect(coerced?.tagStats).toEqual({ dp: 4 });
    expect(coerced?.difficulties).toEqual({ Easy: 2 });
    expect(coerced?.topPercentage).toBe(3.2);
    expect(coerced?.globalRanking).toBe(44);
    expect(coerced?.capabilities).toEqual({ ratingHistory: true, tags: true });

    expect(coercePerformanceProfile(null)).toBeNull();
    expect(coercePerformanceProfile({ platform: "nope", handle: "x" })).toBeNull();
    expect(coercePerformanceProfile({ platform: "codeforces", handle: "bad handle" })).toBeNull();
    expect(coercePerformanceProfile({ platform: "codeforces", handle: "tourist" }, "atcoder")).toBeNull();
    expect(
      coercePerformanceProfile(
        { platform: "codeforces", handle: "tourist" },
        "codeforces",
        "someone_else",
      ),
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Codeforces adapter                                                         */
/* -------------------------------------------------------------------------- */

const CF_INFO = {
  status: "OK",
  result: [
    {
      handle: "Tourist",
      rating: 3200,
      maxRating: 3500,
      rank: "legendary grandmaster",
      maxRank: "legendary grandmaster",
    },
  ],
};

const CF_RATING = {
  status: "OK",
  result: [
    {
      contestId: 1,
      contestName: "Round 1",
      rank: 100,
      ratingUpdateTimeSeconds: 1700000000,
      oldRating: 1500,
      newRating: 1560,
    },
    {
      contestId: 2,
      contestName: "Round 2",
      rank: 50,
      ratingUpdateTimeSeconds: 1701000000,
      oldRating: 1560,
      newRating: 1540,
    },
  ],
};

const CF_STATUS = {
  status: "OK",
  result: [
    {
      verdict: "OK",
      problem: { contestId: 1, index: "A", name: "A", tags: ["dp", "graphs"], rating: 1200 },
    },
    {
      verdict: "OK",
      problem: { contestId: 1, index: "A", name: "A", tags: ["dp"], rating: 1200 },
    },
    {
      verdict: "WRONG_ANSWER",
      problem: { contestId: 1, index: "B", name: "B", tags: ["dp"], rating: 2000 },
    },
    {
      verdict: "OK",
      problem: { contestId: 2, index: "C", name: "C", tags: ["graphs", "greedy"], rating: 2500 },
    },
    {
      verdict: "OK",
      problem: { contestId: 3, index: "D", name: "D", tags: ["math"] },
    },
  ],
};

function cfFetch(options: {
  info?: unknown;
  rating?: unknown;
  status?: () => Response;
  infoStatus?: number;
  ratingStatus?: number;
} = {}) {
  return createFetch((url) => {
    if (url.includes("/user.info")) {
      return jsonResponse(options.info ?? CF_INFO, options.infoStatus ?? 200);
    }
    if (url.includes("/user.rating")) {
      return jsonResponse(options.rating ?? CF_RATING, options.ratingStatus ?? 200);
    }
    if (options.status) return options.status();
    return jsonResponse(CF_STATUS);
  });
}

describe("Codeforces adapter", () => {
  it("parses profile, rating history, deltas, and calls fixed origins with safe fetch options", async () => {
    const { fetchImpl, calls } = cfFetch();
    const result = await fetchCodeforcesProfile("tourist", { fetchImpl });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.platform).toBe("codeforces");
    expect(result.profile.handle).toBe("Tourist");
    expect(result.profile.profileUrl).toBe("https://codeforces.com/profile/tourist");
    expect(result.profile.rating).toBe(3200);
    expect(result.profile.maxRating).toBe(3500);
    expect(result.profile.rankTitle).toBe("Legendary Grandmaster");
    expect(result.profile.contestsCount).toBe(2);
    expect(result.profile.history).toEqual([
      {
        contestName: "Round 1",
        date: "2023-11-14T22:13:20.000Z",
        rank: 100,
        rating: 1560,
        delta: 60,
      },
      {
        contestName: "Round 2",
        date: "2023-11-26T12:00:00.000Z",
        rank: 50,
        rating: 1540,
        delta: -20,
      },
    ]);
    expect(result.profile.capabilities).toEqual({ ratingHistory: true, tags: true });

    expect(calls.map((call) => call.url)).toEqual([
      "https://codeforces.com/api/user.info?handles=tourist",
      "https://codeforces.com/api/user.rating?handle=tourist",
      "https://codeforces.com/api/user.status?handle=tourist&from=1&count=300",
    ]);
    for (const call of calls) {
      expect(call.init?.redirect).toBe("error");
      expect(call.init?.signal).toBeInstanceOf(AbortSignal);
      expect(headersRecord(call.init)["User-Agent"]).toBe("ContestRadar/1.0");
      expect(headersRecord(call.init).Accept).toBe("application/json");
    }
  });

  it("returns full validated legacy history for unified Codeforces linking", async () => {
    const { fetchImpl } = cfFetch();
    const result = await fetchCodeforcesProfile("tourist", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.legacyCodeforcesHistory).toEqual([
      {
        contestId: 1,
        contestName: "Round 1",
        rank: 100,
        oldRating: 1500,
        newRating: 1560,
        timestamp: 1700000000,
      },
      {
        contestId: 2,
        contestName: "Round 2",
        rank: 50,
        oldRating: 1560,
        newRating: 1540,
        timestamp: 1701000000,
      },
    ]);
  });

  it("keeps only the last 30 contests in history while counting all rated contests", async () => {
    const history = Array.from({ length: 35 }, (_, index) => ({
      contestId: index + 1,
      contestName: `Round ${index}`,
      rank: index + 1,
      ratingUpdateTimeSeconds: 1700000000 + index * 1000,
      oldRating: 1000 + index * 10,
      newRating: 1010 + index * 10,
    }));
    const { fetchImpl } = cfFetch({
      info: {
        status: "OK",
        result: [{ handle: "prolific", rating: 1350, maxRating: 1400, rank: "specialist" }],
      },
      rating: { status: "OK", result: history },
      status: () => jsonResponse({ status: "OK", result: [] }),
    });

    const result = await fetchCodeforcesProfile("prolific", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.contestsCount).toBe(35);
    expect(result.profile.history).toHaveLength(30);
    expect(result.profile.history[0].contestName).toBe("Round 5");
    expect(result.profile.history[0].rating).toBe(1060);
    expect(result.profile.history[0].delta).toBe(10);
    expect(result.profile.history[29].contestName).toBe("Round 34");
  });

  it("handles unrated profiles with null ratings and empty history", async () => {
    const { fetchImpl } = cfFetch({
      info: { status: "OK", result: [{ handle: "newbie" }] },
      rating: { status: "OK", result: [] },
      status: () => jsonResponse({ status: "OK", result: [] }),
    });
    const result = await fetchCodeforcesProfile("newbie", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.rating).toBeNull();
    expect(result.profile.maxRating).toBeNull();
    expect(result.profile.rankTitle).toBe("Unrated");
    expect(result.profile.contestsCount).toBe(0);
    expect(result.profile.history).toEqual([]);
    expect(result.profile.tagStats).toEqual({});
  });

  it("maps 400/404 and FAILED not-found responses to not_found", async () => {
    const missing = cfFetch({
      info: { status: "FAILED", comment: "handle: ghost not found" },
    });
    await expect(
      fetchCodeforcesProfile("ghost", { fetchImpl: missing.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });

    const http400 = cfFetch({ infoStatus: 400, info: { status: "FAILED" } });
    const result400 = await fetchCodeforcesProfile("ghost", {
      fetchImpl: http400.fetchImpl,
    });
    expect(result400).toMatchObject({ ok: false, errorType: "not_found" });
    if (!result400.ok) expect(result400.error).toContain("Codeforces");

    const ratingMissing = cfFetch({
      rating: { status: "FAILED", comment: "handle: ghost not found" },
    });
    await expect(
      fetchCodeforcesProfile("tourist", { fetchImpl: ratingMissing.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });
  });

  it("maps HTTP failures, non-JSON bodies, and network errors to unavailable", async () => {
    const http500 = cfFetch({ infoStatus: 500, info: { error: "down" } });
    await expect(
      fetchCodeforcesProfile("tourist", { fetchImpl: http500.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const nonJson = createFetch((url) =>
      url.includes("user.info")
        ? textResponse("<html>not json</html>")
        : jsonResponse(CF_RATING),
    );
    await expect(
      fetchCodeforcesProfile("tourist", { fetchImpl: nonJson.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const failing: FetchLike = async () => {
      throw new Error("network down");
    };
    const result = await fetchCodeforcesProfile("tourist", { fetchImpl: failing });
    expect(result).toMatchObject({ ok: false, errorType: "unavailable" });
    if (!result.ok) expect(result.error).toContain("Could not reach Codeforces");
  });

  it("aggregates accepted problem tags and difficulty buckets, deduplicating repeat solves", async () => {
    const { fetchImpl } = cfFetch();
    const result = await fetchCodeforcesProfile("tourist", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.tagStats).toEqual({
      graphs: 2,
      dp: 1,
      greedy: 1,
      math: 1,
    });
    expect(result.profile.difficulties).toEqual({
      "1200-1599": 1,
      "2400+": 1,
      unrated: 1,
    });

    const direct = aggregateCodeforcesSubmissions([
      { verdict: "OK", problem: { contestId: 9, index: "Z", tags: ["a", "a"], rating: 3000 } },
      { verdict: "OK", problem: { contestId: 9, index: "Y", name: "Y", tags: ["b"], rating: 1200 } },
      { verdict: "OK", problem: { contestId: 10, index: "A", tags: ["b"], rating: 800 } },
    ]);
    expect(direct.tagStats).toEqual({ a: 1, b: 2 });
    expect(direct.difficulties).toEqual({ "<1200": 1, "1200-1599": 1, "2400+": 1 });
  });

  it("leaves tagStats empty when the best-effort user.status call fails", async () => {
    const { fetchImpl } = cfFetch({
      status: () => textResponse("boom", 500),
    });
    const result = await fetchCodeforcesProfile("tourist", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.tagStats).toEqual({});
    expect(result.profile.history).toHaveLength(2);

    const throwingStatus = cfFetch({
      status: () => {
        throw new Error("status exploded");
      },
    });
    const second = await fetchCodeforcesProfile("tourist", {
      fetchImpl: throwingStatus.fetchImpl,
    });
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.profile.tagStats).toEqual({});
  });

  it("rejects invalid handles without making any request", async () => {
    const { fetchImpl, calls } = cfFetch();
    const result = await fetchCodeforcesProfile("bad handle!", { fetchImpl });
    expect(result).toMatchObject({ ok: false, errorType: "invalid" });
    expect(calls).toHaveLength(0);
  });

  it("aborts slow requests after the configured timeout and returns unavailable", async () => {
    const timed = await fetchCodeforcesProfile("tourist", {
      fetchImpl: hangingFetch(),
      timeoutMs: 15,
    });
    expect(timed).toMatchObject({ ok: false, errorType: "unavailable" });
  });
});

/* -------------------------------------------------------------------------- */
/* AtCoder adapter                                                            */
/* -------------------------------------------------------------------------- */

function atcoderFetch(history: unknown, status = 200) {
  return createFetch((url) => {
    if (url !== "https://atcoder.jp/users/tourist/history/json") {
      return textResponse("unexpected url", 500);
    }
    if (status !== 200) return textResponse("error", status);
    return jsonResponse(history);
  });
}

describe("AtCoder adapter", () => {
  it("parses rated history, current/max rating, place, color title, and dates", async () => {
    const { fetchImpl, calls } = atcoderFetch([
      {
        IsRated: false,
        OldRating: 0,
        NewRating: 0,
        ContestName: "ABC 1",
        EndTime: "2020-01-01T12:00:00+09:00",
        Place: 100,
      },
      {
        IsRated: true,
        OldRating: 1200,
        NewRating: 1300,
        ContestName: "ABC 2",
        EndTime: "2020-02-01T12:00:00+09:00",
        Place: 200,
      },
      {
        IsRated: true,
        OldRating: 1300,
        NewRating: 1250,
        ContestName: "ABC 3",
        EndTime: "2020-03-01T12:00:00+09:00",
        Place: 0,
      },
    ]);

    const result = await fetchAtCoderProfile("tourist", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.profileUrl).toBe("https://atcoder.jp/users/tourist");
    expect(result.profile.rating).toBe(1250);
    expect(result.profile.maxRating).toBe(1300);
    expect(result.profile.rankTitle).toBe("Cyan");
    expect(result.profile.contestsCount).toBe(2);
    expect(result.profile.history).toEqual([
      {
        contestName: "ABC 2",
        date: "2020-02-01T03:00:00.000Z",
        rank: 200,
        rating: 1300,
        delta: 100,
      },
      {
        contestName: "ABC 3",
        date: "2020-03-01T03:00:00.000Z",
        rating: 1250,
        delta: -50,
      },
    ]);
    expect(result.profile.history[1].rank).toBeUndefined();
    expect(result.profile.capabilities).toEqual({ ratingHistory: true, tags: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.redirect).toBe("error");
  });

  it("caps history at the last 30 rated contests but counts them all", async () => {
    const history = Array.from({ length: 34 }, (_, index) => ({
      IsRated: true,
      OldRating: 1000 + index * 5,
      NewRating: 1005 + index * 5,
      ContestName: `Contest ${index}`,
      EndTime: new Date(Date.UTC(2024, 0, 1 + index)).toISOString(),
      Place: index + 1,
    }));
    const { fetchImpl } = atcoderFetch(history);
    const result = await fetchAtCoderProfile("tourist", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.contestsCount).toBe(34);
    expect(result.profile.history).toHaveLength(30);
    expect(result.profile.history[0].contestName).toBe("Contest 4");
    expect(result.profile.history[29].contestName).toBe("Contest 33");
    expect(result.profile.rating).toBe(1170);
    expect(result.profile.rankTitle).toBe("Green");
  });

  it("returns an unrated profile for empty history arrays", async () => {
    const { fetchImpl } = atcoderFetch([]);
    const result = await fetchAtCoderProfile("tourist", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.rating).toBeNull();
    expect(result.profile.maxRating).toBeNull();
    expect(result.profile.rankTitle).toBe("Unrated");
    expect(result.profile.contestsCount).toBe(0);
    expect(result.profile.history).toEqual([]);
    expect(result.profile.tagStats).toEqual({});
  });

  it("maps 404 to not_found and other failures or non-JSON to unavailable", async () => {
    const missing = atcoderFetch([], 404);
    await expect(
      fetchAtCoderProfile("tourist", { fetchImpl: missing.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });

    const serverError = atcoderFetch([], 503);
    await expect(
      fetchAtCoderProfile("tourist", { fetchImpl: serverError.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const html = createFetch(() => textResponse("<html>login</html>"));
    await expect(
      fetchAtCoderProfile("tourist", { fetchImpl: html.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const throwing: FetchLike = async () => {
      throw new Error("offline");
    };
    await expect(
      fetchAtCoderProfile("tourist", { fetchImpl: throwing }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });
  });

  it("rejects invalid handles without fetching", async () => {
    const { fetchImpl, calls } = atcoderFetch([]);
    const result = await fetchAtCoderProfile("ab", { fetchImpl });
    expect(result).toMatchObject({ ok: false, errorType: "invalid" });
    expect(calls).toHaveLength(0);
  });

  it("times out hanging requests as unavailable", async () => {
    const result = await fetchAtCoderProfile("tourist", {
      fetchImpl: hangingFetch(),
      timeoutMs: 10,
    });
    expect(result).toMatchObject({ ok: false, errorType: "unavailable" });
  });
});

/* -------------------------------------------------------------------------- */
/* LeetCode adapter                                                           */
/* -------------------------------------------------------------------------- */

const LEETCODE_BODY = {
  data: {
    userContestRanking: {
      attendedContestsCount: 2,
      rating: 1650.5,
      globalRanking: 12345,
      totalParticipants: 500000,
      topPercentage: 4.56,
    },
    userContestRankingHistory: [
      {
        attended: false,
        rating: 0,
        ranking: 0,
        finishTimeInSeconds: 100,
        contest: { title: "Unattended", startTime: 1600000000 },
      },
      {
        attended: true,
        rating: 1500,
        ranking: 1000,
        finishTimeInSeconds: 3600,
        contest: { title: "Weekly 1", startTime: 1600000000 },
      },
      {
        attended: true,
        rating: 1650.5,
        ranking: 0,
        finishTimeInSeconds: 3700,
        contest: { title: "Weekly 2", startTime: 1601000000 },
      },
    ],
    matchedUser: {
      username: "Neal",
      tagProblemCounts: {
        advanced: [{ tagName: "Dynamic Programming", problemsSolved: 5 }],
        intermediate: [{ tagName: "Array", problemsSolved: 10 }],
        fundamental: [{ tagName: "Hash Table", problemsSolved: 7 }],
      },
      submitStats: {
        acSubmissionNum: [
          { difficulty: "All", count: 300 },
          { difficulty: "Easy", count: 120 },
          { difficulty: "Medium", count: 150 },
          { difficulty: "Hard", count: 30 },
        ],
      },
    },
  },
};

function leetcodeFetch(body: unknown = LEETCODE_BODY, status = 200) {
  return createFetch((url) => {
    if (url !== "https://leetcode.com/graphql") {
      return textResponse("unexpected url", 500);
    }
    if (status !== 200) return textResponse("error", status);
    return jsonResponse(body);
  });
}

describe("LeetCode adapter", () => {
  it("posts the GraphQL query and parses ranking, history, tags, and difficulties", async () => {
    const { fetchImpl, calls } = leetcodeFetch();
    const result = await fetchLeetCodeProfile("neal", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.profile.platform).toBe("leetcode");
    expect(result.profile.handle).toBe("Neal");
    expect(result.profile.profileUrl).toBe("https://leetcode.com/u/neal/");
    expect(result.profile.rating).toBe(1650.5);
    expect(result.profile.maxRating).toBe(1650.5);
    expect(result.profile.rankTitle).toBe("Top 4.6%");
    expect(result.profile.topPercentage).toBe(4.56);
    expect(result.profile.globalRanking).toBe(12345);
    expect(result.profile.contestsCount).toBe(2);
    expect(result.profile.history).toHaveLength(2);
    expect(result.profile.history[0]).toMatchObject({
      contestName: "Weekly 1",
      rank: 1000,
      rating: 1500,
      delta: 0,
    });
    expect(result.profile.history[1]).toMatchObject({
      contestName: "Weekly 2",
      rating: 1650.5,
      delta: 150.5,
    });
    expect(result.profile.history[1].rank).toBeUndefined();
    expect(result.profile.tagStats).toEqual({
      Array: 10,
      "Hash Table": 7,
      "Dynamic Programming": 5,
    });
    expect(result.profile.difficulties).toEqual({
      All: 300,
      Easy: 120,
      Medium: 150,
      Hard: 30,
    });
    expect(result.profile.capabilities).toEqual({ ratingHistory: true, tags: true });

    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call.init?.method).toBe("POST");
    expect(call.init?.redirect).toBe("error");
    expect(headersRecord(call.init)["Content-Type"]).toBe("application/json");
    const parsedBody = JSON.parse(String(call.init?.body));
    expect(parsedBody.variables).toEqual({ username: "neal" });
    expect(parsedBody.query).toBe(LEETCODE_GRAPHQL_QUERY);
    expect(String(parsedBody.query)).toContain("userContestRanking");
  });

  it("returns ok with empty stats for an existing but unrated user", async () => {
    const { fetchImpl } = leetcodeFetch({
      data: {
        userContestRanking: null,
        userContestRankingHistory: [],
        matchedUser: {
          username: "newbie",
          tagProblemCounts: {
            advanced: [],
            intermediate: [],
            fundamental: [{ tagName: "Array", problemsSolved: 2 }],
          },
          submitStats: { acSubmissionNum: [{ difficulty: "All", count: 2 }] },
        },
      },
    });
    const result = await fetchLeetCodeProfile("newbie", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.rating).toBeNull();
    expect(result.profile.maxRating).toBeNull();
    expect(result.profile.rankTitle).toBe("Unrated");
    expect(result.profile.contestsCount).toBe(0);
    expect(result.profile.history).toEqual([]);
    expect(result.profile.tagStats).toEqual({ Array: 2 });
    expect(result.profile.topPercentage).toBeUndefined();
  });

  it("maps an all-null unknown user to not_found", async () => {
    const { fetchImpl } = leetcodeFetch({
      data: {
        userContestRanking: null,
        userContestRankingHistory: [],
        matchedUser: null,
      },
    });
    const result = await fetchLeetCodeProfile("ghost", { fetchImpl });
    expect(result).toMatchObject({ ok: false, errorType: "not_found" });
  });

  it("handles GraphQL errors with missing data or partial data gracefully", async () => {
    const notFound = leetcodeFetch({
      errors: [{ message: "That user does not exist." }],
    });
    await expect(
      fetchLeetCodeProfile("ghost", { fetchImpl: notFound.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });

    const serverError = leetcodeFetch({
      errors: [{ message: "Internal server error" }],
    });
    await expect(
      fetchLeetCodeProfile("neal", { fetchImpl: serverError.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const partial = leetcodeFetch({
      errors: [{ message: "tagProblemCounts temporarily unavailable" }],
      data: {
        userContestRanking: {
          attendedContestsCount: 1,
          rating: 1700,
          globalRanking: 100,
          topPercentage: null,
        },
        userContestRankingHistory: [
          {
            attended: true,
            rating: 1700,
            ranking: 50,
            contest: { title: "Weekly 9", startTime: 1700000000 },
          },
        ],
        matchedUser: null,
      },
    });
    const result = await fetchLeetCodeProfile("neal", { fetchImpl: partial.fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.rating).toBe(1700);
    expect(result.profile.rankTitle).toBe("Rated");
    expect(result.profile.tagStats).toEqual({});
    expect(result.profile.contestsCount).toBe(1);
  });

  it("maps HTTP errors, invalid JSON, and network failures to unavailable or not_found", async () => {
    const missing = leetcodeFetch({}, 404);
    await expect(
      fetchLeetCodeProfile("neal", { fetchImpl: missing.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });

    const blocked = leetcodeFetch({}, 403);
    await expect(
      fetchLeetCodeProfile("neal", { fetchImpl: blocked.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const html = createFetch(() => textResponse("<html>challenge</html>"));
    await expect(
      fetchLeetCodeProfile("neal", { fetchImpl: html.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });

    const throwing: FetchLike = async () => {
      throw new Error("network");
    };
    await expect(
      fetchLeetCodeProfile("neal", { fetchImpl: throwing }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });
  });

  it("keeps the last 30 attended contests with deltas computed from full history", async () => {
    const history = Array.from({ length: 35 }, (_, index) => ({
      attended: true,
      rating: 1000 + index * 10,
      ranking: 500 - index,
      contest: {
        title: `Contest ${index}`,
        startTime: 1600000000 + index * 86400,
      },
    }));
    const { fetchImpl } = leetcodeFetch({
      data: {
        userContestRanking: {
          attendedContestsCount: 35,
          rating: 1340,
          globalRanking: 1000,
          topPercentage: null,
        },
        userContestRankingHistory: history,
        matchedUser: null,
      },
    });
    const result = await fetchLeetCodeProfile("prolific", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.contestsCount).toBe(35);
    expect(result.profile.maxRating).toBe(1340);
    expect(result.profile.history).toHaveLength(30);
    expect(result.profile.history[0]).toMatchObject({
      contestName: "Contest 5",
      rating: 1050,
      delta: 10,
    });
    expect(result.profile.history[29]).toMatchObject({
      contestName: "Contest 34",
      rating: 1340,
      delta: 10,
    });
  });

  it("rejects invalid handles without calling the network", async () => {
    const { fetchImpl, calls } = leetcodeFetch();
    const result = await fetchLeetCodeProfile("bad handle", { fetchImpl });
    expect(result).toMatchObject({ ok: false, errorType: "invalid" });
    expect(calls).toHaveLength(0);
  });

  it("aborts hanging LeetCode requests as unavailable", async () => {
    const result = await fetchLeetCodeProfile("neal", {
      fetchImpl: hangingFetch(),
      timeoutMs: 10,
    });
    expect(result).toMatchObject({ ok: false, errorType: "unavailable" });
  });
});

/* -------------------------------------------------------------------------- */
/* CodeChef adapter                                                           */
/* -------------------------------------------------------------------------- */

const CODECHEF_HTML = `<!doctype html>
<html>
  <head><title>coder_1 - CodeChef</title></head>
  <body>
    <div class="user-profile">
      <h1>coder_1</h1>
      <div class="rating-header">
        <div class="rating-number">1845</div>
        <small>Highest Rating 2100</small>
      </div>
      <span class="rating">4★</span>
      <div>Total Contests: 27</div>
    </div>
  </body>
</html>`;

describe("CodeChef adapter", () => {
  it("parses current rating, highest rating, stars, and contests from profile HTML", async () => {
    const { fetchImpl, calls } = createFetch((url) => {
      if (url !== "https://www.codechef.com/users/coder_1") {
        return textResponse("unexpected url", 500);
      }
      return textResponse(CODECHEF_HTML);
    });
    const result = await fetchCodeChefProfile("coder_1", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.platform).toBe("codechef");
    expect(result.profile.profileUrl).toBe("https://www.codechef.com/users/coder_1");
    expect(result.profile.rating).toBe(1845);
    expect(result.profile.maxRating).toBe(2100);
    expect(result.profile.rankTitle).toBe("4★");
    expect(result.profile.contestsCount).toBe(27);
    expect(result.profile.history).toEqual([]);
    expect(result.profile.tagStats).toEqual({});
    expect(result.profile.capabilities).toEqual({ ratingHistory: false, tags: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.redirect).toBe("error");
    expect(headersRecord(calls[0].init).Accept).toContain("text/html");
  });

  it("falls back to JSON-LD metadata and derives stars from rating", async () => {
    const html = `<html><head>
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"Person","url":"https://www.codechef.com/users/jsonld_user","ratingValue":"1610","highestRating":1900,"contestCount":12}
      </script>
      </head><body><div class="profile">profile</div></body></html>`;
    const parsed = parseCodeChefProfileHtml(html);
    expect(parsed).toMatchObject({
      rating: 1610,
      maxRating: 1900,
      stars: null,
      contestsCount: 12,
      hasProfileMarker: true,
      isChallenge: false,
    });

    const { fetchImpl } = createFetch(() => textResponse(html));
    const result = await fetchCodeChefProfile("jsonld_user", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.rating).toBe(1610);
    expect(result.profile.maxRating).toBe(1900);
    expect(result.profile.rankTitle).toBe("3★");
    expect(result.profile.contestsCount).toBe(12);
  });

  it("returns ok but unrated for a recognizable profile page without rating markup", async () => {
    const { fetchImpl } = createFetch(() =>
      textResponse('<html><body><div class="user-profile">Unrated profile</div></body></html>'),
    );
    const result = await fetchCodeChefProfile("new_user", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile.rating).toBeNull();
    expect(result.profile.maxRating).toBeNull();
    expect(result.profile.rankTitle).toBe("Unrated");
    expect(result.profile.contestsCount).toBe(0);
  });

  it("maps 404 to not_found and blocked/error statuses to unavailable", async () => {
    const missing = createFetch(() => textResponse("not found", 404));
    await expect(
      fetchCodeChefProfile("coder_1", { fetchImpl: missing.fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });

    const blocked = createFetch(() => textResponse("blocked", 503));
    const result = await fetchCodeChefProfile("coder_1", {
      fetchImpl: blocked.fetchImpl,
    });
    expect(result).toMatchObject({ ok: false, errorType: "unavailable" });
    if (!result.ok) expect(result.error).toMatch(/blocked|rate-limited/i);
  });

  it("treats Cloudflare challenge and unrecognizable HTML as unavailable", async () => {
    const challenge =
      "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><div id='challenge-platform'>Enable JavaScript and cookies to continue</div></body></html>";
    expect(isCodeChefChallengeHtml(challenge)).toBe(true);
    expect(isCodeChefChallengeHtml(CODECHEF_HTML)).toBe(false);

    const challengeFetch = createFetch(() => textResponse(challenge));
    const challengeResult = await fetchCodeChefProfile("coder_1", {
      fetchImpl: challengeFetch.fetchImpl,
    });
    expect(challengeResult).toMatchObject({ ok: false, errorType: "unavailable" });
    if (!challengeResult.ok) expect(challengeResult.error).toMatch(/challenge/i);

    const emptyFetch = createFetch(() =>
      textResponse("<html><body><h1>Hello world</h1></body></html>"),
    );
    const emptyResult = await fetchCodeChefProfile("coder_1", {
      fetchImpl: emptyFetch.fetchImpl,
    });
    expect(emptyResult).toMatchObject({ ok: false, errorType: "unavailable" });

    const failing: FetchLike = async () => {
      throw new Error("offline");
    };
    await expect(
      fetchCodeChefProfile("coder_1", { fetchImpl: failing }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });
  });

  it("rejects invalid handles before fetching", async () => {
    const { fetchImpl, calls } = createFetch(() => textResponse(CODECHEF_HTML));
    const result = await fetchCodeChefProfile("ab", { fetchImpl });
    expect(result).toMatchObject({ ok: false, errorType: "invalid" });
    expect(calls).toHaveLength(0);
  });

  it("parses alternate markup with data attributes", () => {
    const parsed = parseCodeChefProfileHtml(
      '<div data-rating="1500" data-highest-rating="1750" data-contests="8">2 stars</div>',
    );
    expect(parsed).toMatchObject({
      rating: 1500,
      maxRating: 1750,
      stars: "2★",
      contestsCount: 8,
      hasProfileMarker: true,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* HackerRank adapter                                                         */
/* -------------------------------------------------------------------------- */

describe("HackerRank adapter", () => {
  it("returns a linked profile with honest empty rating data on 200", async () => {
    const { fetchImpl, calls } = createFetch((url) => {
      if (url !== "https://www.hackerrank.com/profile/coder_1") {
        return textResponse("unexpected url", 500);
      }
      return textResponse("<html>profile</html>");
    });
    const result = await fetchHackerRankProfile("coder_1", { fetchImpl });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile).toMatchObject({
      platform: "hackerrank",
      handle: "coder_1",
      profileUrl: "https://www.hackerrank.com/profile/coder_1",
      rating: null,
      maxRating: null,
      rankTitle: "Profile linked",
      contestsCount: 0,
      history: [],
      tagStats: {},
      capabilities: { ratingHistory: false, tags: false },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.redirect).toBe("error");
  });

  it("maps 404 to not_found", async () => {
    const { fetchImpl } = createFetch(() => textResponse("missing", 404));
    await expect(
      fetchHackerRankProfile("coder_1", { fetchImpl }),
    ).resolves.toMatchObject({ ok: false, errorType: "not_found" });
  });

  it("maps blocked statuses and network failures to unavailable", async () => {
    for (const status of [403, 429, 500]) {
      const { fetchImpl } = createFetch(() => textResponse("blocked", status));
      await expect(
        fetchHackerRankProfile("coder_1", { fetchImpl }),
      ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });
    }
    const failing: FetchLike = async () => {
      throw new Error("offline");
    };
    await expect(
      fetchHackerRankProfile("coder_1", { fetchImpl: failing }),
    ).resolves.toMatchObject({ ok: false, errorType: "unavailable" });
  });

  it("rejects invalid handles and times out hanging requests", async () => {
    const { fetchImpl, calls } = createFetch(() => textResponse("ok"));
    const invalid = await fetchHackerRankProfile("a", { fetchImpl });
    expect(invalid).toMatchObject({ ok: false, errorType: "invalid" });
    expect(calls).toHaveLength(0);

    const timed = await fetchHackerRankProfile("coder_1", {
      fetchImpl: hangingFetch(),
      timeoutMs: 10,
    });
    expect(timed).toMatchObject({ ok: false, errorType: "unavailable" });
  });
});

/* -------------------------------------------------------------------------- */
/* Unified insights                                                           */
/* -------------------------------------------------------------------------- */

const NOW = Date.parse("2026-12-17T12:00:00.000Z");

function makeProfile(
  platform: PerformancePlatform,
  overrides: Partial<PerformanceProfile> = {},
): PerformanceProfile {
  const handle = overrides.handle ?? `${platform}_user`;
  const meta = PERFORMANCE_PLATFORM_META[platform];
  return {
    platform,
    handle,
    profileUrl: meta.profileUrl(handle),
    rating: null,
    maxRating: null,
    rankTitle: "Unrated",
    contestsCount: 0,
    history: [],
    tagStats: {},
    capabilities: { ...meta.capabilities },
    ...overrides,
  };
}

function point(
  contestName: string,
  date: string,
  rating: number,
  delta: number,
  rank?: number,
): RatingPoint {
  return {
    contestName,
    date,
    rating,
    delta,
    ...(rank !== undefined ? { rank } : {}),
  };
}

describe("unified performance insights", () => {
  it("returns a complete empty model for no profiles", () => {
    const insights = buildPerformanceInsights([], NOW);
    expect(insights.isEmpty).toBe(true);
    expect(insights.hasData).toBe(false);
    expect(insights.stats).toMatchObject({
      linkedPlatforms: 0,
      activePlatforms: 0,
      totalContests: 0,
      taggedProblems: 0,
      bestRating: null,
      bestContestRank: null,
      peakAggregate: null,
      recentDeltas: [],
      latestDelta: null,
    });
    expect(insights.strengths).toEqual([]);
    expect(insights.gaps).toHaveLength(4);
    expect(insights.gaps[0].reason).toMatch(/No tag data yet/);
    expect(insights.activity.last90Days).toBe(0);
    expect(insights.activity.last365Days).toBe(0);
    expect(insights.activity.weekly90).toHaveLength(13);
    expect(insights.activity.monthly12).toHaveLength(12);
    expect(insights.activity.monthly12.every((bucket) => bucket.count === 0)).toBe(true);
    expect(insights.timeline).toEqual({ from: null, to: null, series: [] });
    expect(insights.recommendations.map((rec) => rec.id)).toEqual(["add-handle"]);
  });

  it("builds stats, timeline, activity, strengths, and recommendations for a single contest", () => {
    const profile = makeProfile("codeforces", {
      handle: "tourist",
      rating: 1500,
      maxRating: 1600,
      rankTitle: "Expert",
      contestsCount: 1,
      history: [
        point("Round 1", "2026-12-01T00:00:00.000Z", 1500, 20, 42),
      ],
      tagStats: { dp: 3, graphs: 1 },
    });
    const insights = buildPerformanceInsights([profile], NOW);

    expect(insights.isEmpty).toBe(false);
    expect(insights.hasData).toBe(true);
    expect(insights.stats.linkedPlatforms).toBe(1);
    expect(insights.stats.activePlatforms).toBe(1);
    expect(insights.stats.totalContests).toBe(1);
    expect(insights.stats.taggedProblems).toBe(4);
    expect(insights.stats.bestRating).toEqual({
      platform: "codeforces",
      handle: "tourist",
      rating: 1500,
      rankTitle: "Expert",
    });
    expect(insights.stats.bestContestRank).toMatchObject({
      platform: "codeforces",
      rank: 42,
      contestName: "Round 1",
    });
    expect(insights.stats.peakAggregate).toBe(1600);
    expect(insights.stats.recentDeltas).toEqual([
      {
        platform: "codeforces",
        handle: "tourist",
        delta: 20,
        date: "2026-12-01T00:00:00.000Z",
        rating: 1500,
      },
    ]);
    expect(insights.stats.latestDelta?.delta).toBe(20);

    expect(insights.timeline.series).toHaveLength(1);
    expect(insights.timeline.from).toBe("2026-12-01T00:00:00.000Z");
    expect(insights.timeline.to).toBe("2026-12-01T00:00:00.000Z");
    const series = insights.timeline.series[0];
    expect(series.platform).toBe("codeforces");
    expect(series.color).toBe("#3b6ef5");
    expect(series.minRating).toBe(1500);
    expect(series.maxRating).toBe(1500);
    expect(series.points).toHaveLength(1);
    expect(series.points[0]).toMatchObject({
      contestName: "Round 1",
      rating: 1500,
      delta: 20,
      x: 50,
      y: 50,
    });

    expect(insights.activity.last90Days).toBe(1);
    expect(insights.activity.last365Days).toBe(1);
    expect(insights.activity.weekly90.reduce((sum, b) => sum + b.count, 0)).toBe(1);
    expect(insights.activity.monthly12.reduce((sum, b) => sum + b.count, 0)).toBe(1);
    expect(insights.activity.monthly12[11]).toMatchObject({
      key: "2026-12",
      label: "Dec",
      count: 1,
    });

    expect(insights.strengths).toEqual([
      { tag: "Dynamic programming", count: 3, share: 0.75 },
      { tag: "Graph traversal (BFS & DFS)", count: 1, share: 0.25 },
    ]);
    expect(insights.gaps.map((gap) => gap.topicId)).toEqual([
      "arrays",
      "strings",
      "sorting",
      "hashing",
    ]);
    expect(insights.gaps[0].href).toBe("https://cscosmos.vercel.app/dsa/arrayviz");
    expect(insights.recommendations.map((rec) => rec.id)).toEqual([
      "momentum",
      "practice-gap",
      "strength",
      "cadence",
    ]);
  });

  it("combines multiple platforms, skips inactive links, and sorts recent deltas", () => {
    const codeforces = makeProfile("codeforces", {
      handle: "cf",
      rating: 1800,
      maxRating: 1900,
      rankTitle: "Expert",
      contestsCount: 2,
      history: [
        point("CF 1", "2026-11-01T00:00:00.000Z", 1700, 40, 100),
        point("CF 2", "2026-12-10T00:00:00.000Z", 1800, 50, 20),
      ],
      tagStats: { dp: 4, greedy: 2 },
    });
    const atcoder = makeProfile("atcoder", {
      handle: "ac",
      rating: 1400,
      maxRating: 1500,
      rankTitle: "Cyan",
      contestsCount: 1,
      history: [point("AC 1", "2026-12-12T00:00:00.000Z", 1400, -30, 300)],
    });
    const leetcode = makeProfile("leetcode", {
      handle: "lc",
      rating: 1600,
      maxRating: 1700,
      rankTitle: "Top 5%",
      contestsCount: 3,
      history: [
        point("LC 1", "2026-11-15T00:00:00.000Z", 1500, 0, 900),
        point("LC 2", "2026-12-05T00:00:00.000Z", 1600, 100, 5),
      ],
      tagStats: { "Dynamic Programming": 6, Array: 8 },
    });
    const hackerrank = makeProfile("hackerrank", { handle: "hr" });

    const insights = buildPerformanceInsights(
      [leetcode, hackerrank, atcoder, codeforces],
      NOW,
    );

    expect(insights.stats.linkedPlatforms).toBe(4);
    expect(insights.stats.activePlatforms).toBe(3);
    expect(insights.stats.totalContests).toBe(6);
    expect(insights.stats.taggedProblems).toBe(20);
    expect(insights.stats.bestRating).toMatchObject({
      platform: "codeforces",
      handle: "cf",
      rating: 1800,
    });
    expect(insights.stats.bestContestRank).toMatchObject({
      platform: "leetcode",
      rank: 5,
      contestName: "LC 2",
    });
    expect(insights.stats.peakAggregate).toBe(5100);
    expect(insights.stats.recentDeltas.map((item) => [item.platform, item.delta])).toEqual([
      ["atcoder", -30],
      ["codeforces", 50],
      ["leetcode", 100],
    ]);
    expect(insights.stats.latestDelta).toMatchObject({
      platform: "atcoder",
      handle: "ac",
      delta: -30,
    });

    expect(insights.strengths).toEqual([
      { tag: "Dynamic programming", count: 10, share: 0.5 },
      { tag: "Arrays & prefix sums", count: 8, share: 0.4 },
      { tag: "Greedy & exchange arguments", count: 2, share: 0.1 },
    ]);
    expect(insights.gaps.map((gap) => gap.topicId)).toEqual([
      "strings",
      "sorting",
      "hashing",
      "binary-search",
    ]);
    expect(insights.recommendations[0]).toMatchObject({
      id: "recover",
      href: "https://cscosmos.vercel.app/dsa/stringalgoviz",
      linkLabel: "CSCosmos: String Algorithms",
    });
    expect(insights.timeline.series.map((item) => item.platform)).toEqual([
      "codeforces",
      "atcoder",
      "leetcode",
    ]);
  });

  it("normalizes timeline x/y coordinates across platforms and flattens single points", () => {
    const codeforces = makeProfile("codeforces", {
      rating: 1200,
      maxRating: 1200,
      contestsCount: 2,
      history: [
        point("CF A", "2026-01-01T00:00:00.000Z", 1000, 0),
        point("CF B", "2026-01-11T00:00:00.000Z", 1200, 200),
      ],
    });
    const atcoder = makeProfile("atcoder", {
      rating: 1500,
      maxRating: 1500,
      contestsCount: 1,
      history: [point("AC A", "2026-01-06T00:00:00.000Z", 1500, 0)],
    });
    const insights = buildPerformanceInsights([codeforces, atcoder], NOW);

    const cfSeries = insights.timeline.series.find((s) => s.platform === "codeforces");
    const acSeries = insights.timeline.series.find((s) => s.platform === "atcoder");
    expect(cfSeries?.points.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [100, 100],
    ]);
    expect(acSeries?.points.map((p) => [p.x, p.y])).toEqual([[50, 50]]);
    expect(insights.timeline.from).toBe("2026-01-01T00:00:00.000Z");
    expect(insights.timeline.to).toBe("2026-01-11T00:00:00.000Z");
  });

  it("buckets contest activity over the last 90 and 365 days and ignores future dates", () => {
    const profile = makeProfile("codeforces", {
      rating: 1700,
      maxRating: 1700,
      contestsCount: 6,
      history: [
        point("Old", "2025-12-01T00:00:00.000Z", 1400, 10),
        point("New Year", "2026-01-01T00:00:00.000Z", 1450, 10),
        point("Boundary 90+", "2026-09-18T11:00:00.000Z", 1500, 10),
        point("Boundary 90", "2026-09-18T12:00:00.000Z", 1520, 10),
        point("Week ago", "2026-12-10T12:00:00.000Z", 1650, 10),
        point("Today", "2026-12-17T11:00:00.000Z", 1700, 10),
        point("Future", "2027-01-05T00:00:00.000Z", 1800, 100),
      ],
    });
    const insights = buildPerformanceInsights([profile], NOW);

    expect(insights.activity.last90Days).toBe(3);
    expect(insights.activity.last365Days).toBe(5);
    expect(insights.activity.weekly90).toHaveLength(13);
    expect(insights.activity.weekly90.reduce((sum, b) => sum + b.count, 0)).toBe(4);
    expect(insights.activity.monthly12).toHaveLength(12);
    expect(insights.activity.monthly12[0]).toMatchObject({ key: "2026-01", count: 1 });
    expect(insights.activity.monthly12[8]).toMatchObject({ key: "2026-09", count: 2 });
    expect(insights.activity.monthly12[11]).toMatchObject({ key: "2026-12", count: 2 });
    expect(insights.activity.monthly12.reduce((sum, b) => sum + b.count, 0)).toBe(5);

    expect(insights.timeline.to).toBe("2026-12-17T11:00:00.000Z");
    expect(insights.stats.recentDeltas[0].date).toBe("2026-12-17T11:00:00.000Z");
    expect(insights.timeline.series[0].points).toHaveLength(6);
  });

  it("aggregates aliased tags into canonical strengths and caps at five", () => {
    const a = makeProfile("codeforces", {
      tagStats: {
        dp: 3,
        "Dynamic Programming": 1,
        graphs: 2,
        implementation: 1,
      },
    });
    const b = makeProfile("leetcode", {
      tagStats: {
        "Dynamic Programming": 4,
        Array: 5,
        Greedy: 2,
        Math: 1,
        Strings: 6,
      },
    });
    const insights = buildPerformanceInsights([a, b], NOW);
    expect(insights.strengths).toHaveLength(5);
    expect(insights.strengths[0]).toMatchObject({
      tag: "Dynamic programming",
      count: 8,
    });
    expect(insights.strengths.find((s) => s.tag === "Strings & string matching")).toMatchObject({
      count: 6,
    });
    expect(insights.strengths.find((s) => s.tag === "Arrays & prefix sums")).toMatchObject({
      count: 6,
    });
    expect(insights.strengths.find((s) => s.tag === "Greedy & exchange arguments")).toMatchObject({
      count: 2,
    });
    expect(insights.strengths.map((s) => s.tag)).not.toContain(
      "Number theory & modular arithmetic",
    );
    const totalShare = insights.strengths.reduce((sum, s) => sum + s.share, 0);
    expect(totalShare).toBeGreaterThan(0);
    expect(totalShare).toBeLessThanOrEqual(1);
  });

  it("maps practice gaps and fallback tags to verified CSCosmos links", () => {
    expect(practiceLinkForTag("Two Pointers")).toEqual({
      label: "Arrays & prefix sums",
      href: "https://cscosmos.vercel.app/dsa/arrayviz",
      linkLabel: "CSCosmos: Array Visualizer",
    });
    expect(practiceLinkForTag("dijkstra")).toMatchObject({
      label: "Shortest paths & Dijkstra",
      href: "https://cscosmos.vercel.app/dsa/shortest-path-algorithms-relaxation",
    });
    expect(practiceLinkForTag("greedy")).toEqual({
      label: "Greedy & exchange arguments",
      href: CSCOSMOS_PRACTICE_FALLBACK_URL,
      linkLabel: "CSCosmos: Practice topics",
    });
    expect(practiceLinkForTag("some weird tag")).toEqual({
      label: "Some Weird Tag",
      href: CSCOSMOS_PRACTICE_FALLBACK_URL,
      linkLabel: "CSCosmos: Practice topics",
    });
    expect(CSCOSMOS_PRACTICE_FALLBACK_URL).toBe("https://cscosmos.vercel.app/topics");
    expect(lookupPracticeTopic("Dynamic_Programming")?.id).toBe("dp");
    expect(lookupPracticeTopic("unknown tag")).toBeNull();
  });

  it("produces deterministic recommendations for losses, missing contests, and tag data", () => {
    const losing = makeProfile("codeforces", {
      rating: 1500,
      maxRating: 1550,
      contestsCount: 1,
      history: [point("Bad Round", "2026-12-10T00:00:00.000Z", 1500, -25, 900)],
    });
    const first = buildPerformanceInsights([losing], NOW);
    const second = buildPerformanceInsights([losing], NOW);
    expect(first.recommendations).toEqual(second.recommendations);
    expect(first.recommendations.map((rec) => rec.id)).toEqual([
      "recover",
      "practice-gap",
      "tag-data",
      "cadence",
    ]);
    expect(first.recommendations[0].detail).toContain("-25");
    expect(first.recommendations[0].href).toBe("https://cscosmos.vercel.app/dsa/arrayviz");

    const hackerrankOnly = buildPerformanceInsights(
      [makeProfile("hackerrank", { handle: "hr_user" })],
      NOW,
    );
    expect(hackerrankOnly.isEmpty).toBe(false);
    expect(hackerrankOnly.hasData).toBe(false);
    expect(hackerrankOnly.stats.activePlatforms).toBe(0);
    expect(hackerrankOnly.stats.peakAggregate).toBeNull();
    expect(hackerrankOnly.recommendations.map((rec) => rec.id)).toEqual([
      "first-contest",
      "practice-gap",
      "tag-data",
    ]);

    const steady = makeProfile("leetcode", {
      rating: 1600,
      maxRating: 1650,
      contestsCount: 5,
      history: [
        point("LC 1", "2026-11-20T00:00:00.000Z", 1520, 10),
        point("LC 2", "2026-11-24T00:00:00.000Z", 1540, 20),
        point("LC 3", "2026-11-28T00:00:00.000Z", 1560, 20),
        point("LC 4", "2026-12-02T00:00:00.000Z", 1580, 20),
        point("LC 5", "2026-12-09T00:00:00.000Z", 1600, 20),
      ],
      tagStats: { Array: 3 },
    });
    const steadyInsights = buildPerformanceInsights([steady], NOW);
    expect(steadyInsights.recommendations.map((rec) => rec.id)).toEqual([
      "momentum",
      "practice-gap",
      "strength",
    ]);
    expect(steadyInsights.recommendations[0].title).toMatch(/contest rhythm/i);
  });

  it("ignores malformed history points and tags without throwing", () => {
    const messy = makeProfile("codeforces", {
      rating: null,
      maxRating: null,
      contestsCount: 0,
      history: [
        { contestName: "Bad date", date: "not-a-date", rating: 1500, delta: 5 },
        { contestName: "Good", date: "2026-12-01T00:00:00.000Z", rating: 1600, delta: 10, rank: 3 },
        { contestName: "NaN", date: "2026-12-02T00:00:00.000Z", rating: Number.NaN, delta: 0 },
      ],
      tagStats: { dp: 2, bad: -5, junk: Number.NaN },
    });
    const insights = buildPerformanceInsights([messy, {} as PerformanceProfile], NOW);
    expect(insights.stats.linkedPlatforms).toBe(1);
    expect(insights.stats.totalContests).toBe(1);
    expect(insights.stats.bestContestRank).toMatchObject({ rank: 3, contestName: "Good" });
    expect(insights.strengths).toEqual([
      { tag: "Dynamic programming", count: 2, share: 1 },
    ]);
    expect(insights.timeline.series[0].points).toHaveLength(1);
    expect(insights.activity.last90Days).toBe(1);
  });
});
