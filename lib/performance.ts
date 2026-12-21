/**
 * Multi-platform rating & performance tracker.
 *
 * Pure helpers (metadata, validation, query/share state, adapter parsers,
 * adapters with injectable fetch, and deterministic insights) shared by the
 * public page, profile section, and API routes. No database or Node-only
 * imports belong in this module.
 */

export const PERFORMANCE_PLATFORMS = [
  "codeforces",
  "atcoder",
  "leetcode",
  "codechef",
  "hackerrank",
] as const;

export type PerformancePlatform = (typeof PERFORMANCE_PLATFORMS)[number];

export const MAX_PERFORMANCE_HANDLES = 5;
export const PERFORMANCE_CACHE_TTL_MS = 60 * 60 * 1000;
export const PERFORMANCE_ADAPTER_TIMEOUT_MS = 9000;
export const PERFORMANCE_USER_AGENT = "ContestRadar/1.0";
export const RECENT_PERFORMANCE_STORAGE_KEY =
  "contestradar:performance:recent:v1";
export const RECENT_PERFORMANCE_LIMIT = 6;
export const HANDLES_UPDATED_EVENT = "contestradar:handles-updated";

export interface PlatformCapabilities {
  ratingHistory: boolean;
  tags: boolean;
}

export interface PlatformMeta {
  key: PerformancePlatform;
  label: string;
  shortLabel: string;
  color: string;
  handlePattern: RegExp;
  handleHint: string;
  placeholder: string;
  profileUrl: (handle: string) => string;
  capabilities: PlatformCapabilities;
  note: string;
}

function profileUrlBuilder(origin: string, prefix: string, suffix = ""): (handle: string) => string {
  return (handle: string) => `${origin}${prefix}${encodeURIComponent(handle)}${suffix}`;
}

export const PERFORMANCE_PLATFORM_META: Record<PerformancePlatform, PlatformMeta> = {
  codeforces: {
    key: "codeforces",
    label: "Codeforces",
    shortLabel: "CF",
    color: "#3b6ef5",
    handlePattern: /^[A-Za-z0-9_.-]{1,64}$/,
    handleHint: "Use 1–64 letters, numbers, dots, dashes, or underscores.",
    placeholder: "tourist",
    profileUrl: profileUrlBuilder("https://codeforces.com", "/profile/"),
    capabilities: { ratingHistory: true, tags: true },
    note: "Live rating, contest history, and solved-problem tags from the Codeforces API.",
  },
  atcoder: {
    key: "atcoder",
    label: "AtCoder",
    shortLabel: "AC",
    color: "#8a94a0",
    handlePattern: /^[A-Za-z0-9_]{3,20}$/,
    handleHint: "Use 3–20 letters, numbers, or underscores.",
    placeholder: "tourist",
    profileUrl: profileUrlBuilder("https://atcoder.jp", "/users/"),
    capabilities: { ratingHistory: true, tags: false },
    note: "Rated contest history parsed from the public AtCoder history feed.",
  },
  leetcode: {
    key: "leetcode",
    label: "LeetCode",
    shortLabel: "LC",
    color: "#d98a0b",
    handlePattern: /^[A-Za-z0-9_-]{1,40}$/,
    handleHint: "Use 1–40 letters, numbers, underscores, or dashes.",
    placeholder: "neal",
    profileUrl: profileUrlBuilder("https://leetcode.com", "/u/", "/"),
    capabilities: { ratingHistory: true, tags: true },
    note: "Contest rating history and problem-tag counts from LeetCode's public GraphQL endpoint.",
  },
  codechef: {
    key: "codechef",
    label: "CodeChef",
    shortLabel: "CC",
    color: "#d95b2b",
    handlePattern: /^[A-Za-z0-9_]{3,20}$/,
    handleHint: "Use 3–20 letters, numbers, or underscores.",
    placeholder: "coder",
    profileUrl: profileUrlBuilder("https://www.codechef.com", "/users/"),
    capabilities: { ratingHistory: false, tags: false },
    note: "Current rating, peak rating, and stars parsed from the public CodeChef profile page.",
  },
  hackerrank: {
    key: "hackerrank",
    label: "HackerRank",
    shortLabel: "HR",
    color: "#22996c",
    handlePattern: /^[A-Za-z0-9_]{2,40}$/,
    handleHint: "Use 2–40 letters, numbers, or underscores.",
    placeholder: "coder",
    profileUrl: profileUrlBuilder("https://www.hackerrank.com", "/profile/"),
    capabilities: { ratingHistory: false, tags: false },
    note: "HackerRank does not publish a public contest rating API. The profile link is verified; ratings and history are unavailable.",
  },
};

export function isPerformancePlatform(value: unknown): value is PerformancePlatform {
  return (
    typeof value === "string" &&
    (PERFORMANCE_PLATFORMS as readonly string[]).includes(value)
  );
}

export function normalizeHandle(handle: string): string {
  return handle.trim().toLowerCase();
}

export type HandleValidation =
  | {
      ok: true;
      platform: PerformancePlatform;
      handle: string;
      normalizedHandle: string;
      profileUrl: string;
    }
  | { ok: false; error: string };

export function validatePerformanceHandle(
  platform: unknown,
  handle: unknown,
): HandleValidation {
  if (!isPerformancePlatform(platform)) {
    return { ok: false, error: "Choose a supported platform." };
  }

  const meta = PERFORMANCE_PLATFORM_META[platform];
  if (typeof handle !== "string") {
    return { ok: false, error: `Enter a ${meta.label} handle.` };
  }

  const trimmed = handle.trim();
  if (!trimmed) {
    return { ok: false, error: `Enter a ${meta.label} handle.` };
  }

  if (trimmed.length > 64 || !meta.handlePattern.test(trimmed)) {
    return {
      ok: false,
      error: `Enter a valid ${meta.label} handle. ${meta.handleHint}`,
    };
  }

  return {
    ok: true,
    platform,
    handle: trimmed,
    normalizedHandle: normalizeHandle(trimmed),
    profileUrl: meta.profileUrl(trimmed),
  };
}

export function titleCaseWords(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function atcoderRankTitle(rating: number | null | undefined): string {
  if (typeof rating !== "number" || !Number.isFinite(rating) || rating < 0) {
    return "Unrated";
  }
  if (rating < 400) return "Gray";
  if (rating < 800) return "Brown";
  if (rating < 1200) return "Green";
  if (rating < 1600) return "Cyan";
  if (rating < 2000) return "Blue";
  if (rating < 2400) return "Yellow";
  if (rating < 2800) return "Orange";
  return "Red";
}

export function codechefStarsFromRating(rating: number | null | undefined): string {
  if (typeof rating !== "number" || !Number.isFinite(rating) || rating <= 0) {
    return "Unrated";
  }
  const stars =
    rating < 1400 ? 1 : rating < 1600 ? 2 : rating < 1800 ? 3 : rating < 2000 ? 4 : rating < 2200 ? 5 : rating < 2500 ? 6 : 7;
  return `${stars}★`;
}

/* -------------------------------------------------------------------------- */
/* Profile types                                                              */
/* -------------------------------------------------------------------------- */

export interface RatingPoint {
  contestName: string;
  date: string;
  rank?: number;
  rating: number;
  delta: number;
}

export interface PerformanceProfile {
  platform: PerformancePlatform;
  handle: string;
  profileUrl: string;
  rating: number | null;
  maxRating: number | null;
  rankTitle: string;
  contestsCount: number;
  history: RatingPoint[];
  tagStats: Record<string, number>;
  difficulties?: Record<string, number>;
  topPercentage?: number | null;
  globalRanking?: number | null;
  capabilities: PlatformCapabilities;
}

export type AdapterErrorType = "invalid" | "not_found" | "unavailable";

export interface CodeforcesLegacyHistoryEntry {
  contestId: number;
  contestName: string;
  rank: number;
  oldRating: number;
  newRating: number;
  timestamp: number;
}

export type AdapterSuccess = {
  ok: true;
  profile: PerformanceProfile;
  /** Full, validated rating history for Codeforces legacy streak/history tables. */
  legacyCodeforcesHistory?: CodeforcesLegacyHistoryEntry[];
};
export type AdapterFailure = {
  ok: false;
  errorType: AdapterErrorType;
  error: string;
};
export type AdapterResult = AdapterSuccess | AdapterFailure;

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface AdapterOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

/* -------------------------------------------------------------------------- */
/* Small pure parsing helpers                                                 */
/* -------------------------------------------------------------------------- */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function boundedText(value: unknown, fallback: string, maxLength = 120): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function clampNonNegativeInt(value: number | null, fallback = 0, max = 1_000_000): number {
  if (value === null) return fallback;
  return Math.min(Math.max(Math.floor(value), 0), max);
}

function isoFromSeconds(value: unknown): string | null {
  const seconds = finiteNumber(value);
  if (seconds === null || seconds <= 0) return null;
  const ms = seconds * 1000;
  return isoFromMs(ms);
}

function isoFromMs(ms: number): string | null {
  if (!Number.isFinite(ms) || ms < 0 || ms > 4_102_444_800_000) return null;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isoFromDateString(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value.trim());
  return Number.isFinite(ms) ? isoFromMs(ms) : null;
}

function makePoint(
  contestName: string,
  date: string,
  rating: number,
  delta: number,
  rank?: number | null,
): RatingPoint {
  const point: RatingPoint = { contestName, date, rating, delta };
  if (typeof rank === "number" && Number.isFinite(rank) && rank > 0) {
    point.rank = Math.floor(rank);
  }
  return point;
}

function sortCountRecord(
  record: Record<string, number>,
  maxEntries: number,
): Record<string, number> {
  const entries = Object.entries(record)
    .filter(([key, count]) => key.trim().length > 0 && Number.isFinite(count) && count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxEntries);
  const out: Record<string, number> = {};
  for (const [key, count] of entries) out[key] = count;
  return out;
}

function coerceCountRecord(value: unknown, maxEntries: number): Record<string, number> {
  const record = asRecord(value);
  if (!record) return {};
  const counts: Record<string, number> = {};
  let entries = 0;
  for (const [rawKey, rawCount] of Object.entries(record)) {
    if (entries >= maxEntries * 2) break;
    const key = boundedText(rawKey, "", 64);
    const count = finiteNumber(rawCount);
    if (!key || count === null || count <= 0) continue;
    counts[key] = Math.min(Math.round(count), 1_000_000);
    entries += 1;
  }
  return sortCountRecord(counts, maxEntries);
}

function adapterFailure(
  platform: PerformancePlatform,
  errorType: AdapterErrorType,
  error?: string,
): AdapterFailure {
  const meta = PERFORMANCE_PLATFORM_META[platform];
  const fallback =
    errorType === "invalid"
      ? `Enter a valid ${meta.label} handle. ${meta.handleHint}`
      : errorType === "not_found"
        ? `Handle not found on ${meta.label}.`
        : `Could not reach ${meta.label}. Try again shortly.`;
  return { ok: false, errorType, error: error ?? fallback };
}

function makeCapabilities(platform: PerformancePlatform): PlatformCapabilities {
  return { ...PERFORMANCE_PLATFORM_META[platform].capabilities };
}

function resolveFetch(fetchImpl?: FetchLike): FetchLike {
  if (fetchImpl) return fetchImpl;
  return (input, init) => globalThis.fetch(input, init);
}

function resolveTimeout(timeoutMs?: number): number {
  if (typeof timeoutMs !== "number" || !Number.isFinite(timeoutMs)) {
    return PERFORMANCE_ADAPTER_TIMEOUT_MS;
  }
  return Math.min(Math.max(Math.round(timeoutMs), 1), 30_000);
}

function jsonHeaders(): Record<string, string> {
  return {
    "User-Agent": PERFORMANCE_USER_AGENT,
    Accept: "application/json",
  };
}

type ReadResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; timedOut: boolean };

/**
 * Runs a fetch and its body reader under one AbortController timeout, forces
 * redirects to fail, and never throws raw network/abort errors to callers.
 */
async function fetchAndRead<T>(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  reader: (response: Response) => Promise<T>,
): Promise<ReadResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await reader(response);
    return { ok: true, status: response.status, data };
  } catch {
    return { ok: false, timedOut: controller.signal.aborted };
  } finally {
    clearTimeout(timer);
  }
}

async function readJsonSafe(
  response: Response,
): Promise<{ parsed: boolean; value: unknown }> {
  try {
    return { parsed: true, value: await response.json() };
  } catch {
    return { parsed: false, value: null };
  }
}

async function readTextSafe(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

function isSuccessfulStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

/* -------------------------------------------------------------------------- */
/* Codeforces adapter                                                         */
/* -------------------------------------------------------------------------- */

export function aggregateCodeforcesSubmissions(submissions: readonly unknown[]): {
  tagStats: Record<string, number>;
  difficulties: Record<string, number>;
} {
  const tagCounts: Record<string, number> = {};
  const difficultyCounts: Record<string, number> = {};
  const seenProblems = new Set<string>();

  for (const raw of submissions.slice(0, 300)) {
    const submission = asRecord(raw);
    if (!submission || submission.verdict !== "OK") continue;
    const problem = asRecord(submission.problem);
    if (!problem) continue;

    const keyParts = [problem.contestId, problem.index, problem.name]
      .filter((part) => typeof part === "string" || typeof part === "number")
      .map((part) => String(part));
    if (keyParts.length > 0) {
      const key = keyParts.join("|");
      if (seenProblems.has(key)) continue;
      seenProblems.add(key);
    }

    if (Array.isArray(problem.tags)) {
      const tags = new Set<string>();
      for (const rawTag of problem.tags.slice(0, 16)) {
        if (typeof rawTag !== "string") continue;
        const tag = rawTag.trim().toLowerCase().slice(0, 48);
        if (tag) tags.add(tag);
      }
      for (const tag of tags) {
        tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
      }
    }

    const difficulty = finiteNumber(problem.rating);
    const bucket =
      difficulty === null
        ? "unrated"
        : difficulty < 1200
          ? "<1200"
          : difficulty < 1600
            ? "1200-1599"
            : difficulty < 2000
              ? "1600-1999"
              : difficulty < 2400
                ? "2000-2399"
                : "2400+";
    difficultyCounts[bucket] = (difficultyCounts[bucket] ?? 0) + 1;
  }

  const orderedDifficulty: Record<string, number> = {};
  for (const bucket of ["<1200", "1200-1599", "1600-1999", "2000-2399", "2400+", "unrated"]) {
    if (difficultyCounts[bucket]) orderedDifficulty[bucket] = difficultyCounts[bucket];
  }

  return {
    tagStats: sortCountRecord(tagCounts, 50),
    difficulties: orderedDifficulty,
  };
}

function parseCodeforcesHistory(raw: readonly unknown[]): {
  history: RatingPoint[];
  contestsCount: number;
} {
  const parsed: { ts: number; point: RatingPoint }[] = [];

  for (const rawItem of raw.slice(-2000)) {
    const item = asRecord(rawItem);
    if (!item) continue;
    const newRating = finiteNumber(item.newRating);
    const oldRating = finiteNumber(item.oldRating);
    const timestamp = finiteNumber(item.ratingUpdateTimeSeconds);
    if (newRating === null || oldRating === null || timestamp === null || timestamp <= 0) {
      continue;
    }
    const date = isoFromSeconds(timestamp);
    if (!date) continue;
    const contestName = boundedText(item.contestName, "Codeforces contest", 160);
    const rank = finiteNumber(item.rank);
    parsed.push({
      ts: timestamp,
      point: makePoint(contestName, date, newRating, newRating - oldRating, rank),
    });
  }

  parsed.sort((a, b) => a.ts - b.ts);
  return {
    history: parsed.slice(-30).map((item) => item.point),
    contestsCount: raw.length,
  };
}

function parseCodeforcesLegacyHistory(
  raw: readonly unknown[],
): CodeforcesLegacyHistoryEntry[] {
  const entries: CodeforcesLegacyHistoryEntry[] = [];
  for (const rawItem of raw.slice(0, 2000)) {
    const item = asRecord(rawItem);
    if (!item) continue;
    const contestId = finiteNumber(item.contestId);
    const contestName = boundedText(item.contestName, "", 160);
    const rank = finiteNumber(item.rank);
    const oldRating = finiteNumber(item.oldRating);
    const newRating = finiteNumber(item.newRating);
    const timestamp = finiteNumber(item.ratingUpdateTimeSeconds);
    if (
      contestId === null ||
      !Number.isInteger(contestId) ||
      contestId <= 0 ||
      !contestName ||
      rank === null ||
      !Number.isFinite(rank) ||
      oldRating === null ||
      newRating === null ||
      timestamp === null ||
      !Number.isFinite(timestamp) ||
      timestamp <= 0
    ) {
      continue;
    }
    entries.push({
      contestId: Math.floor(contestId),
      contestName,
      rank: Math.max(0, Math.floor(rank)),
      oldRating: Math.round(oldRating),
      newRating: Math.round(newRating),
      timestamp: Math.floor(timestamp),
    });
    if (entries.length >= 2000) break;
  }
  return entries;
}

export async function fetchCodeforcesProfile(
  handleInput: string,
  options: AdapterOptions = {},
): Promise<AdapterResult> {
  const validation = validatePerformanceHandle("codeforces", handleInput);
  if (!validation.ok) return adapterFailure("codeforces", "invalid", validation.error);

  const { handle, profileUrl } = validation;
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = resolveTimeout(options.timeoutMs);
  const headers = jsonHeaders();

  const [infoResult, ratingResult] = await Promise.all([
    fetchAndRead(
      fetchImpl,
      `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`,
      { method: "GET", headers },
      timeoutMs,
      readJsonSafe,
    ),
    fetchAndRead(
      fetchImpl,
      `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`,
      { method: "GET", headers },
      timeoutMs,
      readJsonSafe,
    ),
  ]);

  if (!infoResult.ok) return adapterFailure("codeforces", "unavailable");
  if (infoResult.status === 400 || infoResult.status === 404) {
    return adapterFailure("codeforces", "not_found");
  }
  if (!isSuccessfulStatus(infoResult.status) || !infoResult.data.parsed) {
    return adapterFailure("codeforces", "unavailable");
  }

  const infoBody = asRecord(infoResult.data.value);
  if (!infoBody) return adapterFailure("codeforces", "unavailable");

  if (infoBody.status === "FAILED") {
    const comment = typeof infoBody.comment === "string" ? infoBody.comment : "";
    if (
      infoResult.status === 400 ||
      /not\s*found|no such|does not exist|invalid handle/i.test(comment)
    ) {
      return adapterFailure("codeforces", "not_found");
    }
    return adapterFailure("codeforces", "unavailable");
  }

  if (infoBody.status !== "OK" || !Array.isArray(infoBody.result)) {
    return adapterFailure("codeforces", "unavailable");
  }
  const infoUser = asRecord(infoBody.result[0]);
  if (!infoUser) {
    return adapterFailure("codeforces", "not_found");
  }

  if (!ratingResult.ok) return adapterFailure("codeforces", "unavailable");
  if (ratingResult.status === 400 || ratingResult.status === 404) {
    return adapterFailure("codeforces", "not_found");
  }
  if (!isSuccessfulStatus(ratingResult.status) || !ratingResult.data.parsed) {
    return adapterFailure("codeforces", "unavailable");
  }
  const ratingBody = asRecord(ratingResult.data.value);
  if (!ratingBody) return adapterFailure("codeforces", "unavailable");
  if (ratingBody.status === "FAILED") {
    const comment = typeof ratingBody.comment === "string" ? ratingBody.comment : "";
    if (/not\s*found|no such|does not exist/i.test(comment)) {
      return adapterFailure("codeforces", "not_found");
    }
    return adapterFailure("codeforces", "unavailable");
  }
  if (ratingBody.status !== "OK" || !Array.isArray(ratingBody.result)) {
    return adapterFailure("codeforces", "unavailable");
  }

  const { history, contestsCount } = parseCodeforcesHistory(ratingBody.result);
  const legacyCodeforcesHistory = parseCodeforcesLegacyHistory(ratingBody.result);
  const apiHandle = boundedText(infoUser.handle, handle, 64);
  const canonicalHandle = validatePerformanceHandle("codeforces", apiHandle).ok
    ? apiHandle
    : handle;
  const latestHistoryRating = history.length > 0 ? history[history.length - 1].rating : null;
  const rating = finiteNumber(infoUser.rating) ?? latestHistoryRating;
  const historyMax = history.reduce<number | null>(
    (max, point) => (max === null || point.rating > max ? point.rating : max),
    null,
  );
  const maxRating = finiteNumber(infoUser.maxRating) ?? historyMax ?? rating;
  const rankTitle = titleCaseWords(
    boundedText(infoUser.rank, boundedText(infoUser.maxRank, "unrated", 40), 40),
  ) || "Unrated";

  let tagStats: Record<string, number> = {};
  let difficulties: Record<string, number> = {};
  const statusResult = await fetchAndRead(
    fetchImpl,
    `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=300`,
    { method: "GET", headers },
    timeoutMs,
    readJsonSafe,
  );
  if (
    statusResult.ok &&
    isSuccessfulStatus(statusResult.status) &&
    statusResult.data.parsed
  ) {
    const statusBody = asRecord(statusResult.data.value);
    if (
      statusBody &&
      statusBody.status === "OK" &&
      Array.isArray(statusBody.result)
    ) {
      const aggregated = aggregateCodeforcesSubmissions(statusBody.result);
      tagStats = aggregated.tagStats;
      difficulties = aggregated.difficulties;
    }
  }

  const profile: PerformanceProfile = {
    platform: "codeforces",
    handle: canonicalHandle,
    profileUrl,
    rating,
    maxRating,
    rankTitle,
    contestsCount: Math.min(contestsCount, 1_000_000),
    history,
    tagStats,
    ...(Object.keys(difficulties).length > 0 ? { difficulties } : {}),
    capabilities: makeCapabilities("codeforces"),
  };

  return { ok: true, profile, legacyCodeforcesHistory };
}

/* -------------------------------------------------------------------------- */
/* AtCoder adapter                                                            */
/* -------------------------------------------------------------------------- */

export async function fetchAtCoderProfile(
  handleInput: string,
  options: AdapterOptions = {},
): Promise<AdapterResult> {
  const validation = validatePerformanceHandle("atcoder", handleInput);
  if (!validation.ok) return adapterFailure("atcoder", "invalid", validation.error);

  const { handle, profileUrl } = validation;
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = resolveTimeout(options.timeoutMs);

  const result = await fetchAndRead(
    fetchImpl,
    `https://atcoder.jp/users/${encodeURIComponent(handle)}/history/json`,
    { method: "GET", headers: jsonHeaders() },
    timeoutMs,
    readJsonSafe,
  );

  if (!result.ok) return adapterFailure("atcoder", "unavailable");
  if (result.status === 404) return adapterFailure("atcoder", "not_found");
  if (!isSuccessfulStatus(result.status)) return adapterFailure("atcoder", "unavailable");
  if (!result.data.parsed || !Array.isArray(result.data.value)) {
    return adapterFailure("atcoder", "unavailable");
  }

  const rated: { ts: number; rating: number; point: RatingPoint }[] = [];
  for (const rawItem of result.data.value.slice(-2000)) {
    const item = asRecord(rawItem);
    if (!item || item.IsRated !== true) continue;
    const newRating = finiteNumber(item.NewRating);
    const oldRating = finiteNumber(item.OldRating);
    if (newRating === null || oldRating === null) continue;
    const date = isoFromDateString(item.EndTime);
    if (!date) continue;
    const ts = Date.parse(date);
    if (!Number.isFinite(ts)) continue;
    const contestName = boundedText(item.ContestName, "AtCoder contest", 160);
    const place = finiteNumber(item.Place);
    rated.push({
      ts,
      rating: newRating,
      point: makePoint(contestName, date, newRating, newRating - oldRating, place),
    });
  }

  rated.sort((a, b) => a.ts - b.ts);
  const history = rated.slice(-30).map((item) => item.point);
  const rating = rated.length > 0 ? rated[rated.length - 1].rating : null;
  const maxRating =
    rated.length > 0
      ? rated.reduce((max, item) => Math.max(max, item.rating), rated[0].rating)
      : null;

  const profile: PerformanceProfile = {
    platform: "atcoder",
    handle,
    profileUrl,
    rating,
    maxRating,
    rankTitle: atcoderRankTitle(rating),
    contestsCount: Math.min(rated.length, 1_000_000),
    history,
    tagStats: {},
    capabilities: makeCapabilities("atcoder"),
  };

  return { ok: true, profile };
}

/* -------------------------------------------------------------------------- */
/* LeetCode adapter                                                           */
/* -------------------------------------------------------------------------- */

export const LEETCODE_GRAPHQL_QUERY = `query performanceProfile($username: String!) {
  userContestRanking(username: $username) {
    attendedContestsCount
    rating
    globalRanking
    totalParticipants
    topPercentage
  }
  userContestRankingHistory(username: $username) {
    attended
    rating
    ranking
    finishTimeInSeconds
    contest {
      title
      startTime
    }
  }
  matchedUser(username: $username) {
    username
    tagProblemCounts {
      advanced { tagName problemsSolved }
      intermediate { tagName problemsSolved }
      fundamental { tagName problemsSolved }
    }
    submitStats {
      acSubmissionNum {
        difficulty
        count
      }
    }
  }
}`;

function formatTopPercentage(topPercentage: number): string {
  const rounded = Math.round(topPercentage * 10) / 10;
  return `Top ${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
}

function parseLeetCodeHistory(
  rawHistory: readonly unknown[],
): { history: RatingPoint[]; maxRating: number | null; totalAttended: number } {
  const parsed: {
    ts: number;
    rating: number;
    contestName: string;
    rank: number | null;
  }[] = [];

  for (const rawItem of rawHistory.slice(0, 500)) {
    const item = asRecord(rawItem);
    if (!item || item.attended === false) continue;
    const rating = finiteNumber(item.rating);
    if (rating === null || rating <= 0) continue;
    const contest = asRecord(item.contest);
    const startTime = finiteNumber(contest?.startTime);
    const date = isoFromSeconds(startTime);
    if (!date) continue;
    const ts = Date.parse(date);
    if (!Number.isFinite(ts)) continue;
    const contestName = boundedText(contest?.title, "LeetCode contest", 160);
    const ranking = finiteNumber(item.ranking);
    parsed.push({
      ts,
      rating,
      contestName,
      rank: ranking !== null && ranking > 0 ? Math.floor(ranking) : null,
    });
  }

  parsed.sort((a, b) => a.ts - b.ts);

  const points: RatingPoint[] = parsed.map((entry, index) => {
    const previous = index > 0 ? parsed[index - 1].rating : null;
    const delta = previous === null ? 0 : Math.round((entry.rating - previous) * 100) / 100;
    return makePoint(
      entry.contestName,
      isoFromMs(entry.ts) ?? new Date(0).toISOString(),
      entry.rating,
      delta,
      entry.rank,
    );
  });

  const maxRating =
    parsed.length > 0
      ? parsed.reduce((max, item) => Math.max(max, item.rating), parsed[0].rating)
      : null;

  return { history: points.slice(-30), maxRating, totalAttended: parsed.length };
}

function parseLeetCodeTagStats(matchedUser: Record<string, unknown>): {
  tagStats: Record<string, number>;
  difficulties: Record<string, number>;
} {
  const tagCounts: Record<string, number> = {};
  const tagProblemCounts = asRecord(matchedUser.tagProblemCounts);
  if (tagProblemCounts) {
    for (const bucketName of ["advanced", "intermediate", "fundamental"]) {
      const bucket = tagProblemCounts[bucketName];
      if (!Array.isArray(bucket)) continue;
      for (const rawTag of bucket.slice(0, 120)) {
        const tag = asRecord(rawTag);
        if (!tag) continue;
        const name = boundedText(tag.tagName, "", 64);
        const solved = finiteNumber(tag.problemsSolved);
        if (!name || solved === null || solved <= 0) continue;
        tagCounts[name] = (tagCounts[name] ?? 0) + Math.floor(solved);
      }
    }
  }

  const difficulties: Record<string, number> = {};
  const submitStats = asRecord(matchedUser.submitStats);
  const acSubmissionNum = submitStats?.acSubmissionNum;
  if (Array.isArray(acSubmissionNum)) {
    for (const rawEntry of acSubmissionNum.slice(0, 10)) {
      const entry = asRecord(rawEntry);
      if (!entry) continue;
      const difficulty = boundedText(entry.difficulty, "", 24);
      const count = finiteNumber(entry.count);
      if (!difficulty || count === null || count < 0) continue;
      difficulties[difficulty] = Math.min(Math.floor(count), 1_000_000);
    }
  }

  return {
    tagStats: sortCountRecord(tagCounts, 60),
    difficulties,
  };
}

export async function fetchLeetCodeProfile(
  handleInput: string,
  options: AdapterOptions = {},
): Promise<AdapterResult> {
  const validation = validatePerformanceHandle("leetcode", handleInput);
  if (!validation.ok) return adapterFailure("leetcode", "invalid", validation.error);

  const { handle, profileUrl } = validation;
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = resolveTimeout(options.timeoutMs);

  const result = await fetchAndRead(
    fetchImpl,
    "https://leetcode.com/graphql",
    {
      method: "POST",
      headers: {
        ...jsonHeaders(),
        "Content-Type": "application/json",
        Referer: "https://leetcode.com/",
      },
      body: JSON.stringify({
        query: LEETCODE_GRAPHQL_QUERY,
        variables: { username: handle },
        operationName: "performanceProfile",
      }),
    },
    timeoutMs,
    readJsonSafe,
  );

  if (!result.ok) return adapterFailure("leetcode", "unavailable");
  if (result.status === 404) return adapterFailure("leetcode", "not_found");
  if (!isSuccessfulStatus(result.status)) return adapterFailure("leetcode", "unavailable");
  if (!result.data.parsed) return adapterFailure("leetcode", "unavailable");

  const body = asRecord(result.data.value);
  if (!body) return adapterFailure("leetcode", "unavailable");

  const errors = Array.isArray(body.errors) ? body.errors : [];
  const errorMessage = errors
    .map((entry) => {
      const record = asRecord(entry);
      return typeof record?.message === "string" ? record.message : "";
    })
    .filter(Boolean)
    .join(" ");

  const data = asRecord(body.data);
  if (!data) {
    if (/not\s*found|does\s*not\s*exist|doesn'?t\s*exist|no such user|user.*not.*exist/i.test(errorMessage)) {
      return adapterFailure("leetcode", "not_found");
    }
    return adapterFailure("leetcode", "unavailable");
  }

  const matchedUser = asRecord(data.matchedUser);
  const ranking = asRecord(data.userContestRanking);
  const rawHistory = Array.isArray(data.userContestRankingHistory)
    ? data.userContestRankingHistory
    : [];

  if (!matchedUser && !ranking && rawHistory.length === 0) {
    if (!errorMessage || /not\s*found|does\s*not\s*exist|doesn'?t\s*exist|no such user|user.*not.*exist/i.test(errorMessage)) {
      return adapterFailure("leetcode", "not_found");
    }
    return adapterFailure("leetcode", "unavailable");
  }

  const parsedHistory = parseLeetCodeHistory(rawHistory);
  const rankingRating = finiteNumber(ranking?.rating);
  const latestHistoryRating =
    parsedHistory.history.length > 0
      ? parsedHistory.history[parsedHistory.history.length - 1].rating
      : null;
  const rating =
    rankingRating !== null && rankingRating > 0 ? rankingRating : latestHistoryRating;
  const maxRatingCandidate =
    rating !== null || parsedHistory.maxRating !== null
      ? Math.max(rating ?? 0, parsedHistory.maxRating ?? 0)
      : null;
  const maxRating = maxRatingCandidate !== null && maxRatingCandidate > 0 ? maxRatingCandidate : null;

  const attended = finiteNumber(ranking?.attendedContestsCount);
  const contestsCount =
    attended !== null
      ? clampNonNegativeInt(attended)
      : Math.min(parsedHistory.totalAttended, 1_000_000);

  const topPercentageRaw = finiteNumber(ranking?.topPercentage);
  const topPercentage =
    topPercentageRaw !== null && topPercentageRaw >= 0 ? topPercentageRaw : null;
  const globalRankingRaw = finiteNumber(ranking?.globalRanking);
  const globalRanking =
    globalRankingRaw !== null && globalRankingRaw > 0 ? Math.floor(globalRankingRaw) : null;

  const rankTitle =
    rating === null
      ? "Unrated"
      : topPercentage !== null
        ? formatTopPercentage(topPercentage)
        : "Rated";

  const { tagStats, difficulties } = matchedUser
    ? parseLeetCodeTagStats(matchedUser)
    : { tagStats: {}, difficulties: {} };

  const matchedHandle = boundedText(matchedUser?.username, handle, 40);
  const canonicalHandle = validatePerformanceHandle("leetcode", matchedHandle).ok
    ? matchedHandle
    : handle;

  const profile: PerformanceProfile = {
    platform: "leetcode",
    handle: canonicalHandle,
    profileUrl,
    rating,
    maxRating,
    rankTitle,
    contestsCount,
    history: parsedHistory.history,
    tagStats,
    ...(Object.keys(difficulties).length > 0 ? { difficulties } : {}),
    ...(topPercentage !== null ? { topPercentage } : {}),
    ...(globalRanking !== null ? { globalRanking } : {}),
    capabilities: makeCapabilities("leetcode"),
  };

  return { ok: true, profile };
}

/* -------------------------------------------------------------------------- */
/* CodeChef adapter                                                           */
/* -------------------------------------------------------------------------- */

export interface CodeChefParsedProfile {
  rating: number | null;
  maxRating: number | null;
  stars: string | null;
  contestsCount: number;
  hasProfileMarker: boolean;
  isChallenge: boolean;
}

function parseNumericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    if (match) {
      const parsed = Number(match[0]);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

function extractJsonLdBlocks(html: string): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [];
  const pattern =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = pattern.exec(html)) !== null && count < 4) {
    try {
      const parsed: unknown = JSON.parse(match[1]);
      if (Array.isArray(parsed)) {
        for (const item of parsed.slice(0, 8)) {
          const record = asRecord(item);
          if (record) blocks.push(record);
        }
      } else {
        const record = asRecord(parsed);
        if (record) blocks.push(record);
      }
    } catch {
      // Ignore malformed JSON-LD blocks; regex parsing still applies.
    }
    count += 1;
  }
  return blocks;
}

export function isCodeChefChallengeHtml(html: string): boolean {
  const sample = html.slice(0, 20_000);
  return /just a moment\.\.\.|attention required!?\s*\|\s*cloudflare|cf-chl-|challenge-platform|enable javascript and cookies to continue|access denied/i.test(
    sample,
  );
}

export function parseCodeChefProfileHtml(html: string): CodeChefParsedProfile {
  const source = typeof html === "string" ? html.slice(0, 600_000) : "";
  const isChallenge = isCodeChefChallengeHtml(source);

  let rating: number | null = null;
  let maxRating: number | null = null;
  let starNumber: number | null = null;
  let contestsCount: number | null = null;
  let hasProfileMarker = false;

  const ratingMatch =
    source.match(/class=["'][^"']*\brating-number\b[^"']*["'][^>]*>\s*([0-9]{1,5})\s*</i) ??
    source.match(/data-rating=["']([0-9]{1,5})["']/i) ??
    source.match(/class=["'][^"']*\brating\b[^"']*["'][^>]*>\s*([0-9]{1,5})\s*</i);
  if (ratingMatch) {
    rating = parseNumericValue(ratingMatch[1]);
  }

  const highestMatch =
    source.match(/highest\s*rating\s*[:\-]?\s*(?:<[^>]+>\s*)*([0-9]{1,5})/i) ??
    source.match(/class=["'][^"']*highest[-_ ]?rating[^"']*["'][^>]*>[\s\S]{0,120}?([0-9]{1,5})/i) ??
    source.match(/data-highest-rating=["']([0-9]{1,5})["']/i);
  if (highestMatch) {
    maxRating = parseNumericValue(highestMatch[1]);
  }

  const starMatch =
    source.match(/class=["'][^"']*\brating\b[^"']*["'][^>]*>\s*([1-7])\s*★/i) ??
    source.match(/([1-7])\s*★/) ??
    source.match(/([1-7])\s*stars?\b/i);
  if (starMatch) {
    starNumber = Number(starMatch[1]);
  }

  const contestsMatch =
    source.match(/total\s*contests?\s*[:\-]?\s*(?:<[^>]+>\s*)*([0-9]{1,5})/i) ??
    source.match(/contests?\s*(?:participated|played|count)\s*[:\-]?\s*(?:<[^>]+>\s*)*([0-9]{1,5})/i) ??
    source.match(/([0-9]{1,5})\s*contests?\s*(?:participated|played)/i) ??
    source.match(/data-contests=["']([0-9]{1,5})["']/i);
  if (contestsMatch) {
    contestsCount = parseNumericValue(contestsMatch[1]);
  }

  hasProfileMarker =
    Boolean(ratingMatch || highestMatch || starMatch) ||
    /rating-number|rating-header|class=["'][^"']*\brating\b|codechef\.com\/users\/|class=["'][^"']*user-profile|"@type"\s*:\s*"Person"/i.test(
      source,
    );

  for (const ld of extractJsonLdBlocks(source)) {
    const type = ld["@type"];
    const typeText = Array.isArray(type) ? type.join(" ") : typeof type === "string" ? type : "";
    if (/person|profile/i.test(typeText) || typeof ld.url === "string" && ld.url.includes("/users/")) {
      hasProfileMarker = true;
    }
    if (rating === null) {
      const aggregate = asRecord(ld.aggregateRating);
      const ldRating =
        parseNumericValue(ld.ratingValue) ??
        parseNumericValue(ld.rating) ??
        parseNumericValue(aggregate?.ratingValue);
      if (ldRating !== null && ldRating >= 0 && ldRating <= 5000) {
        rating = Math.floor(ldRating);
      }
    }
    if (maxRating === null) {
      const ldMax = parseNumericValue(ld.highestRating ?? ld.maxRating);
      if (ldMax !== null && ldMax >= 0 && ldMax <= 5000) {
        maxRating = Math.floor(ldMax);
      }
    }
    if (contestsCount === null) {
      const ldContests = parseNumericValue(ld.contestCount ?? ld.contestsCount);
      if (ldContests !== null && ldContests >= 0 && ldContests <= 100_000) {
        contestsCount = Math.floor(ldContests);
      }
    }
  }

  if (rating !== null && (rating < 0 || rating > 5000)) rating = null;
  if (maxRating !== null && (maxRating < 0 || maxRating > 5000)) maxRating = null;

  return {
    rating,
    maxRating,
    stars: starNumber !== null ? `${starNumber}★` : null,
    contestsCount: contestsCount !== null ? Math.min(Math.max(contestsCount, 0), 100_000) : 0,
    hasProfileMarker,
    isChallenge,
  };
}

export async function fetchCodeChefProfile(
  handleInput: string,
  options: AdapterOptions = {},
): Promise<AdapterResult> {
  const validation = validatePerformanceHandle("codechef", handleInput);
  if (!validation.ok) return adapterFailure("codechef", "invalid", validation.error);

  const { handle, profileUrl } = validation;
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = resolveTimeout(options.timeoutMs);

  const result = await fetchAndRead(
    fetchImpl,
    `https://www.codechef.com/users/${encodeURIComponent(handle)}`,
    {
      method: "GET",
      headers: {
        "User-Agent": PERFORMANCE_USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
    },
    timeoutMs,
    readTextSafe,
  );

  if (!result.ok) return adapterFailure("codechef", "unavailable");
  if (result.status === 404) return adapterFailure("codechef", "not_found");
  if (!isSuccessfulStatus(result.status)) {
    return adapterFailure(
      "codechef",
      "unavailable",
      "CodeChef blocked or rate-limited that request. Open the profile link or try again later.",
    );
  }

  const parsed = parseCodeChefProfileHtml(result.data);
  if (parsed.isChallenge) {
    return adapterFailure(
      "codechef",
      "unavailable",
      "CodeChef presented a browser challenge. Open the profile link or try again later.",
    );
  }
  if (!parsed.hasProfileMarker) {
    return adapterFailure(
      "codechef",
      "unavailable",
      "Could not read that CodeChef profile. Open the profile link or try again later.",
    );
  }

  const rating = parsed.rating;
  const maxRating =
    parsed.maxRating !== null
      ? Math.max(parsed.maxRating, rating ?? parsed.maxRating)
      : rating;
  const rankTitle =
    parsed.stars ?? (rating !== null ? codechefStarsFromRating(rating) : "Unrated");

  const profile: PerformanceProfile = {
    platform: "codechef",
    handle,
    profileUrl,
    rating,
    maxRating,
    rankTitle,
    contestsCount: parsed.contestsCount,
    history: [],
    tagStats: {},
    capabilities: makeCapabilities("codechef"),
  };

  return { ok: true, profile };
}

/* -------------------------------------------------------------------------- */
/* HackerRank adapter                                                         */
/* -------------------------------------------------------------------------- */

export async function fetchHackerRankProfile(
  handleInput: string,
  options: AdapterOptions = {},
): Promise<AdapterResult> {
  const validation = validatePerformanceHandle("hackerrank", handleInput);
  if (!validation.ok) return adapterFailure("hackerrank", "invalid", validation.error);

  const { handle, profileUrl } = validation;
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = resolveTimeout(options.timeoutMs);

  const result = await fetchAndRead(
    fetchImpl,
    `https://www.hackerrank.com/profile/${encodeURIComponent(handle)}`,
    {
      method: "GET",
      headers: {
        "User-Agent": PERFORMANCE_USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
    },
    timeoutMs,
    async () => null,
  );

  if (!result.ok) return adapterFailure("hackerrank", "unavailable");
  if (result.status === 404) return adapterFailure("hackerrank", "not_found");
  if (!isSuccessfulStatus(result.status)) return adapterFailure("hackerrank", "unavailable");

  const profile: PerformanceProfile = {
    platform: "hackerrank",
    handle,
    profileUrl,
    rating: null,
    maxRating: null,
    rankTitle: "Profile linked",
    contestsCount: 0,
    history: [],
    tagStats: {},
    capabilities: makeCapabilities("hackerrank"),
  };

  return { ok: true, profile };
}

export async function fetchPlatformProfile(
  platform: PerformancePlatform,
  handle: string,
  options: AdapterOptions = {},
): Promise<AdapterResult> {
  switch (platform) {
    case "codeforces":
      return fetchCodeforcesProfile(handle, options);
    case "atcoder":
      return fetchAtCoderProfile(handle, options);
    case "leetcode":
      return fetchLeetCodeProfile(handle, options);
    case "codechef":
      return fetchCodeChefProfile(handle, options);
    case "hackerrank":
      return fetchHackerRankProfile(handle, options);
    default:
      return adapterFailure("codeforces", "invalid", "Choose a supported platform.");
  }
}

/* -------------------------------------------------------------------------- */
/* Profile coercion (for cached rows)                                         */
/* -------------------------------------------------------------------------- */

export function coercePerformanceProfile(
  value: unknown,
  expectedPlatform?: PerformancePlatform,
  expectedNormalizedHandle?: string,
): PerformanceProfile | null {
  const record = asRecord(value);
  if (!record) return null;
  const platform = record.platform;
  if (!isPerformancePlatform(platform)) return null;
  if (expectedPlatform && platform !== expectedPlatform) return null;

  const validation = validatePerformanceHandle(platform, record.handle);
  if (!validation.ok) return null;
  if (
    expectedNormalizedHandle &&
    validation.normalizedHandle !== normalizeHandle(expectedNormalizedHandle)
  ) {
    return null;
  }

  const meta = PERFORMANCE_PLATFORM_META[platform];
  const rating = finiteNumber(record.rating);
  const maxRating = finiteNumber(record.maxRating);
  const rankTitle = boundedText(record.rankTitle, "Unrated", 80);
  const contestsCount = clampNonNegativeInt(finiteNumber(record.contestsCount));

  const history: RatingPoint[] = [];
  if (Array.isArray(record.history)) {
    for (const rawPoint of record.history.slice(-30)) {
      const point = asRecord(rawPoint);
      if (!point) continue;
      const pointRating = finiteNumber(point.rating);
      const date = isoFromDateString(point.date);
      if (pointRating === null || !date) continue;
      const delta = finiteNumber(point.delta) ?? 0;
      const rank = finiteNumber(point.rank);
      history.push(
        makePoint(
          boundedText(point.contestName, "Contest", 160),
          date,
          pointRating,
          delta,
          rank,
        ),
      );
    }
  }

  const tagStats = coerceCountRecord(record.tagStats, 60);
  const difficulties = coerceCountRecord(record.difficulties, 12);
  const topPercentage = finiteNumber(record.topPercentage);
  const globalRanking = finiteNumber(record.globalRanking);
  const profile: PerformanceProfile = {
    platform,
    handle: validation.handle,
    profileUrl: validation.profileUrl,
    rating,
    maxRating,
    rankTitle,
    contestsCount,
    history,
    tagStats,
    capabilities: { ...meta.capabilities },
  };
  if (Object.keys(difficulties).length > 0) profile.difficulties = difficulties;
  if (topPercentage !== null) profile.topPercentage = topPercentage;
  if (globalRanking !== null) profile.globalRanking = globalRanking;
  return profile;
}

export function isCacheFresh(
  fetchedAt: string | number | Date | null | undefined,
  now: number = Date.now(),
  ttlMs: number = PERFORMANCE_CACHE_TTL_MS,
): boolean {
  if (fetchedAt === null || fetchedAt === undefined) return false;
  let ms: number;
  if (fetchedAt instanceof Date) {
    ms = fetchedAt.getTime();
  } else if (typeof fetchedAt === "number") {
    ms = fetchedAt;
  } else {
    ms = Date.parse(fetchedAt);
  }
  if (!Number.isFinite(ms) || !Number.isFinite(now)) return false;
  const age = now - ms;
  return age > -60_000 && age < ttlMs;
}

/* -------------------------------------------------------------------------- */
/* Shareable query + recent storage helpers                                   */
/* -------------------------------------------------------------------------- */

export interface PerformanceSelection {
  platform: PerformancePlatform;
  handle: string;
  normalizedHandle: string;
}

type QueryRecord = Record<string, string | string[] | undefined | null>;

function valuesForPlatform(
  input: string | URLSearchParams | QueryRecord,
  platform: PerformancePlatform,
): string[] {
  if (typeof input === "string") {
    const params = new URLSearchParams(input.startsWith("?") ? input.slice(1) : input);
    return params.getAll(platform);
  }
  if (input instanceof URLSearchParams) {
    return input.getAll(platform);
  }
  const raw = input[platform];
  if (typeof raw === "string") return [raw];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string");
  }
  return [];
}

export function parsePerformanceQuery(
  input: string | URLSearchParams | QueryRecord | null | undefined,
): PerformanceSelection[] {
  if (input === null || input === undefined) return [];

  const selected = new Map<PerformancePlatform, PerformanceSelection>();
  for (const platform of PERFORMANCE_PLATFORMS) {
    if (selected.size >= MAX_PERFORMANCE_HANDLES) break;
    for (const rawHandle of valuesForPlatform(input, platform)) {
      const validation = validatePerformanceHandle(platform, rawHandle);
      if (validation.ok) {
        selected.set(platform, {
          platform,
          handle: validation.handle,
          normalizedHandle: validation.normalizedHandle,
        });
        break;
      }
    }
  }

  return PERFORMANCE_PLATFORMS.filter((platform) => selected.has(platform))
    .map((platform) => selected.get(platform) as PerformanceSelection)
    .slice(0, MAX_PERFORMANCE_HANDLES);
}

export function serializePerformanceQuery(
  selections: readonly { platform: string; handle: string }[],
): string {
  const selected = new Map<PerformancePlatform, { handle: string }>();
  for (const item of selections) {
    if (selected.size >= MAX_PERFORMANCE_HANDLES) break;
    if (!item || typeof item !== "object") continue;
    const validation = validatePerformanceHandle(item.platform, item.handle);
    if (!validation.ok) continue;
    if (!selected.has(validation.platform)) {
      selected.set(validation.platform, { handle: validation.handle });
    }
  }

  const params = new URLSearchParams();
  for (const platform of PERFORMANCE_PLATFORMS) {
    const entry = selected.get(platform);
    if (entry) params.set(platform, entry.handle);
  }
  return params.toString();
}

export function performanceSharePath(
  selections: readonly { platform: string; handle: string }[],
): string {
  const query = serializePerformanceQuery(selections);
  return query ? `/performance?${query}` : "/performance";
}

export function parseRecentPerformanceSelections(
  value: unknown,
  limit: number = RECENT_PERFORMANCE_LIMIT,
): PerformanceSelection[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const out: PerformanceSelection[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 40)) {
    const record = asRecord(item);
    if (!record) continue;
    const validation = validatePerformanceHandle(record.platform, record.handle);
    if (!validation.ok) continue;
    const key = `${validation.platform}:${validation.normalizedHandle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      platform: validation.platform,
      handle: validation.handle,
      normalizedHandle: validation.normalizedHandle,
    });
    if (out.length >= limit) break;
  }
  return out;
}

export function mergeRecentPerformanceSelection(
  current: readonly PerformanceSelection[],
  next: PerformanceSelection,
  limit: number = RECENT_PERFORMANCE_LIMIT,
): PerformanceSelection[] {
  const key = `${next.platform}:${next.normalizedHandle}`;
  return [
    next,
    ...current.filter(
      (item) => `${item.platform}:${item.normalizedHandle}` !== key,
    ),
  ].slice(0, limit);
}

/* -------------------------------------------------------------------------- */
/* Practice topic mapping (verified CSCosmos links)                           */
/* -------------------------------------------------------------------------- */

const CSCOSMOS_ORIGIN = "https://cscosmos.vercel.app";
export const CSCOSMOS_PRACTICE_FALLBACK_URL = `${CSCOSMOS_ORIGIN}/topics`;

export interface PracticeTopic {
  id: string;
  label: string;
  aliases: readonly string[];
  href: string;
  linkLabel: string;
}

/**
 * Topic links verified against the canonical CSCosmos paths used by the
 * contest copilot. Greedy intentionally falls back to the verified /topics
 * index, which the UI uses as the generic fallback for unmapped tags.
 */
export const PRACTICE_TOPICS: readonly PracticeTopic[] = [
  {
    id: "arrays",
    label: "Arrays & prefix sums",
    aliases: [
      "array",
      "arrays",
      "prefix sum",
      "prefix sums",
      "prefix-sum",
      "sliding window",
      "two pointers",
      "implementation",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/arrayviz`,
    linkLabel: "CSCosmos: Array Visualizer",
  },
  {
    id: "strings",
    label: "Strings & string matching",
    aliases: [
      "string",
      "strings",
      "string suffix structures",
      "string matching",
      "kmp",
      "z-function",
      "rolling hash",
      "suffix array",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/stringalgoviz`,
    linkLabel: "CSCosmos: String Algorithms",
  },
  {
    id: "sorting",
    label: "Sorting & complexity",
    aliases: ["sorting", "sort", "sortings", "merge sort", "quick sort"],
    href: `${CSCOSMOS_ORIGIN}/dsa/sorting-algorithms-stability-complexity`,
    linkLabel: "CSCosmos: Sorting & complexity",
  },
  {
    id: "hashing",
    label: "Hashing & hash tables",
    aliases: [
      "hash table",
      "hash tables",
      "hashing",
      "hash map",
      "hashmap",
      "hash set",
      "two sum",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/hash-table-hashing-collisions`,
    linkLabel: "CSCosmos: Hash Tables",
  },
  {
    id: "binary-search",
    label: "Binary search",
    aliases: ["binary search", "binary-search", "binarysearch"],
    href: `${CSCOSMOS_ORIGIN}/dsa/binary-search-monotonic-search`,
    linkLabel: "CSCosmos: Binary Search",
  },
  {
    id: "recursion",
    label: "Recursion & backtracking",
    aliases: ["recursion", "recursive", "backtracking", "divide and conquer"],
    href: `${CSCOSMOS_ORIGIN}/dsa/recursion-visualizer-call-stack`,
    linkLabel: "CSCosmos: Recursion Visualizer",
  },
  {
    id: "graphs",
    label: "Graph traversal (BFS & DFS)",
    aliases: [
      "graph",
      "graphs",
      "graph traversal",
      "bfs",
      "dfs",
      "depth-first search",
      "breadth-first search",
      "dfs and similar",
      "connected components",
      "topological sort",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/graph-traversal-bfs-level-order`,
    linkLabel: "CSCosmos: BFS Traversal",
  },
  {
    id: "tries",
    label: "Tries & prefix trees",
    aliases: ["trie", "tries", "prefix tree"],
    href: `${CSCOSMOS_ORIGIN}/dsa/trie-prefix-tree`,
    linkLabel: "CSCosmos: Trie",
  },
  {
    id: "dp",
    label: "Dynamic programming",
    aliases: ["dp", "dynamic programming", "dynamic-programming", "memoization"],
    href: `${CSCOSMOS_ORIGIN}/dsa/dynamic-programming-state-transitions`,
    linkLabel: "CSCosmos: Dynamic Programming",
  },
  {
    id: "greedy",
    label: "Greedy & exchange arguments",
    aliases: ["greedy"],
    href: CSCOSMOS_PRACTICE_FALLBACK_URL,
    linkLabel: "CSCosmos: Practice topics",
  },
  {
    id: "number-theory",
    label: "Number theory & modular arithmetic",
    aliases: [
      "number theory",
      "number-theory",
      "math",
      "modular arithmetic",
      "gcd",
      "primes",
      "combinatorics",
      "chinese remainder theorem",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/number-theory-gcd-modulo`,
    linkLabel: "CSCosmos: Number Theory",
  },
  {
    id: "dsu",
    label: "Disjoint set union",
    aliases: ["dsu", "disjoint set union", "union find", "union-find"],
    href: `${CSCOSMOS_ORIGIN}/dsa/disjoint-set-union-union-find`,
    linkLabel: "CSCosmos: Union-Find",
  },
  {
    id: "shortest-paths",
    label: "Shortest paths & Dijkstra",
    aliases: [
      "shortest path",
      "shortest paths",
      "dijkstra",
      "bellman-ford",
      "floyd-warshall",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/shortest-path-algorithms-relaxation`,
    linkLabel: "CSCosmos: Shortest Paths",
  },
  {
    id: "segment-tree",
    label: "Segment trees & range queries",
    aliases: ["segment tree", "segment trees", "range queries", "sparse table"],
    href: `${CSCOSMOS_ORIGIN}/dsa/segment-tree-range-queries`,
    linkLabel: "CSCosmos: Segment Tree",
  },
  {
    id: "fenwick",
    label: "Fenwick trees (BIT)",
    aliases: ["fenwick", "fenwick tree", "binary indexed tree", "bit"],
    href: `${CSCOSMOS_ORIGIN}/dsa/fenwick-tree-bit-prefix-sums`,
    linkLabel: "CSCosmos: Fenwick Tree",
  },
  {
    id: "scc",
    label: "Strongly connected components",
    aliases: ["scc", "strongly connected components", "tarjan", "kosaraju"],
    href: `${CSCOSMOS_ORIGIN}/dsa/strongly-connected-components-graph-cycles`,
    linkLabel: "CSCosmos: SCCs & graph cycles",
  },
  {
    id: "matrix-exp",
    label: "Matrix exponentiation",
    aliases: [
      "matrix exponentiation",
      "matrix",
      "matrices",
      "fast exponentiation",
      "matrix multiplication",
    ],
    href: `${CSCOSMOS_ORIGIN}/dsa/matrix-exponentiation-fast-power`,
    linkLabel: "CSCosmos: Matrix Exponentiation",
  },
  {
    id: "string-dp",
    label: "String DP",
    aliases: ["string dp", "edit distance", "lcs"],
    href: `${CSCOSMOS_ORIGIN}/dsa/string-dynamic-programming-patterns`,
    linkLabel: "CSCosmos: String DP",
  },
  {
    id: "knapsack",
    label: "Knapsack & constrained DP",
    aliases: ["knapsack", "subset sum"],
    href: `${CSCOSMOS_ORIGIN}/dsa/knapsack-problem-constraints`,
    linkLabel: "CSCosmos: Knapsack",
  },
  {
    id: "geometry",
    label: "Computational geometry",
    aliases: ["geometry", "computational geometry"],
    href: `${CSCOSMOS_ORIGIN}/dsa/computational-geometry-points-lines`,
    linkLabel: "CSCosmos: Computational Geometry",
  },
  {
    id: "mst",
    label: "Minimum spanning tree",
    aliases: ["mst", "minimum spanning tree", "kruskal", "prim"],
    href: `${CSCOSMOS_ORIGIN}/dsa/minimum-spanning-tree-greedy-cuts`,
    linkLabel: "CSCosmos: MST & greedy cuts",
  },
];

function normalizeTagKey(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ALIAS_TO_TOPIC = new Map<string, PracticeTopic>();
for (const topic of PRACTICE_TOPICS) {
  for (const alias of topic.aliases) {
    const key = normalizeTagKey(alias);
    if (key && !ALIAS_TO_TOPIC.has(key)) ALIAS_TO_TOPIC.set(key, topic);
  }
}

export function lookupPracticeTopic(tag: string): PracticeTopic | null {
  return ALIAS_TO_TOPIC.get(normalizeTagKey(tag)) ?? null;
}

export function practiceLinkForTag(tag: string): {
  label: string;
  href: string;
  linkLabel: string;
} {
  const topic = lookupPracticeTopic(tag);
  if (topic) {
    return { label: topic.label, href: topic.href, linkLabel: topic.linkLabel };
  }
  const fallbackLabel = titleCaseWords(tag.trim().slice(0, 48)) || "Practice topics";
  return {
    label: fallbackLabel,
    href: CSCOSMOS_PRACTICE_FALLBACK_URL,
    linkLabel: "CSCosmos: Practice topics",
  };
}

/* -------------------------------------------------------------------------- */
/* Unified performance insights                                               */
/* -------------------------------------------------------------------------- */

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface PlatformDeltaSummary {
  platform: PerformancePlatform;
  handle: string;
  delta: number;
  date: string;
  rating: number | null;
}

export interface ProgressPoint {
  date: string;
  timestamp: number;
  rating: number;
  delta: number;
  contestName: string;
  /** 0–100 position on the shared time axis. */
  x: number;
  /** 0–100 normalized rating within this platform's range. */
  y: number;
}

export interface ProgressSeries {
  platform: PerformancePlatform;
  handle: string;
  color: string;
  minRating: number;
  maxRating: number;
  points: ProgressPoint[];
}

export interface ActivityBucket {
  key: string;
  label: string;
  start: string;
  count: number;
}

export interface InsightStrength {
  tag: string;
  count: number;
  share: number;
}

export interface PracticeGap {
  topicId: string;
  tag: string;
  count: number;
  reason: string;
  href: string;
  linkLabel: string;
}

export interface PerformanceRecommendation {
  id: string;
  title: string;
  detail: string;
  href?: string;
  linkLabel?: string;
}

export interface PerformanceInsights {
  stats: {
    linkedPlatforms: number;
    activePlatforms: number;
    totalContests: number;
    taggedProblems: number;
    bestRating: {
      platform: PerformancePlatform;
      handle: string;
      rating: number;
      rankTitle: string;
    } | null;
    bestContestRank: {
      platform: PerformancePlatform;
      handle: string;
      rank: number;
      contestName: string;
      date: string;
    } | null;
    peakAggregate: number | null;
    recentDeltas: PlatformDeltaSummary[];
    latestDelta: PlatformDeltaSummary | null;
  };
  strengths: InsightStrength[];
  gaps: PracticeGap[];
  activity: {
    last90Days: number;
    last365Days: number;
    weekly90: ActivityBucket[];
    monthly12: ActivityBucket[];
  };
  timeline: {
    from: string | null;
    to: string | null;
    series: ProgressSeries[];
  };
  recommendations: PerformanceRecommendation[];
  hasData: boolean;
  isEmpty: boolean;
}

function resolveNow(now: Date | number | string): number {
  if (now instanceof Date) {
    const ms = now.getTime();
    return Number.isFinite(ms) ? ms : Date.now();
  }
  if (typeof now === "number") return Number.isFinite(now) ? now : Date.now();
  if (typeof now === "string") {
    const ms = Date.parse(now);
    return Number.isFinite(ms) ? ms : Date.now();
  }
  return Date.now();
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function safeHistory(profile: PerformanceProfile): RatingPoint[] {
  if (!Array.isArray(profile.history)) return [];
  const points: RatingPoint[] = [];
  for (const raw of profile.history.slice(0, 60)) {
    if (!raw || typeof raw !== "object") continue;
    if (typeof raw.rating !== "number" || !Number.isFinite(raw.rating)) continue;
    const date = typeof raw.date === "string" ? raw.date : "";
    const ts = Date.parse(date);
    if (!Number.isFinite(ts)) continue;
    points.push({
      contestName: typeof raw.contestName === "string" ? raw.contestName : "Contest",
      date: new Date(ts).toISOString(),
      ...(typeof raw.rank === "number" && Number.isFinite(raw.rank) && raw.rank > 0
        ? { rank: raw.rank }
        : {}),
      rating: raw.rating,
      delta: typeof raw.delta === "number" && Number.isFinite(raw.delta) ? raw.delta : 0,
    });
  }
  points.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return points;
}

function platformOrder(platform: PerformancePlatform): number {
  return (PERFORMANCE_PLATFORMS as readonly string[]).indexOf(platform);
}

function formatBucketDay(ts: number): string {
  const date = new Date(ts);
  return `${MONTH_LABELS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

function buildWeeklyBuckets(timestamps: readonly number[], nowMs: number): ActivityBucket[] {
  const weeks = 13;
  const weekMs = 7 * DAY_MS;
  const oldestStart = nowMs - weeks * weekMs;
  const buckets: ActivityBucket[] = [];
  for (let index = 0; index < weeks; index += 1) {
    const start = oldestStart + index * weekMs;
    buckets.push({
      key: new Date(start).toISOString().slice(0, 10),
      label: formatBucketDay(start),
      start: new Date(start).toISOString().slice(0, 10),
      count: 0,
    });
  }
  for (const ts of timestamps) {
    if (ts > nowMs || ts < oldestStart) continue;
    const index = Math.min(weeks - 1, Math.floor((ts - oldestStart) / weekMs));
    buckets[index].count += 1;
  }
  return buckets;
}

function buildMonthlyBuckets(timestamps: readonly number[], nowMs: number): ActivityBucket[] {
  const nowDate = new Date(nowMs);
  const endYear = nowDate.getUTCFullYear();
  const endMonth = nowDate.getUTCMonth();
  const buckets: ActivityBucket[] = [];

  for (let offset = 11; offset >= 0; offset -= 1) {
    const monthDate = new Date(Date.UTC(endYear, endMonth - offset, 1));
    const year = monthDate.getUTCFullYear();
    const month = monthDate.getUTCMonth();
    const startMs = Date.UTC(year, month, 1);
    const endMs = Date.UTC(year, month + 1, 1);
    let count = 0;
    for (const ts of timestamps) {
      if (ts >= startMs && ts < endMs && ts <= nowMs) count += 1;
    }
    const monthNumber = String(month + 1).padStart(2, "0");
    buckets.push({
      key: `${year}-${monthNumber}`,
      label: MONTH_LABELS[month],
      start: new Date(startMs).toISOString().slice(0, 10),
      count,
    });
  }
  return buckets;
}

function aggregateStrengths(profiles: readonly PerformanceProfile[]): {
  strengths: InsightStrength[];
  topicCounts: Map<string, number>;
  totalCount: number;
} {
  const aggregated = new Map<string, { tag: string; count: number }>();
  let totalCount = 0;

  for (const profile of profiles) {
    const tags = profile.tagStats && typeof profile.tagStats === "object" ? profile.tagStats : {};
    for (const [rawTag, rawCount] of Object.entries(tags)) {
      if (typeof rawCount !== "number" || !Number.isFinite(rawCount) || rawCount <= 0) continue;
      const count = Math.round(rawCount);
      if (count <= 0) continue;
      const topic = lookupPracticeTopic(rawTag);
      const key = topic ? `topic:${topic.id}` : `tag:${normalizeTagKey(rawTag)}`;
      const tag = topic ? topic.label : titleCaseWords(rawTag.trim().slice(0, 48));
      if (!tag) continue;
      totalCount += count;
      const existing = aggregated.get(key);
      if (existing) existing.count += count;
      else aggregated.set(key, { tag, count });
    }
  }

  const strengths = [...aggregated.values()]
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 5)
    .map((entry) => ({
      tag: entry.tag,
      count: entry.count,
      share: totalCount > 0 ? round2((entry.count / totalCount) * 100) / 100 : 0,
    }));

  const topicCounts = new Map<string, number>();
  for (const [key, value] of aggregated) {
    if (key.startsWith("topic:")) topicCounts.set(key.slice(6), value.count);
  }

  return { strengths, topicCounts, totalCount };
}

function buildGaps(
  topicCounts: Map<string, number>,
  totalCount: number,
): PracticeGap[] {
  return PRACTICE_TOPICS.map((topic, order) => ({
    topic,
    order,
    count: topicCounts.get(topic.id) ?? 0,
  }))
    .sort((a, b) => a.count - b.count || a.order - b.order)
    .slice(0, 4)
    .map(({ topic, count }) => {
      let reason: string;
      if (totalCount === 0) {
        reason = "No tag data yet — a good first topic to practice.";
      } else if (count === 0) {
        reason = "Not in your solved-problem tags yet — add it to your practice queue.";
      } else {
        reason = `Only ${count} solved ${count === 1 ? "problem" : "problems"} tagged so far — lighter than your strengths.`;
      }
      return {
        topicId: topic.id,
        tag: topic.label,
        count,
        reason,
        href: topic.href,
        linkLabel: topic.linkLabel,
      };
    });
}

function buildRecommendations(input: {
  linkedPlatforms: number;
  totalContests: number;
  last90Days: number;
  hasTagData: boolean;
  strengths: readonly InsightStrength[];
  gaps: readonly PracticeGap[];
  recentDeltas: readonly PlatformDeltaSummary[];
}): PerformanceRecommendation[] {
  if (input.linkedPlatforms === 0) {
    return [
      {
        id: "add-handle",
        title: "Add a handle to start your performance view",
        detail:
          "Pick a platform and enter a public handle to chart rating progress, contest frequency, and practice gaps. No account required.",
      },
    ];
  }

  const recs: PerformanceRecommendation[] = [];
  const negative = input.recentDeltas.find((entry) => entry.delta < 0);
  const topGap = input.gaps[0];

  if (negative) {
    recs.push({
      id: "recover",
      title: `Turn recent losses on ${PERFORMANCE_PLATFORM_META[negative.platform].label} into practice`,
      detail: `Your latest ${PERFORMANCE_PLATFORM_META[negative.platform].label} contest moved ${negative.delta} points. Repair fundamentals before grinding new topics.`,
      ...(topGap ? { href: topGap.href, linkLabel: topGap.linkLabel } : {}),
    });
  } else if (input.totalContests > 0) {
    recs.push({
      id: "momentum",
      title: "Keep your contest rhythm",
      detail: `${input.totalContests} rated ${input.totalContests === 1 ? "contest" : "contests"} tracked across your linked platforms. Schedule the next round while your form is steady.`,
    });
  }

  if (input.totalContests === 0) {
    recs.push({
      id: "first-contest",
      title: "Contest history will appear after your next rated round",
      detail:
        "Your handle is linked, but no rated contests are available yet. Open a platform's contest list and join a live round.",
      href: "/contests",
      linkLabel: "Browse contests",
    });
  }

  if (topGap) {
    recs.push({
      id: "practice-gap",
      title: `Practice ${topGap.tag} next`,
      detail: topGap.reason,
      href: topGap.href,
      linkLabel: topGap.linkLabel,
    });
  }

  if (!input.hasTagData) {
    recs.push({
      id: "tag-data",
      title: "Unlock tag-level insights",
      detail:
        "Codeforces and LeetCode expose solved-problem tags. Link one of those handles to see strengths and gaps by topic.",
    });
  } else if (input.strengths.length > 0) {
    const topStrength = input.strengths[0];
    recs.push({
      id: "strength",
      title: `Lean into ${topStrength.tag}`,
      detail: `${topStrength.count} solved ${topStrength.count === 1 ? "problem" : "problems"} tagged in your strongest area. Use it to bank quick solves in the next round.`,
    });
  }

  if (input.totalContests > 0 && input.last90Days <= 1) {
    recs.push({
      id: "cadence",
      title: "Add one contest in the next two weeks",
      detail: `Only ${input.last90Days} rated ${input.last90Days === 1 ? "contest" : "contests"} in the last 90 days. A regular cadence keeps rating changes meaningful.`,
      href: "/contests",
      linkLabel: "Browse contests",
    });
  }

  return recs.slice(0, 4);
}

export function buildPerformanceInsights(
  profiles: readonly PerformanceProfile[],
  now: Date | number | string = Date.now(),
): PerformanceInsights {
  const nowMs = resolveNow(now);
  const validProfiles = (Array.isArray(profiles) ? profiles : []).filter(
    (profile): profile is PerformanceProfile =>
      Boolean(
        profile &&
          typeof profile === "object" &&
          isPerformancePlatform(profile.platform) &&
          typeof profile.handle === "string",
      ),
  );

  const orderedProfiles = [...validProfiles].sort(
    (a, b) => platformOrder(a.platform) - platformOrder(b.platform),
  );

  const normalizedProfiles = orderedProfiles.map((profile) => ({
    profile,
    history: safeHistory(profile).filter((point) => Date.parse(point.date) <= nowMs),
  }));

  let totalContests = 0;
  let activePlatforms = 0;
  let taggedProblems = 0;
  let peakAggregate = 0;
  let hasPeak = false;
  let bestRating: PerformanceInsights["stats"]["bestRating"] = null;
  let bestContestRank: PerformanceInsights["stats"]["bestContestRank"] = null;
  const recentDeltas: PlatformDeltaSummary[] = [];
  const allTimestamps: number[] = [];
  let hasData = false;

  for (const { profile, history } of normalizedProfiles) {
    const contestsCount = Math.max(
      clampNonNegativeInt(finiteNumber(profile.contestsCount)),
      history.length,
    );
    totalContests += contestsCount;
    if (
      (typeof profile.rating === "number" && Number.isFinite(profile.rating)) ||
      contestsCount > 0 ||
      history.length > 0
    ) {
      activePlatforms += 1;
      hasData = true;
    }

    const tags = profile.tagStats && typeof profile.tagStats === "object" ? profile.tagStats : {};
    for (const count of Object.values(tags)) {
      if (typeof count === "number" && Number.isFinite(count) && count > 0) {
        taggedProblems += Math.round(count);
        hasData = true;
      }
    }

    const rating = finiteNumber(profile.rating);
    if (rating !== null) {
      if (
        !bestRating ||
        rating > bestRating.rating ||
        (rating === bestRating.rating &&
          platformOrder(profile.platform) < platformOrder(bestRating.platform))
      ) {
        bestRating = {
          platform: profile.platform,
          handle: profile.handle,
          rating,
          rankTitle: boundedText(profile.rankTitle, "Unrated", 80),
        };
      }
    }

    const peak = finiteNumber(profile.maxRating) ?? rating;
    if (peak !== null) {
      peakAggregate += peak;
      hasPeak = true;
    }

    if (history.length > 0) {
      const last = history[history.length - 1];
      recentDeltas.push({
        platform: profile.platform,
        handle: profile.handle,
        delta: last.delta,
        date: last.date,
        rating: last.rating,
      });
      for (const point of history) {
        const ts = Date.parse(point.date);
        if (Number.isFinite(ts) && ts <= nowMs) allTimestamps.push(ts);
        if (
          typeof point.rank === "number" &&
          Number.isFinite(point.rank) &&
          point.rank > 0 &&
          (!bestContestRank || point.rank < bestContestRank.rank)
        ) {
          bestContestRank = {
            platform: profile.platform,
            handle: profile.handle,
            rank: Math.floor(point.rank),
            contestName: point.contestName,
            date: point.date,
          };
        }
      }
    }
  }

  recentDeltas.sort(
    (a, b) =>
      Date.parse(b.date) - Date.parse(a.date) ||
      platformOrder(a.platform) - platformOrder(b.platform),
  );

  const { strengths, topicCounts, totalCount } = aggregateStrengths(
    normalizedProfiles.map((entry) => entry.profile),
  );
  const gaps = buildGaps(topicCounts, totalCount);

  const last90Days = allTimestamps.filter((ts) => ts >= nowMs - 90 * DAY_MS).length;
  const last365Days = allTimestamps.filter((ts) => ts >= nowMs - 365 * DAY_MS).length;
  const weekly90 = buildWeeklyBuckets(allTimestamps, nowMs);
  const monthly12 = buildMonthlyBuckets(allTimestamps, nowMs);

  const datedSeries = normalizedProfiles
    .map(({ profile, history }) => {
      const points = history
        .map((point) => ({
          point,
          ts: Date.parse(point.date),
        }))
        .filter((entry) => Number.isFinite(entry.ts) && entry.ts <= nowMs);
      if (points.length === 0) return null;
      const minRating = Math.min(...points.map((entry) => entry.point.rating));
      const maxRating = Math.max(...points.map((entry) => entry.point.rating));
      return { profile, points, minRating, maxRating };
    })
    .filter(
      (
        entry,
      ): entry is {
        profile: PerformanceProfile;
        points: { point: RatingPoint; ts: number }[];
        minRating: number;
        maxRating: number;
      } => entry !== null,
    );

  const seriesTimestamps = datedSeries.flatMap((entry) =>
    entry.points.map((point) => point.ts),
  );
  const minTs = seriesTimestamps.length > 0 ? Math.min(...seriesTimestamps) : null;
  const maxTs = seriesTimestamps.length > 0 ? Math.max(...seriesTimestamps) : null;

  const series: ProgressSeries[] = datedSeries.map((entry) => {
    const ratingRange = entry.maxRating - entry.minRating;
    return {
      platform: entry.profile.platform,
      handle: entry.profile.handle,
      color: PERFORMANCE_PLATFORM_META[entry.profile.platform].color,
      minRating: entry.minRating,
      maxRating: entry.maxRating,
      points: entry.points.map(({ point, ts }) => {
        const x =
          minTs === null || maxTs === null || minTs === maxTs
            ? 50
            : ((ts - minTs) / (maxTs - minTs)) * 100;
        const y =
          ratingRange === 0
            ? 50
            : ((point.rating - entry.minRating) / ratingRange) * 100;
        return {
          date: point.date,
          timestamp: ts,
          rating: point.rating,
          delta: point.delta,
          contestName: point.contestName,
          x: round2(x),
          y: round2(y),
        };
      }),
    };
  });

  const recommendations = buildRecommendations({
    linkedPlatforms: normalizedProfiles.length,
    totalContests,
    last90Days,
    hasTagData: totalCount > 0,
    strengths,
    gaps,
    recentDeltas,
  });

  return {
    stats: {
      linkedPlatforms: normalizedProfiles.length,
      activePlatforms,
      totalContests,
      taggedProblems,
      bestRating,
      bestContestRank,
      peakAggregate: hasPeak ? peakAggregate : null,
      recentDeltas,
      latestDelta: recentDeltas[0] ?? null,
    },
    strengths,
    gaps,
    activity: {
      last90Days,
      last365Days,
      weekly90,
      monthly12,
    },
    timeline: {
      from: minTs !== null ? new Date(minTs).toISOString() : null,
      to: maxTs !== null ? new Date(maxTs).toISOString() : null,
      series,
    },
    recommendations,
    hasData,
    isEmpty: normalizedProfiles.length === 0,
  };
}

export function formatRatingDelta(delta: number): string {
  if (!Number.isFinite(delta)) return "0";
  const rounded = Math.round(delta);
  const normalized = rounded === 0 ? 0 : rounded;
  return normalized > 0 ? `+${normalized}` : `${normalized}`;
}
