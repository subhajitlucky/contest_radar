import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CF_API_ORIGIN,
  CF_CONTEST_LIST_CACHE_TTL_MS,
  CF_STANDINGS_CACHE_MAX_ENTRIES,
  CF_STANDINGS_CACHE_TTL_MS,
  CF_STANDINGS_PAGE_SIZE,
  CF_STANDINGS_TIMEOUT_MS,
  CONTEST_LOOKUP_ERROR_MESSAGES,
  STANDINGS_ERROR_MESSAGES,
  buildContestListUrl,
  buildFallbackStandingsRequestUrl,
  buildPublicStandingsRequestUrl,
  buildStandingsRequestUrl,
  diffStandings,
  fetchCodeforcesContestInfo,
  fetchContestStandings,
  findContestById,
  getStandingsCacheSize,
  mapCodeforcesFailure,
  parseCodeforcesStandingsPayload,
  parseContestListPayload,
  resetStandingsCache,
  type FetchLike,
  type StandingsRow,
} from "./cfStandings";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function standingsPayload(overrides: Record<string, unknown> = {}) {
  return {
    status: "OK",
    result: {
      contest: {
        id: 1900,
        name: "Codeforces Round 1900 (Div. 2)",
        type: "CF",
        startTimeSeconds: 1_700_000_000,
        durationSeconds: 7_200,
      },
      problems: [
        { contestId: 1900, index: "A", name: "Alpha", rating: 800, tags: ["math", "greedy"] },
        { contestId: 1900, index: "B", name: "Beta", rating: 1200, tags: ["dp"] },
      ],
      rows: [
        {
          party: {
            participantType: "CONTESTANT",
            members: [{ handle: "Alice" }],
          },
          rank: 12,
          points: 1500,
          penalty: 95,
          problemResults: [
            {
              points: 500,
              rejectedAttemptCount: 1,
              type: "FINAL",
              bestSubmissionTimeSeconds: 600,
            },
            {
              points: 1000,
              rejectedAttemptCount: 0,
              type: "FINAL",
              bestSubmissionTimeSeconds: 1800,
            },
          ],
        },
        {
          party: {
            participantType: "CONTESTANT",
            members: [{ handle: "bob" }],
          },
          rank: 3,
          points: 500,
          penalty: 20,
          problemResults: [
            {
              points: 500,
              rejectedAttemptCount: 0,
              type: "FINAL",
              bestSubmissionTimeSeconds: 300,
            },
            { points: 0, rejectedAttemptCount: 2 },
          ],
        },
        {
          party: {
            participantType: "CONTESTANT",
            members: [{ handle: "charlie" }],
          },
          rank: 1,
          points: 2500,
          penalty: 10,
          problemResults: [],
        },
      ],
      ...overrides,
    },
  };
}

const NOW_ISO = "2026-12-17T12:00:00.000Z";

beforeEach(() => {
  resetStandingsCache();
});

describe("constants and error mapping", () => {
  it("exposes friendly failure messages and fixed origin", () => {
    expect(CF_API_ORIGIN).toBe("https://codeforces.com");
    expect(CF_STANDINGS_TIMEOUT_MS).toBe(8_000);
    expect(CF_STANDINGS_CACHE_TTL_MS).toBe(10_000);
    expect(CF_STANDINGS_CACHE_MAX_ENTRIES).toBe(50);
    expect(CF_CONTEST_LIST_CACHE_TTL_MS).toBe(600_000);
    expect(STANDINGS_ERROR_MESSAGES.unavailable).toBe(
      "Live standings are temporarily unavailable.",
    );
    expect(CONTEST_LOOKUP_ERROR_MESSAGES.not_found).toMatch(/not found/i);
  });

  it("maps rate limit comments and HTTP 429 to rate_limited", () => {
    expect(mapCodeforcesFailure("Rate limit exceeded")).toEqual({
      ok: false,
      code: "rate_limited",
      error: STANDINGS_ERROR_MESSAGES.rate_limited,
    });
    expect(mapCodeforcesFailure("Too many requests", 200).code).toBe(
      "rate_limited",
    );
    expect(mapCodeforcesFailure("anything", 429).code).toBe("rate_limited");
    expect(mapCodeforcesFailure("call limit reached").code).toBe("rate_limited");
  });

  it("maps not-found comments and HTTP 400/404 to invalid", () => {
    expect(mapCodeforcesFailure("contestId: Contest with id 99 not found")).toEqual({
      ok: false,
      code: "invalid",
      error: STANDINGS_ERROR_MESSAGES.invalid,
    });
    expect(mapCodeforcesFailure("No such contest").code).toBe("invalid");
    expect(mapCodeforcesFailure("it doesn't exist").code).toBe("invalid");
    expect(mapCodeforcesFailure(undefined, 400).code).toBe("invalid");
    expect(mapCodeforcesFailure(undefined, 404).code).toBe("invalid");
  });

  it("maps generic/5xx failures to unavailable without leaking upstream text", () => {
    const failure = mapCodeforcesFailure(
      "Internal weird raw upstream stack trace",
      500,
    );
    expect(failure).toEqual({
      ok: false,
      code: "unavailable",
      error: STANDINGS_ERROR_MESSAGES.unavailable,
    });
    expect(JSON.stringify(failure)).not.toContain("stack trace");
    expect(mapCodeforcesFailure(undefined).code).toBe("unavailable");
    expect(mapCodeforcesFailure("something else", 502).code).toBe("unavailable");
  });
});

describe("request URL builders", () => {
  it("builds the filtered primary query with semicolon-separated sorted handles", () => {
    const url = buildStandingsRequestUrl(1900, ["bob", "Alice", "alice", "bad handle"]);
    const parsed = new URL(url);
    expect(parsed.origin).toBe("https://codeforces.com");
    expect(parsed.pathname).toBe("/api/contest.standings");
    expect(parsed.searchParams.get("contestId")).toBe("1900");
    expect(parsed.searchParams.get("from")).toBe("1");
    expect(parsed.searchParams.get("count")).toBe(String(CF_STANDINGS_PAGE_SIZE));
    expect(parsed.searchParams.get("handles")).toBe("alice;bob");
    expect(url).toContain("codeforces.com/api/contest.standings?");
  });

  it("builds the bounded fallback query with from=1 and count=10000", () => {
    const url = new URL(buildFallbackStandingsRequestUrl(1900));
    expect(url.origin).toBe("https://codeforces.com");
    expect(url.pathname).toBe("/api/contest.standings");
    expect(url.searchParams.get("contestId")).toBe("1900");
    expect(url.searchParams.get("from")).toBe("1");
    expect(url.searchParams.get("count")).toBe("10000");
    expect(url.searchParams.has("handles")).toBe(false);
  });

  it("builds the public single-parameter query and contest list URL", () => {
    const url = new URL(buildPublicStandingsRequestUrl(1900));
    expect(Array.from(url.searchParams.keys())).toEqual(["contestId"]);
    expect(url.searchParams.get("contestId")).toBe("1900");
    expect(buildContestListUrl()).toBe(
      "https://codeforces.com/api/contest.list?gym=false",
    );
  });
});

describe("parseCodeforcesStandingsPayload", () => {
  it("normalizes contest meta, problems, and matched rows sorted by rank", () => {
    const result = parseCodeforcesStandingsPayload(
      standingsPayload(),
      ["ALICE", "bob", "alice"],
      { contestId: 1900, fetchedAt: NOW_ISO },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.fetchedAt).toBe(NOW_ISO);
    expect(result.contest).toEqual({
      id: 1900,
      name: "Codeforces Round 1900 (Div. 2)",
      startTimeSeconds: 1_700_000_000,
      durationSeconds: 7_200,
    });
    expect(result.problems).toEqual([
      { index: "A", name: "Alpha", rating: 800, tags: ["math", "greedy"] },
      { index: "B", name: "Beta", rating: 1200, tags: ["dp"] },
    ]);
    expect(result.rows.map((row) => row.handle)).toEqual(["bob", "alice"]);
    expect(result.rows[0]).toEqual({
      handle: "bob",
      rank: 3,
      points: 500,
      penalty: 20,
      solvedCount: 1,
      problemResults: {
        A: { points: 500, attempts: 0, solved: true, timeSeconds: 300 },
        B: { points: 0, attempts: 2, solved: false, timeSeconds: null },
      },
    });
    expect(result.rows[1]).toEqual({
      handle: "alice",
      rank: 12,
      points: 1500,
      penalty: 95,
      solvedCount: 2,
      problemResults: {
        A: { points: 500, attempts: 1, solved: true, timeSeconds: 600 },
        B: { points: 1000, attempts: 0, solved: true, timeSeconds: 1800 },
      },
    });
  });

  it("defaults fetchedAt to an ISO timestamp when omitted", () => {
    const result = parseCodeforcesStandingsPayload(standingsPayload(), ["alice"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Number.isNaN(Date.parse(result.fetchedAt))).toBe(false);
    }
  });

  it("handles rows with no submissions or missing problemResults", () => {
    const payload = standingsPayload({
      rows: [
        {
          party: { members: [{ handle: "alice" }] },
          rank: 50,
          points: 0,
          penalty: 0,
        },
        {
          party: { members: [{ handle: "bob" }] },
          rank: 51,
          points: 0,
          penalty: 0,
          problemResults: [],
        },
      ],
    });
    const result = parseCodeforcesStandingsPayload(payload, ["alice", "bob"], {
      fetchedAt: NOW_ISO,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const row of result.rows) {
      expect(row.solvedCount).toBe(0);
      expect(row.points).toBe(0);
      expect(row.problemResults.A).toEqual({
        points: 0,
        attempts: 0,
        solved: false,
        timeSeconds: null,
      });
      expect(row.problemResults.B).toEqual({
        points: 0,
        attempts: 0,
        solved: false,
        timeSeconds: null,
      });
    }
  });

  it("counts solved problems by points or best submission time", () => {
    const payload = standingsPayload({
      rows: [
        {
          party: { members: [{ handle: "alice" }] },
          rank: 1,
          points: 500,
          penalty: 0,
          problemResults: [
            { points: 500, rejectedAttemptCount: 0, bestSubmissionTimeSeconds: null },
            { points: 0, rejectedAttemptCount: 0, bestSubmissionTimeSeconds: 0 },
          ],
        },
      ],
    });
    const result = parseCodeforcesStandingsPayload(payload, ["alice"], {
      fetchedAt: NOW_ISO,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0]?.solvedCount).toBe(2);
    expect(result.rows[0]?.problemResults.A).toEqual({
      points: 500,
      attempts: 0,
      solved: true,
      timeSeconds: null,
    });
    expect(result.rows[0]?.problemResults.B).toEqual({
      points: 0,
      attempts: 0,
      solved: true,
      timeSeconds: 0,
    });
  });

  it("skips rows with missing members or members not in the requested set", () => {
    const payload = standingsPayload({
      rows: [
        { party: {}, rank: 1, points: 100, penalty: 0, problemResults: [] },
        { party: { members: [] }, rank: 2, points: 100, penalty: 0 },
        { party: { members: [{}] }, rank: 3, points: 100, penalty: 0 },
        { party: { members: [{ handle: "unknown" }] }, rank: 4, points: 100 },
        { party: { members: [{ handle: "ALICE" }] }, rank: 9, points: 0 },
      ],
    });
    const result = parseCodeforcesStandingsPayload(payload, ["alice"], {
      fetchedAt: NOW_ISO,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows.map((row) => row.handle)).toEqual(["alice"]);
      expect(result.rows[0]?.rank).toBe(9);
    }
  });

  it("handles team parties with multiple requested members", () => {
    const payload = standingsPayload({
      rows: [
        {
          party: {
            participantType: "CONTESTANT",
            teamId: 7,
            members: [{ handle: "Bob" }, { handle: "Alice" }, { handle: "carol" }],
          },
          rank: 4,
          points: 1000,
          penalty: 30,
          problemResults: [
            { points: 500, rejectedAttemptCount: 0, bestSubmissionTimeSeconds: 100 },
            { points: 500, rejectedAttemptCount: 1, bestSubmissionTimeSeconds: 200 },
          ],
        },
      ],
    });
    const result = parseCodeforcesStandingsPayload(payload, ["alice", "bob"], {
      fetchedAt: NOW_ISO,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows.map((row) => row.handle)).toEqual(["alice", "bob"]);
    expect(result.rows.every((row) => row.rank === 4 && row.solvedCount === 2)).toBe(
      true,
    );
    expect(JSON.stringify(result.rows)).not.toContain("carol");
  });

  it("dedupes duplicate rows for the same handle", () => {
    const payload = standingsPayload({
      rows: [
        {
          party: { members: [{ handle: "alice" }] },
          rank: 5,
          points: 500,
          penalty: 10,
          problemResults: [],
        },
        {
          party: { members: [{ handle: "ALICE" }] },
          rank: 1,
          points: 500,
          penalty: 1,
          problemResults: [],
        },
      ],
    });
    const result = parseCodeforcesStandingsPayload(payload, ["alice"], {
      fetchedAt: NOW_ISO,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]?.rank).toBe(5);
    }
  });

  it("sanitizes null, negative, and non-finite fields", () => {
    const payload = standingsPayload({
      contest: { id: "bad", name: 5, startTimeSeconds: null, durationSeconds: "x" },
      problems: [
        { index: "A", name: 123, rating: null, tags: ["math", 7, null] },
        null,
      ],
      rows: [
        {
          party: { members: [{ handle: "alice" }] },
          rank: null,
          points: "500",
          penalty: null,
          problemResults: [
            {
              points: -5,
              rejectedAttemptCount: -2,
              bestSubmissionTimeSeconds: -100,
            },
            null,
          ],
        },
        {
          party: { members: [{ handle: "bob" }] },
          rank: 0,
          points: Number.NaN,
          penalty: Number.POSITIVE_INFINITY,
          problemResults: [],
        },
        {
          party: { members: [{ handle: "carol" }] },
          rank: 7,
          points: 0,
          penalty: 0,
          problemResults: [],
        },
      ],
    });
    const result = parseCodeforcesStandingsPayload(
      payload,
      ["alice", "bob", "carol"],
      { contestId: 1900, fetchedAt: NOW_ISO },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.contest).toEqual({
      id: 1900,
      name: "",
      startTimeSeconds: null,
      durationSeconds: null,
    });
    expect(result.problems[0]).toEqual({
      index: "A",
      name: "",
      rating: null,
      tags: ["math"],
    });
    expect(result.problems[1]).toMatchObject({ index: "2", name: "", rating: null, tags: [] });
    const [ranked, alice, bob] = result.rows;
    expect(ranked?.handle).toBe("carol");
    expect(alice).toMatchObject({
      handle: "alice",
      rank: null,
      points: 0,
      penalty: 0,
      solvedCount: 0,
    });
    expect(alice?.problemResults.A).toEqual({
      points: 0,
      attempts: 0,
      solved: false,
      timeSeconds: null,
    });
    expect(alice?.problemResults["2"]).toEqual({
      points: 0,
      attempts: 0,
      solved: false,
      timeSeconds: null,
    });
    expect(bob).toMatchObject({ handle: "bob", rank: null, points: 0, penalty: 0 });
  });

  it("orders tied ranks by handle and unranked rows last", () => {
    const payload = standingsPayload({
      rows: [
        { party: { members: [{ handle: "zeta" }] }, rank: null, points: 0 },
        { party: { members: [{ handle: "bob" }] }, rank: 2, points: 10 },
        { party: { members: [{ handle: "alice" }] }, rank: 2, points: 10 },
        { party: { members: [{ handle: "alpha" }] }, rank: null, points: 0 },
      ],
    });
    const result = parseCodeforcesStandingsPayload(
      payload,
      ["zeta", "bob", "alice", "alpha"],
      { fetchedAt: NOW_ISO },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows.map((row) => row.handle)).toEqual([
        "alice",
        "bob",
        "alpha",
        "zeta",
      ]);
    }
  });

  it("returns mapped failures for FAILED, malformed, and non-OK payloads", () => {
    expect(
      parseCodeforcesStandingsPayload(
        { status: "FAILED", comment: "Rate limit exceeded" },
        ["alice"],
      ),
    ).toEqual({ ok: false, code: "rate_limited", error: STANDINGS_ERROR_MESSAGES.rate_limited });

    expect(
      parseCodeforcesStandingsPayload(
        { status: "FAILED", comment: "Contest with id 1 not found" },
        ["alice"],
      ),
    ).toMatchObject({ ok: false, code: "invalid" });

    expect(
      parseCodeforcesStandingsPayload(
        { status: "FAILED", comment: "internal failure" },
        ["alice"],
      ),
    ).toMatchObject({ ok: false, code: "unavailable" });

    expect(parseCodeforcesStandingsPayload(null, ["alice"]).ok).toBe(false);
    expect(parseCodeforcesStandingsPayload({ status: "WEIRD" }, ["alice"]).ok).toBe(false);
    expect(parseCodeforcesStandingsPayload({ status: "OK", result: {} }, ["alice"]).ok).toBe(
      false,
    );
  });

  it("returns no rows when requested handles are empty or invalid", () => {
    const result = parseCodeforcesStandingsPayload(standingsPayload(), [], {
      fetchedAt: NOW_ISO,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rows).toEqual([]);
  });
});

describe("diffStandings", () => {
  function row(handle: string, rank: number | null, solvedCount: number): StandingsRow {
    return {
      handle,
      rank,
      points: solvedCount * 500,
      penalty: 0,
      solvedCount,
      problemResults: {},
    };
  }

  it("computes positive rankDelta when a row moves up", () => {
    const previous = [row("alice", 5, 1), row("bob", 2, 2)];
    const current = [row("alice", 2, 2), row("bob", 5, 2)];
    const diff = diffStandings(previous, current);
    expect(diff[0]).toMatchObject({ handle: "alice", rankDelta: 3, solvedDelta: 1 });
    expect(diff[1]).toMatchObject({ handle: "bob", rankDelta: -3, solvedDelta: 0 });
    expect(diff.map((item) => item.handle)).toEqual(["alice", "bob"]);
  });

  it("returns zero deltas for unchanged rows and matches handles case-insensitively", () => {
    const diff = diffStandings(
      [row("ALICE", 3, 2)],
      [row("alice", 3, 2)],
    );
    expect(diff[0]).toMatchObject({ rankDelta: 0, solvedDelta: 0 });
  });

  it("returns null rankDelta for new rows or missing ranks and keeps solvedDelta 0", () => {
    const diff = diffStandings(
      [row("alice", null, 1), row("bob", 4, 1)],
      [row("alice", 2, 3), row("bob", null, 2), row("carol", 1, 1)],
    );
    expect(diff[0]).toMatchObject({ handle: "alice", rankDelta: null, solvedDelta: 2 });
    expect(diff[1]).toMatchObject({ handle: "bob", rankDelta: null, solvedDelta: 1 });
    expect(diff[2]).toMatchObject({ handle: "carol", rankDelta: null, solvedDelta: 0 });
  });

  it("handles null/undefined previous snapshots", () => {
    const current = [row("alice", 1, 2)];
    for (const previous of [null, undefined, []]) {
      const diff = diffStandings(previous, current);
      expect(diff).toEqual([
        { ...current[0], rankDelta: null, solvedDelta: 0 },
      ]);
    }
  });

  it("does not mutate current rows or the previous array", () => {
    const previous = [row("alice", 4, 1)];
    const current = [row("alice", 1, 2)];
    const diff = diffStandings(previous, current);
    expect(current[0]).not.toHaveProperty("rankDelta");
    expect(diff[0]).not.toBe(current[0]);
    expect(previous[0]?.rank).toBe(4);
  });
});

describe("parseContestListPayload and findContestById", () => {
  it("parses valid contests, skips malformed entries, and dedupes ids", () => {
    const parsed = parseContestListPayload({
      status: "OK",
      result: [
        { id: 1900, name: "Round 1900", startTimeSeconds: 1_700_000_000, durationSeconds: 7_200, phase: "BEFORE" },
        { id: 1900, name: "Duplicate", startTimeSeconds: 1_700_000_000, durationSeconds: 7_200 },
        { id: "bad", name: "Bad id", startTimeSeconds: 1, durationSeconds: 1 },
        { id: 1901, name: "  ", startTimeSeconds: 1, durationSeconds: 1 },
        { id: 1902, name: "No start", durationSeconds: 7_200 },
        { id: 1903, name: "Bad duration", startTimeSeconds: 10, durationSeconds: 0 },
        { id: 1904, name: "Round 1904", startTimeSeconds: 1_700_003_600, durationSeconds: 7_200 },
        null,
      ],
    });
    expect(parsed).toEqual({
      ok: true,
      contests: [
        { id: 1900, name: "Round 1900", startTimeSeconds: 1_700_000_000, durationSeconds: 7_200 },
        { id: 1904, name: "Round 1904", startTimeSeconds: 1_700_003_600, durationSeconds: 7_200 },
      ],
    });
    if (!parsed.ok) return;
    expect(findContestById(parsed.contests, 1904)?.name).toBe("Round 1904");
    expect(findContestById(parsed.contests, 9999)).toBeNull();
    expect(findContestById(parsed.contests, -1)).toBeNull();
  });

  it("maps contest list failures", () => {
    expect(
      parseContestListPayload({ status: "FAILED", comment: "Rate limit exceeded" }),
    ).toMatchObject({ ok: false, code: "rate_limited" });
    expect(parseContestListPayload({ status: "FAILED", comment: "oops" })).toMatchObject({
      ok: false,
      code: "unavailable",
    });
    expect(parseContestListPayload({ status: "OK", result: null })).toMatchObject({
      ok: false,
      code: "unavailable",
    });
    expect(parseContestListPayload("nope")).toMatchObject({ ok: false, code: "unavailable" });
  });
});

describe("fetchContestStandings", () => {
  it("fetches the filtered primary URL with safe request options and caches success", async () => {
    const mock = vi.fn<FetchLike>(async () => jsonResponse(standingsPayload()));
    const result = await fetchContestStandings(1900, ["alice", "bob"], {
      fetchImpl: mock,
      now: () => Date.parse(NOW_ISO),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows.map((row) => row.handle)).toEqual(["bob", "alice"]);
    expect(mock).toHaveBeenCalledTimes(1);

    const [url, init] = mock.mock.calls[0] ?? [];
    expect(url).toBe(buildStandingsRequestUrl(1900, ["alice", "bob"]));
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const headers = init?.headers as Record<string, string>;
    expect(headers.Accept).toBe("application/json");
    expect(headers["User-Agent"]).toContain("ContestRadar/1.0");

    // Second call inside TTL is served from cache.
    const again = await fetchContestStandings(1900, ["BOB", "alice"], {
      fetchImpl: mock,
      now: () => Date.parse(NOW_ISO) + 5_000,
    });
    expect(again).toEqual(result);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("falls back to the bounded full page when the handles query is rejected", async () => {
    const mock = vi.fn(async (url: string) => {
      if (url.includes("handles=")) {
        return jsonResponse({ status: "FAILED", comment: "contest.standings: unsupported parameters" });
      }
      return jsonResponse(standingsPayload());
    });
    const result = await fetchContestStandings(1900, ["alice", "bob"], {
      fetchImpl: mock,
      now: () => Date.parse(NOW_ISO),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rows).toHaveLength(2);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(mock.mock.calls[1]?.[0]).toBe(buildFallbackStandingsRequestUrl(1900));
  });

  it("falls back to public single-param mode when paged queries are rejected", async () => {
    const mock = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      if (parsed.searchParams.has("handles") || parsed.searchParams.has("from")) {
        return jsonResponse({ status: "FAILED", comment: "only one query parameter is allowed" });
      }
      return jsonResponse(standingsPayload());
    });
    const result = await fetchContestStandings(1900, ["bob"], {
      fetchImpl: mock,
      now: () => Date.parse(NOW_ISO),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows.map((row) => row.handle)).toEqual(["bob"]);
    }
    expect(mock).toHaveBeenCalledTimes(3);
    const finalUrl = new URL(String(mock.mock.calls[2]?.[0]));
    expect(Array.from(finalUrl.searchParams.keys())).toEqual(["contestId"]);
  });

  it("does not retry when Codeforces rate limits the request", async () => {
    const httpMock = vi.fn(async () => jsonResponse({ status: "FAILED", comment: "Rate limit exceeded" }, 429));
    const rate = await fetchContestStandings(1900, ["alice"], {
      fetchImpl: httpMock,
      now: () => 0,
    });
    expect(rate).toEqual({
      ok: false,
      code: "rate_limited",
      error: STANDINGS_ERROR_MESSAGES.rate_limited,
    });
    expect(httpMock).toHaveBeenCalledTimes(1);

    const bodyMock = vi.fn(async () =>
      jsonResponse({ status: "FAILED", comment: "Call limit exceeded" }),
    );
    const limited = await fetchContestStandings(1900, ["alice"], {
      fetchImpl: bodyMock,
      now: () => 0,
    });
    expect(limited).toMatchObject({ ok: false, code: "rate_limited" });
    expect(bodyMock).toHaveBeenCalledTimes(1);
  });

  it("maps network errors, non-JSON responses, and HTTP 5xx to unavailable without throwing", async () => {
    const rejectMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      fetchContestStandings(1900, ["alice"], { fetchImpl: rejectMock, now: () => 0 }),
    ).resolves.toEqual({
      ok: false,
      code: "unavailable",
      error: STANDINGS_ERROR_MESSAGES.unavailable,
    });
    expect(rejectMock).toHaveBeenCalledTimes(1);

    const htmlMock = vi.fn(async () => new Response("<html>cloudflare</html>", { status: 200 }));
    await expect(
      fetchContestStandings(1900, ["alice"], { fetchImpl: htmlMock, now: () => 0 }),
    ).resolves.toMatchObject({ ok: false, code: "unavailable" });

    const serverErrorMock = vi.fn(async () => new Response("boom", { status: 500 }));
    await expect(
      fetchContestStandings(1900, ["alice"], { fetchImpl: serverErrorMock, now: () => 0 }),
    ).resolves.toMatchObject({ ok: false, code: "unavailable" });
    expect(serverErrorMock).toHaveBeenCalledTimes(1);
  });

  it("aborts hung requests after the configured timeout", async () => {
    let aborted = false;
    const hangingMock = vi.fn<FetchLike>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    const result = await fetchContestStandings(1900, ["alice"], {
      fetchImpl: hangingMock,
      now: () => 0,
      timeoutMs: 5,
    });
    expect(result).toMatchObject({ ok: false, code: "unavailable" });
    expect(aborted).toBe(true);
  });

  it("does not call fetch for invalid contest ids or empty handle lists", async () => {
    const mock = vi.fn(async () => jsonResponse(standingsPayload()));
    for (const contestId of [0, -1, 12.5, Number.NaN]) {
      await expect(
        fetchContestStandings(contestId, ["alice"], { fetchImpl: mock }),
      ).resolves.toMatchObject({ ok: false, code: "invalid" });
    }
    await expect(
      fetchContestStandings(1900, ["bad handle", ""], { fetchImpl: mock }),
    ).resolves.toEqual({
      ok: false,
      code: "invalid",
      error: "No valid Codeforces handles were provided.",
    });
    expect(mock).not.toHaveBeenCalled();
  });

  it("returns invalid when every fallback reports the contest is missing", async () => {
    const mock = vi.fn(async () =>
      jsonResponse({ status: "FAILED", comment: "contestId: Contest with id 1 not found" }),
    );
    const result = await fetchContestStandings(1, ["alice"], {
      fetchImpl: mock,
      now: () => 0,
    });
    expect(result).toEqual({
      ok: false,
      code: "invalid",
      error: STANDINGS_ERROR_MESSAGES.invalid,
    });
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("stops after fallback transport failures and returns unavailable", async () => {
    let calls = 0;
    const mock = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ status: "FAILED", comment: "unsupported handles parameter" });
      }
      throw new TypeError("network down");
    });
    const result = await fetchContestStandings(1900, ["alice"], {
      fetchImpl: mock,
      now: () => 0,
    });
    expect(result).toMatchObject({ ok: false, code: "unavailable" });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("expires cache entries after the TTL and keys by contest and sorted handles", async () => {
    let now = 1_000_000;
    const mock = vi.fn(async () => jsonResponse(standingsPayload()));
    const options = { fetchImpl: mock, now: () => now };

    await fetchContestStandings(1900, ["alice"], options);
    now += 9_999;
    await fetchContestStandings(1900, ["ALICE"], options);
    expect(mock).toHaveBeenCalledTimes(1);

    now += 1;
    await fetchContestStandings(1900, ["alice"], options);
    expect(mock).toHaveBeenCalledTimes(2);

    await fetchContestStandings(1901, ["alice"], options);
    await fetchContestStandings(1900, ["alice", "bob"], options);
    expect(mock).toHaveBeenCalledTimes(4);
  });

  it("respects custom cache TTLs (longer for ended contests)", async () => {
    let now = 1_000_000;
    const mock = vi.fn(async () => jsonResponse(standingsPayload()));
    await fetchContestStandings(1900, ["alice"], {
      fetchImpl: mock,
      now: () => now,
      cacheTtlMs: 300_000,
    });
    now += 120_000;
    await fetchContestStandings(1900, ["alice"], {
      fetchImpl: mock,
      now: () => now,
      cacheTtlMs: 300_000,
    });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("caps the cache at 50 entries and evicts the oldest", async () => {
    const mock = vi.fn(async () => jsonResponse(standingsPayload()));
    const options = { fetchImpl: mock, now: () => 5_000 };
    for (let i = 0; i < 51; i += 1) {
      await fetchContestStandings(1900 + i, ["alice"], options);
    }
    expect(getStandingsCacheSize()).toBe(CF_STANDINGS_CACHE_MAX_ENTRIES);
    expect(mock).toHaveBeenCalledTimes(51);

    // The first key was evicted, so it fetches again.
    await fetchContestStandings(1900, ["alice"], options);
    expect(mock).toHaveBeenCalledTimes(52);
    expect(getStandingsCacheSize()).toBe(50);
  });

  it("dedupes concurrent in-flight requests for the same key", async () => {
    let release!: (response: Response) => void;
    const mock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const options = { fetchImpl: mock, now: () => 0, cacheTtlMs: 0 };
    const first = fetchContestStandings(1900, ["alice", "bob"], options);
    const second = fetchContestStandings(1900, ["bob", "alice"], options);
    await Promise.resolve();
    expect(mock).toHaveBeenCalledTimes(1);
    release(jsonResponse(standingsPayload()));
    const [a, b] = await Promise.all([first, second]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures and allows retries", async () => {
    const mock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(jsonResponse(standingsPayload()));
    const options = { fetchImpl: mock, now: () => 0 };
    const first = await fetchContestStandings(1900, ["alice"], options);
    expect(first).toMatchObject({ ok: false, code: "unavailable" });
    const second = await fetchContestStandings(1900, ["alice"], options);
    expect(second.ok).toBe(true);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("accepts a fetch function directly as the third argument", async () => {
    const mock = vi.fn(async () => jsonResponse(standingsPayload()));
    const result = await fetchContestStandings(1900, ["alice"], mock);
    expect(result).toMatchObject({ ok: true });
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

describe("fetchCodeforcesContestInfo", () => {
  const catalogPayload = {
    status: "OK",
    result: [
      {
        id: 1900,
        name: "Codeforces Round 1900 (Div. 2)",
        type: "CF",
        phase: "BEFORE",
        startTimeSeconds: 1_700_000_000,
        durationSeconds: 7_200,
      },
      {
        id: 1901,
        name: "Educational Round 200",
        type: "ICPC",
        phase: "FINISHED",
        startTimeSeconds: 1_690_000_000,
        durationSeconds: 7_200,
      },
    ],
  };

  it("resolves a contest from contest.list with safe options and caches the catalog", async () => {
    let now = 10_000;
    const mock = vi.fn<FetchLike>(async () => jsonResponse(catalogPayload));
    const result = await fetchCodeforcesContestInfo(1901, {
      fetchImpl: mock,
      now: () => now,
    });
    expect(result).toEqual({
      ok: true,
      contest: {
        id: 1901,
        name: "Educational Round 200",
        startTimeSeconds: 1_690_000_000,
        durationSeconds: 7_200,
      },
    });
    expect(mock).toHaveBeenCalledTimes(1);
    const [url, init] = mock.mock.calls[0] ?? [];
    expect(url).toBe("https://codeforces.com/api/contest.list?gym=false");
    expect(init?.redirect).toBe("error");
    expect((init?.headers as Record<string, string>)["User-Agent"]).toContain(
      "ContestRadar/1.0",
    );
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    // Cached catalog serves other ids and misses for 10 minutes.
    now += 5 * 60_000;
    const second = await fetchCodeforcesContestInfo(1900, { fetchImpl: mock, now: () => now });
    expect(second.ok).toBe(true);
    const missing = await fetchCodeforcesContestInfo(9999, { fetchImpl: mock, now: () => now });
    expect(missing).toEqual({
      ok: false,
      code: "not_found",
      error: CONTEST_LOOKUP_ERROR_MESSAGES.not_found,
    });
    expect(mock).toHaveBeenCalledTimes(1);

    now += 5 * 60_000;
    await fetchCodeforcesContestInfo(1900, { fetchImpl: mock, now: () => now });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("returns not_found for invalid ids without fetching", async () => {
    const mock = vi.fn(async () => jsonResponse(catalogPayload));
    for (const id of [0, -3, 1.5, Number.NaN, 3_000_000_000]) {
      await expect(
        fetchCodeforcesContestInfo(id, { fetchImpl: mock, now: () => 0 }),
      ).resolves.toMatchObject({ ok: false, code: "not_found" });
    }
    expect(mock).not.toHaveBeenCalled();
  });

  it("maps rate limits, network failures, and malformed catalogs to friendly errors", async () => {
    const rateMock = vi.fn(async () => jsonResponse({ status: "FAILED", comment: "Rate limit exceeded" }));
    await expect(
      fetchCodeforcesContestInfo(1900, { fetchImpl: rateMock, now: () => 0 }),
    ).resolves.toMatchObject({ ok: false, code: "rate_limited" });

    resetStandingsCache();
    const rejectMock = vi.fn(async () => {
      throw new TypeError("offline");
    });
    await expect(
      fetchCodeforcesContestInfo(1900, { fetchImpl: rejectMock, now: () => 0 }),
    ).resolves.toMatchObject({ ok: false, code: "unavailable" });

    resetStandingsCache();
    const malformedMock = vi.fn(async () => jsonResponse({ status: "OK", result: "nope" }));
    await expect(
      fetchCodeforcesContestInfo(1900, { fetchImpl: malformedMock, now: () => 0 }),
    ).resolves.toMatchObject({ ok: false, code: "unavailable" });
  });

  it("dedupes concurrent catalog lookups", async () => {
    let release!: (response: Response) => void;
    const mock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const first = fetchCodeforcesContestInfo(1900, { fetchImpl: mock, now: () => 0 });
    const second = fetchCodeforcesContestInfo(1901, { fetchImpl: mock, now: () => 0 });
    await Promise.resolve();
    expect(mock).toHaveBeenCalledTimes(1);
    release(jsonResponse(catalogPayload));
    const [a, b] = await Promise.all([first, second]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(mock).toHaveBeenCalledTimes(1);
  });
});
