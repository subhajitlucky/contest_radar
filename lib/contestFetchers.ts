import {
  getFallbackData,
  parseAtCoderHtml,
  transformAtCoderJson,
  transformCodeChef,
  transformCodeforces,
  transformHackerRank,
  transformLeetCode,
  transformPastCodeforces,
  type Contest,
  type PlatformKey,
} from "./contestService";
import {
  atcoderContestsResponseSchema,
  codechefResponseSchema,
  codeforcesResponseSchema,
  hackerrankResponseSchema,
  leetcodeResponseSchema,
  parseUpstreamPayload,
} from "./contestSchemas";
import { fetchWithRetry } from "./fetchWithRetry";

export async function fetchCodeforces(now = new Date()): Promise<Contest[]> {
  const response = await fetchWithRetry("https://codeforces.com/api/contest.list?gym=false", {
    next: { revalidate: 300 },
    headers: { "User-Agent": "ContestRadar/1.0" },
  });

  if (!response.ok) {
    throw new Error(`Codeforces HTTP ${response.status}`);
  }

  const data = parseUpstreamPayload(
    "Codeforces",
    codeforcesResponseSchema,
    await response.json()
  );
  if (data.status !== "OK") {
    throw new Error(`Codeforces API error: ${data.comment || "unknown"}`);
  }

  return data.result
    .map((contest) => transformCodeforces(contest, now))
    .filter((contest): contest is Contest => contest !== null);
}

export async function fetchLeetCode(now = new Date()): Promise<Contest[]> {
  const response = await fetchWithRetry("https://leetcode.com/graphql", {
    method: "POST",
    next: { revalidate: 300 },
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "ContestRadar/1.0",
    },
    body: JSON.stringify({
      query: "query { upcomingContests { title titleSlug startTime duration } }",
    }),
  });

  if (!response.ok) {
    throw new Error(`LeetCode HTTP ${response.status}`);
  }

  const payload = parseUpstreamPayload(
    "LeetCode",
    leetcodeResponseSchema,
    await response.json()
  );

  return transformLeetCode(payload, now);
}

export async function fetchCodeChef(now = new Date()): Promise<Contest[]> {
  const response = await fetchWithRetry(
    "https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&limit=30",
    {
      next: { revalidate: 300 },
      headers: { "User-Agent": "ContestRadar/1.0" },
    }
  );

  if (!response.ok) {
    throw new Error(`CodeChef HTTP ${response.status}`);
  }

  const payload = parseUpstreamPayload(
    "CodeChef",
    codechefResponseSchema,
    await response.json()
  );

  return transformCodeChef(payload, now);
}

export async function fetchAtCoderJson(now = new Date()): Promise<Contest[]> {
  const response = await fetchWithRetry("https://kenkoooo.com/atcoder/resources/contests.json", {
    next: { revalidate: 3600 },
    headers: { "User-Agent": "ContestRadar/1.0" },
  });

  if (!response.ok) {
    throw new Error(`AtCoder HTTP ${response.status}`);
  }

  const contests = parseUpstreamPayload(
    "AtCoder",
    atcoderContestsResponseSchema,
    await response.json()
  );

  return transformAtCoderJson(contests, now);
}

export async function fetchAtCoderHtml(now = new Date()): Promise<Contest[]> {
  const response = await fetchWithRetry("https://atcoder.jp/contests/", {
    next: { revalidate: 1800 },
    headers: { "User-Agent": "ContestRadar/1.0" },
  });

  if (!response.ok) {
    throw new Error(`AtCoder HTML HTTP ${response.status}`);
  }

  const html = await response.text();
  return parseAtCoderHtml(html, now);
}

export async function fetchAtCoder(now = new Date()): Promise<Contest[]> {
  const jsonContests = await fetchAtCoderJson(now);
  if (jsonContests.length > 0) return jsonContests;

  return fetchAtCoderHtml(now);
}

export async function fetchHackerRank(now = new Date()): Promise<Contest[]> {
  const response = await fetchWithRetry(
    "https://www.hackerrank.com/rest/contests/upcoming?limit=25&offset=0",
    {
      next: { revalidate: 300 },
      headers: { "User-Agent": "ContestRadar/1.0" },
    }
  );

  if (!response.ok) {
    throw new Error(`HackerRank HTTP ${response.status}`);
  }

  const payload = parseUpstreamPayload(
    "HackerRank",
    hackerrankResponseSchema,
    await response.json()
  );

  return transformHackerRank(payload, now);
}

export const CONTEST_ADAPTERS: Array<{ key: PlatformKey; run: () => Promise<Contest[]> }> = [
  { key: "codeforces", run: fetchCodeforces },
  { key: "leetcode", run: fetchLeetCode },
  { key: "codechef", run: fetchCodeChef },
  { key: "atcoder", run: fetchAtCoder },
  { key: "hackerrank", run: fetchHackerRank },
];

export async function getLiveContests(): Promise<Contest[]> {
  const results = await Promise.allSettled(CONTEST_ADAPTERS.map((adapter) => adapter.run()));
  const contests = results.flatMap((result, index) => {
    if (result.status === "fulfilled") return result.value;
    console.error(`[ContestService] ${CONTEST_ADAPTERS[index].key} adapter failed:`, result.reason);
    return [];
  });

  if (contests.length === 0) {
    return getFallbackData();
  }

  const seen = new Set<string>();
  const deduped = contests.filter((contest) => {
    const key = `${contest.platformKey}:${contest.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return deduped.sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );
}

export async function getGymContests(): Promise<Contest[]> {
  try {
    const response = await fetchWithRetry("https://codeforces.com/api/contest.list?gym=true", {
      next: { revalidate: 3600 },
      headers: { "User-Agent": "ContestRadar/1.0" },
    });

    const data = parseUpstreamPayload(
      "Codeforces",
      codeforcesResponseSchema,
      await response.json()
    );
    if (data.status !== "OK") throw new Error("Codeforces gym API error");

    return data.result
      .map((contest) => transformCodeforces(contest))
      .filter((contest): contest is Contest => contest !== null)
      .slice(0, 10);
  } catch (error) {
    console.error("[Gym] Unable to fetch gym contests:", error);
    return [];
  }
}

export async function getPastContests(limit = 30): Promise<Contest[]> {
  try {
    const response = await fetchWithRetry("https://codeforces.com/api/contest.list?gym=false", {
      next: { revalidate: 3600 },
      headers: { "User-Agent": "ContestRadar/1.0" },
    });

    if (!response.ok) throw new Error(`Codeforces HTTP ${response.status}`);
    const data = parseUpstreamPayload(
      "Codeforces",
      codeforcesResponseSchema,
      await response.json()
    );
    if (data.status !== "OK") throw new Error("Codeforces API error");

    return data.result
      .filter(
        (contest) =>
          contest.phase === "FINISHED" &&
          Boolean(contest.startTimeSeconds) &&
          contest.durationSeconds > 0
      )
      .sort((a, b) => (b.startTimeSeconds ?? 0) - (a.startTimeSeconds ?? 0))
      .slice(0, limit)
      .map(transformPastCodeforces);
  } catch (error) {
    console.error("[PastContests] failed:", error);
    return [];
  }
}
