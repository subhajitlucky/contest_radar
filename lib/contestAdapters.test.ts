import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import atcoderFixture from "./__fixtures__/atcoder.json";
import codechefFixture from "./__fixtures__/codechef.json";
import codeforcesFixture from "./__fixtures__/codeforces.json";
import hackerrankFixture from "./__fixtures__/hackerrank.json";
import leetcodeFixture from "./__fixtures__/leetcode.json";
import {
  atcoderContestsResponseSchema,
  codechefResponseSchema,
  codeforcesResponseSchema,
  hackerrankResponseSchema,
  leetcodeResponseSchema,
  parseUpstreamPayload,
} from "./contestSchemas";
import {
  decodeHtml,
  parseAtCoderHtml,
  transformAtCoderJson,
  transformCodeChef,
  transformCodeforces,
  transformHackerRank,
  transformLeetCode,
  type Contest,
} from "./contestService";
import {
  fetchAtCoder,
  fetchAtCoderHtml,
  fetchCodeChef,
  fetchCodeforces,
  fetchHackerRank,
  fetchLeetCode,
  getLiveContests,
} from "./contestFetchers";

const NOW = new Date("2026-06-15T12:00:00.000Z");
const atcoderHtmlFixture = readFileSync(
  new URL("./__fixtures__/atcoder.html", import.meta.url),
  "utf8",
);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html" },
  });
}

function stubFetch(handler: (url: string) => Response): ReturnType<typeof vi.fn> {
  const mock = vi.fn(async (input: Parameters<typeof fetch>[0]) => handler(String(input)));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("upstream payload schemas", () => {
  it("accepts all recorded fixtures", () => {
    expect(codeforcesResponseSchema.safeParse(codeforcesFixture).success).toBe(true);
    expect(leetcodeResponseSchema.safeParse(leetcodeFixture).success).toBe(true);
    expect(codechefResponseSchema.safeParse(codechefFixture).success).toBe(true);
    expect(atcoderContestsResponseSchema.safeParse(atcoderFixture).success).toBe(true);
    expect(hackerrankResponseSchema.safeParse(hackerrankFixture).success).toBe(true);
  });

  it("rejects malformed payloads for every platform", () => {
    expect(codeforcesResponseSchema.safeParse({ status: "OK" }).success).toBe(false);
    expect(
      codeforcesResponseSchema.safeParse({
        status: "OK",
        result: [{ ...codeforcesFixture.result[1], id: "2001" }],
      }).success,
    ).toBe(false);
    expect(codeforcesResponseSchema.safeParse({ status: "OK", result: "nope" }).success).toBe(false);

    expect(leetcodeResponseSchema.safeParse({ data: {} }).success).toBe(false);
    expect(
      leetcodeResponseSchema.safeParse({
        data: { upcomingContests: [{ ...leetcodeFixture.data.upcomingContests[0], startTime: "soon" }] },
      }).success,
    ).toBe(false);
    expect(leetcodeResponseSchema.safeParse({ errors: [{ message: "boom" }] }).success).toBe(false);

    expect(codechefResponseSchema.safeParse({ future_contests: [] }).success).toBe(false);
    expect(
      codechefResponseSchema.safeParse({
        present_contests: [{ ...codechefFixture.present_contests[0], contest_name: 7 }],
        future_contests: [],
      }).success,
    ).toBe(false);

    expect(atcoderContestsResponseSchema.safeParse({ contests: [] }).success).toBe(false);
    expect(
      atcoderContestsResponseSchema.safeParse([
        { ...atcoderFixture[0], duration_second: "6000" },
      ]).success,
    ).toBe(false);

    expect(hackerrankResponseSchema.safeParse({ results: [] }).success).toBe(false);
    expect(
      hackerrankResponseSchema.safeParse({
        models: [{ ...hackerrankFixture.models[0], ended: "no" }],
      }).success,
    ).toBe(false);
  });

  it("throws a descriptive error naming the platform and field path", () => {
    expect(() =>
      parseUpstreamPayload("Codeforces", codeforcesResponseSchema, {
        status: "OK",
        result: [{ ...codeforcesFixture.result[1], id: "bad-id" }],
      }),
    ).toThrow(/Codeforces API payload invalid: result\.0\.id/);
  });

  it("accepts a Codeforces FAILED envelope so the fetcher can report the API error", () => {
    const parsed = codeforcesResponseSchema.safeParse({
      status: "FAILED",
      comment: "Call limit exceeded",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("Codeforces adapter", () => {
  it("normalizes fixtures, filters ended/unscheduled contests, and preserves request details", async () => {
    const fetchMock = stubFetch(() => jsonResponse(codeforcesFixture));

    const contests = await fetchCodeforces(NOW);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://codeforces.com/api/contest.list?gym=false",
    );
    expect(fetchMock.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        headers: { "User-Agent": "ContestRadar/1.0" },
        next: { revalidate: 300 },
      }),
    );
    expect(contests).toEqual([
      {
        id: 2001,
        name: "Codeforces Round 1000 (Div. 2)",
        platform: "Codeforces",
        platformKey: "codeforces",
        startTime: "2026-06-16T12:00:00.000Z",
        endTime: "2026-06-16T14:00:00.000Z",
        duration: 120,
        type: "Div. 2",
        difficulty: "Medium-Hard",
        participants: 8000,
        description: "Intermediate level contest",
        url: "https://codeforces.com/contest/2001",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
      {
        id: 2002,
        name: "Educational Codeforces Round 200",
        platform: "Codeforces",
        platformKey: "codeforces",
        startTime: "2026-06-15T11:00:00.000Z",
        endTime: "2026-06-15T12:30:00.000Z",
        duration: 90,
        type: "Educational",
        difficulty: "Medium",
        participants: 18000,
        description: "Focuses on educational problems and techniques",
        url: "https://codeforces.com/contest/2002",
        phase: "CODING",
        isRegistrationOpen: false,
      },
    ]);
  });

  it("returns null for contests without a start time or already finished", () => {
    expect(transformCodeforces(codeforcesFixture.result[3], NOW)).toBeNull();
    expect(transformCodeforces(codeforcesFixture.result[0], NOW)).toBeNull();
  });

  it("reports non-OK API envelopes with the existing error message", async () => {
    stubFetch(() => jsonResponse({ status: "FAILED", comment: "Call limit exceeded" }));

    await expect(fetchCodeforces(NOW)).rejects.toThrow(
      "Codeforces API error: Call limit exceeded",
    );
  });

  it("rejects malformed payloads with a descriptive error", async () => {
    stubFetch(() => jsonResponse({ status: "OK", result: [{ id: "oops" }] }));

    await expect(fetchCodeforces(NOW)).rejects.toThrow(/Codeforces API payload invalid/);
  });
});

describe("LeetCode adapter", () => {
  it("normalizes fixtures, filters ended/unusable entries, and preserves GraphQL request", async () => {
    const fetchMock = stubFetch(() => jsonResponse(leetcodeFixture));

    const contests = await fetchLeetCode(NOW);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://leetcode.com/graphql");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      query: "query { upcomingContests { title titleSlug startTime duration } }",
    });
    expect(contests).toEqual([
      {
        id: "weekly-contest-450",
        name: "Weekly Contest 450",
        platform: "LeetCode",
        platformKey: "leetcode",
        startTime: "2026-06-17T12:00:00.000Z",
        endTime: "2026-06-17T13:30:00.000Z",
        duration: 90,
        type: "Weekly",
        description: "LeetCode rated contest",
        url: "https://leetcode.com/contest/weekly-contest-450/",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
      {
        id: "biweekly-contest-180",
        name: "Biweekly Contest 180",
        platform: "LeetCode",
        platformKey: "leetcode",
        startTime: "2026-06-15T11:30:00.000Z",
        endTime: "2026-06-15T13:30:00.000Z",
        duration: 120,
        type: "Biweekly",
        description: "LeetCode rated contest",
        url: "https://leetcode.com/contest/biweekly-contest-180/",
        phase: "CODING",
        isRegistrationOpen: false,
      },
    ]);
  });

  it("supports direct transform from a recorded payload", () => {
    expect(transformLeetCode(leetcodeFixture, NOW).map((contest) => contest.id)).toEqual([
      "weekly-contest-450",
      "biweekly-contest-180",
    ]);
  });

  it("rejects GraphQL errors and malformed payloads", async () => {
    stubFetch(() => jsonResponse({ errors: [{ message: "rate limited" }] }));
    await expect(fetchLeetCode(NOW)).rejects.toThrow(/LeetCode API payload invalid/);

    stubFetch(() =>
      jsonResponse({ data: { upcomingContests: [{ title: "Broken", titleSlug: 1 }] } }),
    );
    await expect(fetchLeetCode(NOW)).rejects.toThrow(/LeetCode API payload invalid/);
  });
});

describe("CodeChef adapter", () => {
  it("normalizes present and future contests, filtering ended and undated entries", async () => {
    const fetchMock = stubFetch(() => jsonResponse(codechefFixture));

    const contests = await fetchCodeChef(NOW);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&limit=30",
    );
    expect(contests).toEqual([
      {
        id: "START200",
        name: "Starters 200",
        platform: "CodeChef",
        platformKey: "codechef",
        startTime: "2026-06-15T11:00:00.000Z",
        endTime: "2026-06-15T13:00:00.000Z",
        duration: 120,
        type: "Starters",
        description: "CodeChef contest",
        url: "https://www.codechef.com/contests",
        phase: "CODING",
        isRegistrationOpen: false,
      },
      {
        id: "JUNE26",
        name: "June Challenge 2026",
        platform: "CodeChef",
        platformKey: "codechef",
        startTime: "2026-06-16T12:00:00.000Z",
        endTime: "2026-06-16T15:00:00.000Z",
        duration: 180,
        type: "Contest",
        description: "CodeChef contest",
        url: "https://www.codechef.com/contests",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
      {
        id: "COOK26",
        name: "Cook-Off 200",
        platform: "CodeChef",
        platformKey: "codechef",
        startTime: "2026-06-17T12:00:00.000Z",
        endTime: "2026-06-17T14:30:00.000Z",
        duration: 150,
        type: "Contest",
        description: "CodeChef contest",
        url: "https://www.codechef.com/contests",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
    ]);
  });

  it("supports direct transform from a recorded payload", () => {
    expect(transformCodeChef(codechefFixture, NOW).map((contest) => contest.id)).toEqual([
      "START200",
      "JUNE26",
      "COOK26",
    ]);
  });

  it("rejects malformed list payloads", async () => {
    stubFetch(() => jsonResponse({ present_contests: {}, future_contests: [] }));
    await expect(fetchCodeChef(NOW)).rejects.toThrow(/CodeChef API payload invalid/);
  });
});

describe("AtCoder adapter", () => {
  it("normalizes kenkoooo JSON fixtures and applies duration/prefix/title filters", async () => {
    const fetchMock = stubFetch(() => jsonResponse(atcoderFixture));

    const contests = await fetchAtCoder(NOW);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://kenkoooo.com/atcoder/resources/contests.json",
    );
    expect(contests).toEqual([
      {
        id: "abc400",
        name: "AtCoder Beginner Contest 400",
        platform: "AtCoder",
        platformKey: "atcoder",
        startTime: "2026-06-15T11:30:00.000Z",
        endTime: "2026-06-15T13:10:00.000Z",
        duration: 100,
        type: "ABC",
        description: "AtCoder contest",
        url: "https://atcoder.jp/contests/abc400",
        phase: "CODING",
        isRegistrationOpen: false,
      },
      {
        id: "arc200",
        name: "AtCoder Regular Contest 200",
        platform: "AtCoder",
        platformKey: "atcoder",
        startTime: "2026-06-16T12:00:00.000Z",
        endTime: "2026-06-16T14:00:00.000Z",
        duration: 120,
        type: "ARC",
        description: "AtCoder contest",
        url: "https://atcoder.jp/contests/arc200",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
      {
        id: "ahc050",
        name: "AtCoder Heuristic Contest 050",
        platform: "AtCoder",
        platformKey: "atcoder",
        startTime: "2026-06-16T12:00:00.000Z",
        endTime: "2026-06-16T16:00:00.000Z",
        duration: 240,
        type: "AHC",
        description: "AtCoder contest",
        url: "https://atcoder.jp/contests/ahc050",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
    ]);
  });

  it("supports direct JSON transform from a recorded payload", () => {
    expect(transformAtCoderJson(atcoderFixture, NOW).map((contest) => contest.id)).toEqual([
      "abc400",
      "arc200",
      "ahc050",
    ]);
  });

  it("rejects malformed JSON payloads", async () => {
    stubFetch(() => jsonResponse({ contests: [] }));
    await expect(fetchAtCoder(NOW)).rejects.toThrow(/AtCoder API payload invalid/);
  });

  it("parses fixture HTML with timezone dates, entity decoding, dedup, and filtering", () => {
    expect(decodeHtml("A &amp; B &#039;C&#039; &quot;D&quot; &lt;E&gt;")).toBe(
      `A & B 'C' "D" <E>`,
    );

    const contests = parseAtCoderHtml(atcoderHtmlFixture, NOW);

    expect(contests).toEqual([
      {
        id: "abc401",
        name: "AtCoder Beginner Contest 401",
        platform: "AtCoder",
        platformKey: "atcoder",
        startTime: "2026-06-16T12:00:00.000Z",
        endTime: "2026-06-16T13:40:00.000Z",
        duration: 100,
        type: "ABC",
        description: "AtCoder contest",
        url: "https://atcoder.jp/contests/abc401",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
      {
        id: "arc201",
        name: `AtCoder Regular Contest & "Special" 'Test' <201>`,
        platform: "AtCoder",
        platformKey: "atcoder",
        startTime: "2026-06-15T11:00:00.000Z",
        endTime: "2026-06-15T13:00:00.000Z",
        duration: 120,
        type: "ARC",
        description: "AtCoder contest",
        url: "https://atcoder.jp/contests/arc201",
        phase: "CODING",
        isRegistrationOpen: false,
      },
      {
        id: "ahc050",
        name: "AtCoder Heuristic Contest 050",
        platform: "AtCoder",
        platformKey: "atcoder",
        startTime: "2026-06-17T12:00:00.000Z",
        endTime: "2026-06-17T16:00:00.000Z",
        duration: 240,
        type: "AHC",
        description: "AtCoder contest",
        url: "https://atcoder.jp/contests/ahc050",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
    ]);
  });

  it("exposes the HTML fetcher and falls back to HTML when JSON yields no contests", async () => {
    const htmlFetch = stubFetch(() => htmlResponse(atcoderHtmlFixture));
    const htmlContests = await fetchAtCoderHtml(NOW);
    expect(htmlFetch).toHaveBeenCalledTimes(1);
    expect(String(htmlFetch.mock.calls[0][0])).toBe("https://atcoder.jp/contests/");
    expect(htmlContests.map((contest) => contest.id)).toEqual(["abc401", "arc201", "ahc050"]);

    const fallbackFetch = stubFetch((url) => {
      if (url === "https://kenkoooo.com/atcoder/resources/contests.json") {
        return jsonResponse([]);
      }
      if (url === "https://atcoder.jp/contests/") {
        return htmlResponse(atcoderHtmlFixture);
      }
      return jsonResponse({}, 404);
    });
    const fallbackContests = await fetchAtCoder(NOW);
    expect(fallbackFetch).toHaveBeenCalledTimes(2);
    expect(fallbackContests.map((contest) => contest.id)).toEqual([
      "abc401",
      "arc201",
      "ahc050",
    ]);
  });

  it("does not call the HTML fallback when JSON returns active contests", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "https://kenkoooo.com/atcoder/resources/contests.json") {
        return jsonResponse(atcoderFixture);
      }
      return htmlResponse(atcoderHtmlFixture);
    });

    const contests = await fetchAtCoder(NOW);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(contests.map((contest) => contest.id)).toEqual(["abc400", "arc200", "ahc050"]);
  });
});

describe("HackerRank adapter", () => {
  it("normalizes fixture models and filters ended, past-window, and zero-time entries", async () => {
    const fetchMock = stubFetch(() => jsonResponse(hackerrankFixture));

    const contests = await fetchHackerRank(NOW);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://www.hackerrank.com/rest/contests/upcoming?limit=25&offset=0",
    );
    expect(contests).toEqual([
      {
        id: 101,
        name: "HackerRank Weekly Challenge",
        platform: "HackerRank",
        platformKey: "hackerrank",
        startTime: "2026-06-16T12:00:00.000Z",
        endTime: "2026-06-16T14:00:00.000Z",
        duration: 120,
        type: "Rated",
        description: "HackerRank contest",
        url: "https://www.hackerrank.com/contests/weekly-challenge-101",
        phase: "BEFORE",
        isRegistrationOpen: true,
      },
      {
        id: 102,
        name: "HackerRank Live Sprint",
        platform: "HackerRank",
        platformKey: "hackerrank",
        startTime: "2026-06-15T11:00:00.000Z",
        endTime: "2026-06-15T13:00:00.000Z",
        duration: 120,
        type: "Contest",
        description: "HackerRank contest",
        url: "https://www.hackerrank.com/contests/live-sprint-102",
        phase: "CODING",
        isRegistrationOpen: false,
      },
    ]);
  });

  it("supports direct transform from a recorded payload", () => {
    expect(transformHackerRank(hackerrankFixture, NOW).map((contest) => contest.id)).toEqual([
      101, 102,
    ]);
  });

  it("rejects malformed models payloads", async () => {
    stubFetch(() => jsonResponse({ models: [{ id: 1, name: "Missing fields" }] }));
    await expect(fetchHackerRank(NOW)).rejects.toThrow(/HackerRank API payload invalid/);
  });
});

describe("getLiveContests adapter isolation, dedup, sorting, and fallback", () => {
  function relativeContestPayload(nowMs: number) {
    const base = Math.floor(nowMs / 1000);
    return {
      status: "OK",
      result: [
        {
          id: 1,
          name: "Codeforces Round 900 (Div. 3)",
          type: "CF",
          phase: "BEFORE",
          frozen: false,
          durationSeconds: 7200,
          startTimeSeconds: base + 7200,
        },
        {
          id: 2,
          name: "Codeforces Round 901 (Div. 2)",
          type: "CF",
          phase: "BEFORE",
          frozen: false,
          durationSeconds: 7200,
          startTimeSeconds: base + 3600,
        },
        {
          id: 1,
          name: "Codeforces Round 900 (Div. 3) duplicate",
          type: "CF",
          phase: "BEFORE",
          frozen: false,
          durationSeconds: 7200,
          startTimeSeconds: base + 7200,
        },
      ],
    };
  }

  it("isolates invalid adapters, dedups by platform+id, sorts by start time, and logs failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const nowMs = Date.now();
    stubFetch((url) => {
      if (url.startsWith("https://codeforces.com/")) {
        return jsonResponse(relativeContestPayload(nowMs));
      }
      if (url === "https://leetcode.com/graphql") {
        return jsonResponse({ errors: [{ message: "upstream down" }] });
      }
      if (url.startsWith("https://www.codechef.com/")) {
        return jsonResponse({ present_contests: [], future_contests: [] });
      }
      if (url.startsWith("https://kenkoooo.com/")) {
        return jsonResponse({ not: "an array" });
      }
      if (url.startsWith("https://www.hackerrank.com/")) {
        return jsonResponse({ models: [] });
      }
      return jsonResponse({}, 404);
    });

    const contests: Contest[] = await getLiveContests();

    expect(contests.map((contest) => `${contest.platformKey}:${contest.id}`)).toEqual([
      "codeforces:2",
      "codeforces:1",
    ]);
    expect(contests[0].name).toBe("Codeforces Round 901 (Div. 2)");
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("leetcode adapter failed"),
      expect.any(Error),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("atcoder adapter failed"),
      expect.any(Error),
    );
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("returns the fallback schedule when every adapter fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    stubFetch(() => jsonResponse({ invalid: true }));

    const contests = await getLiveContests();

    expect(contests).toHaveLength(3);
    expect(contests.map((contest) => contest.id)).toEqual([
      "fallback_1",
      "fallback_2",
      "fallback_3",
    ]);
    expect(contests.every((contest) => contest.platformKey === "codeforces")).toBe(true);
    expect(contests.every((contest) => contest.phase === "BEFORE")).toBe(true);
    expect(contests.every((contest) => contest.isRegistrationOpen)).toBe(true);
    expect(errorSpy).toHaveBeenCalledTimes(5);
  });
});
