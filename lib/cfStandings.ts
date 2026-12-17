/**
 * Server-side Codeforces standings + contest lookup helpers for watch rooms.
 *
 * All upstream requests are pinned to https://codeforces.com, use an 8s
 * AbortController timeout, forbid redirects, and send a safe User-Agent.
 * Successful standings responses are cached in memory for 10s (keyed by
 * contestId + sorted handles) with in-flight promise deduplication. Nothing in
 * this module ever throws raw upstream/network errors to callers.
 */

import {
  normalizeContestId,
  normalizeHandleList,
} from "./watchRooms";

export const CF_API_ORIGIN = "https://codeforces.com";
export const CF_STANDINGS_PATH = "/api/contest.standings";
export const CF_CONTEST_LIST_PATH = "/api/contest.list";
export const CF_API_TIMEOUT_MS = 8_000;
export const CF_STANDINGS_TIMEOUT_MS = CF_API_TIMEOUT_MS;
export const CF_STANDINGS_CACHE_TTL_MS = 10_000;
export const CF_STANDINGS_CACHE_MAX_ENTRIES = 50;
export const CF_CONTEST_LIST_CACHE_TTL_MS = 10 * 60_000;
export const CF_STANDINGS_PAGE_SIZE = 100;
export const CF_STANDINGS_FALLBACK_COUNT = 10_000;
export const CF_API_USER_AGENT =
  "ContestRadar/1.0 (+https://contestradar.vercel.app)";

const POSTGRES_INT_MAX = 2_147_483_647;

export type ContestStandingsErrorCode = "rate_limited" | "unavailable" | "invalid";

export const STANDINGS_ERROR_MESSAGES: Record<
  ContestStandingsErrorCode,
  string
> = {
  rate_limited:
    "Codeforces is rate limiting standings requests. Try again in a moment.",
  unavailable: "Live standings are temporarily unavailable.",
  invalid: "That Codeforces contest could not be found.",
};

export type StandingsProblem = {
  index: string;
  name: string;
  rating: number | null;
  tags: string[];
};

export type ProblemResultCell = {
  points: number;
  attempts: number;
  solved: boolean;
  timeSeconds: number | null;
};

export type StandingsRow = {
  handle: string;
  rank: number | null;
  points: number;
  penalty: number;
  solvedCount: number;
  problemResults: Record<string, ProblemResultCell>;
};

export type StandingsRowWithDelta = StandingsRow & {
  /** previous rank minus current rank; positive means the row moved up. */
  rankDelta: number | null;
  /** solvedCount change since the previous snapshot (never negative here). */
  solvedDelta: number;
};

export type StandingsContestMeta = {
  id: number;
  name: string;
  startTimeSeconds: number | null;
  durationSeconds: number | null;
};

export type ContestStandingsSuccess = {
  ok: true;
  contest: StandingsContestMeta;
  problems: StandingsProblem[];
  rows: StandingsRow[];
  fetchedAt: string;
};

export type ContestStandingsFailure = {
  ok: false;
  code: ContestStandingsErrorCode;
  error: string;
};

export type ContestStandingsResult =
  | ContestStandingsSuccess
  | ContestStandingsFailure;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type FetchStandingsOptions = {
  fetchImpl?: FetchLike;
  /** Clock returning epoch milliseconds; defaults to Date.now. */
  now?: () => number;
  timeoutMs?: number;
  cacheTtlMs?: number;
};

export type CfContestInfo = {
  id: number;
  name: string;
  startTimeSeconds: number;
  durationSeconds: number;
};

export type CfContestLookupErrorCode = "not_found" | "rate_limited" | "unavailable";

export const CONTEST_LOOKUP_ERROR_MESSAGES: Record<
  CfContestLookupErrorCode,
  string
> = {
  not_found: "Codeforces contest not found. Check the contest ID and try again.",
  rate_limited:
    "Codeforces is rate limiting contest lookups. Try again in a moment.",
  unavailable:
    "Could not look up that Codeforces contest right now. Try again shortly.",
};

export type CfContestLookupResult =
  | { ok: true; contest: CfContestInfo }
  | { ok: false; code: CfContestLookupErrorCode; error: string };

type ContestCatalogResult =
  | { ok: true; contests: CfContestInfo[] }
  | { ok: false; code: CfContestLookupErrorCode; error: string };

// ---------------------------------------------------------------------------
// Small validation helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function makeFailure(code: ContestStandingsErrorCode): ContestStandingsFailure {
  return { ok: false, code, error: STANDINGS_ERROR_MESSAGES[code] };
}

// ---------------------------------------------------------------------------
// Error mapping
// ---------------------------------------------------------------------------

/**
 * Maps a Codeforces `FAILED` comment and/or HTTP status to a friendly failure.
 * Never surfaces raw upstream text to clients.
 */
export function mapCodeforcesFailure(
  comment?: string | null,
  httpStatus?: number,
): ContestStandingsFailure {
  const normalized = (comment ?? "").toLowerCase();

  if (
    httpStatus === 429 ||
    /rate limit|too many requests|call limit|requests limit/.test(normalized)
  ) {
    return makeFailure("rate_limited");
  }

  if (
    /not found|no such contest|doesn't exist|does not exist|invalid contest|contest.*invalid/.test(
      normalized,
    )
  ) {
    return makeFailure("invalid");
  }

  if (httpStatus === 400 || httpStatus === 404) {
    return makeFailure("invalid");
  }

  return makeFailure("unavailable");
}

// ---------------------------------------------------------------------------
// Request builders (fixed origin, normalized query parameters)
// ---------------------------------------------------------------------------

/** Primary filtered query: contestId, from=1, count=100, semicolon handles. */
export function buildStandingsRequestUrl(
  contestId: number,
  handles: readonly string[],
): string {
  const normalizedContestId = normalizeContestId(contestId) ?? Math.trunc(contestId);
  const normalizedHandles = normalizeHandleList(handles);
  const params = new URLSearchParams();
  params.set("contestId", String(normalizedContestId));
  params.set("from", "1");
  params.set("count", String(CF_STANDINGS_PAGE_SIZE));
  params.set("handles", normalizedHandles.join(";"));
  return `${CF_API_ORIGIN}${CF_STANDINGS_PATH}?${params.toString()}`;
}

/** Bounded single-page fallback: contestId, from=1, count=10000. */
export function buildFallbackStandingsRequestUrl(contestId: number): string {
  const normalizedContestId = normalizeContestId(contestId) ?? Math.trunc(contestId);
  const params = new URLSearchParams();
  params.set("contestId", String(normalizedContestId));
  params.set("from", "1");
  params.set("count", String(CF_STANDINGS_FALLBACK_COUNT));
  return `${CF_API_ORIGIN}${CF_STANDINGS_PATH}?${params.toString()}`;
}

/**
 * Current Codeforces public regular-contest mode: the API docs specify exactly
 * one query parameter (contestId) for anonymous standings requests.
 */
export function buildPublicStandingsRequestUrl(contestId: number): string {
  const normalizedContestId = normalizeContestId(contestId) ?? Math.trunc(contestId);
  const params = new URLSearchParams();
  params.set("contestId", String(normalizedContestId));
  return `${CF_API_ORIGIN}${CF_STANDINGS_PATH}?${params.toString()}`;
}

export function buildContestListUrl(): string {
  return `${CF_API_ORIGIN}${CF_CONTEST_LIST_PATH}?gym=false`;
}

// ---------------------------------------------------------------------------
// Pure normalization / parsing
// ---------------------------------------------------------------------------

function parseProblems(rawProblems: unknown): StandingsProblem[] {
  if (!Array.isArray(rawProblems)) return [];
  return rawProblems.map((item, position) => {
    const record = isRecord(item) ? item : {};
    const index =
      typeof record.index === "string" && record.index.trim().length > 0
        ? record.index.trim()
        : String(position + 1);
    const name = typeof record.name === "string" ? record.name : "";
    const rating = finiteNumber(record.rating);
    const tags = Array.isArray(record.tags)
      ? record.tags.filter((tag): tag is string => typeof tag === "string")
      : [];
    return { index, name, rating, tags };
  });
}

function parseContestMeta(
  rawContest: unknown,
  fallbackContestId: number | undefined,
): StandingsContestMeta {
  const record = isRecord(rawContest) ? rawContest : {};
  const id = finiteNumber(record.id);
  return {
    id: id !== null ? id : (fallbackContestId ?? 0),
    name: typeof record.name === "string" ? record.name : "",
    startTimeSeconds: finiteNumber(record.startTimeSeconds),
    durationSeconds: finiteNumber(record.durationSeconds),
  };
}

function parseProblemResults(
  rawResults: unknown,
  problems: readonly StandingsProblem[],
): { problemResults: Record<string, ProblemResultCell>; solvedCount: number } {
  const cells = Array.isArray(rawResults) ? rawResults : [];
  const problemResults: Record<string, ProblemResultCell> = {};
  let solvedCount = 0;

  for (let index = 0; index < problems.length; index += 1) {
    const problem = problems[index];
    if (!problem) continue;
    const rawCell = cells[index];
    const cell = isRecord(rawCell) ? rawCell : {};
    const rawPoints = finiteNumber(cell.points);
    const points = rawPoints !== null && rawPoints > 0 ? rawPoints : 0;
    const rawAttempts = finiteNumber(cell.rejectedAttemptCount);
    const attempts =
      rawAttempts !== null && rawAttempts > 0 ? Math.floor(rawAttempts) : 0;
    const rawBest = finiteNumber(cell.bestSubmissionTimeSeconds);
    const timeSeconds = rawBest !== null && rawBest >= 0 ? rawBest : null;
    const solved = points > 0 || timeSeconds !== null;

    problemResults[problem.index] = {
      points,
      attempts,
      solved,
      timeSeconds,
    };
    if (solved) solvedCount += 1;
  }

  return { problemResults, solvedCount };
}

function compareStandingsRows(a: StandingsRow, b: StandingsRow): number {
  if (a.rank !== null && b.rank !== null) {
    if (a.rank !== b.rank) return a.rank - b.rank;
  } else if (a.rank !== null) {
    return -1;
  } else if (b.rank !== null) {
    return 1;
  }
  return a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0;
}

/**
 * Normalizes a Codeforces `contest.standings` payload down to the requested
 * handles. Rows are matched case-insensitively through `party.members`; team
 * rows with multiple requested members produce one row per requested handle.
 */
export function parseCodeforcesStandingsPayload(
  payload: unknown,
  requestedHandles: readonly string[],
  options: { contestId?: number; fetchedAt?: string } = {},
): ContestStandingsResult {
  if (!isRecord(payload)) return makeFailure("unavailable");
  if (payload.status === "FAILED") {
    return mapCodeforcesFailure(
      typeof payload.comment === "string" ? payload.comment : undefined,
    );
  }
  if (payload.status !== "OK") return makeFailure("unavailable");

  const result = payload.result;
  if (!isRecord(result) || !Array.isArray(result.rows)) {
    return makeFailure("unavailable");
  }

  const wanted = new Set(normalizeHandleList(requestedHandles));
  const problems = parseProblems(result.problems);
  const contest = parseContestMeta(result.contest, options.contestId);
  const seenHandles = new Set<string>();
  const rows: StandingsRow[] = [];

  for (const rawRow of result.rows) {
    if (!isRecord(rawRow)) continue;
    const party = isRecord(rawRow.party) ? rawRow.party : {};
    const members = Array.isArray(party.members) ? party.members : [];

    const matchedHandles: string[] = [];
    for (const rawMember of members) {
      if (!isRecord(rawMember) || typeof rawMember.handle !== "string") continue;
      const matched = normalizeHandleList([rawMember.handle])[0];
      if (matched && wanted.has(matched) && !matchedHandles.includes(matched)) {
        matchedHandles.push(matched);
      }
    }
    if (matchedHandles.length === 0) continue;

    const rawRank = finiteNumber(rawRow.rank);
    const rank = rawRank !== null && rawRank > 0 ? rawRank : null;
    const points = finiteNumber(rawRow.points) ?? 0;
    const penalty = finiteNumber(rawRow.penalty) ?? 0;
    const { problemResults, solvedCount } = parseProblemResults(
      rawRow.problemResults,
      problems,
    );

    for (const handle of matchedHandles) {
      if (seenHandles.has(handle)) continue;
      seenHandles.add(handle);
      rows.push({
        handle,
        rank,
        points,
        penalty,
        solvedCount,
        problemResults: { ...problemResults },
      });
    }
  }

  rows.sort(compareStandingsRows);

  return {
    ok: true,
    contest,
    problems,
    rows,
    fetchedAt: options.fetchedAt ?? new Date().toISOString(),
  };
}

/**
 * Adds rank/solved deltas against a previous standings snapshot. `rankDelta` is
 * previous rank minus current rank (positive = moved up); rows without a usable
 * previous rank get null. `solvedDelta` is 0 for newly seen handles.
 */
export function diffStandings(
  previous: readonly StandingsRow[] | null | undefined,
  current: readonly StandingsRow[],
): StandingsRowWithDelta[] {
  const previousByHandle = new Map<string, StandingsRow>();
  for (const row of previous ?? []) {
    const key = normalizeHandleList([row.handle])[0] ?? row.handle.trim().toLowerCase();
    if (key && !previousByHandle.has(key)) previousByHandle.set(key, row);
  }

  return current.map((row) => {
    const key = normalizeHandleList([row.handle])[0] ?? row.handle.trim().toLowerCase();
    const prev = previousByHandle.get(key);
    const rankDelta =
      prev &&
      typeof prev.rank === "number" &&
      Number.isFinite(prev.rank) &&
      typeof row.rank === "number" &&
      Number.isFinite(row.rank)
        ? prev.rank - row.rank
        : null;
    const solvedDelta = prev ? row.solvedCount - prev.solvedCount : 0;
    return { ...row, rankDelta, solvedDelta };
  });
}

// ---------------------------------------------------------------------------
// Contest list parsing / lookup
// ---------------------------------------------------------------------------

export function parseContestListPayload(
  payload: unknown,
): { ok: true; contests: CfContestInfo[] } | ContestStandingsFailure {
  if (!isRecord(payload)) return makeFailure("unavailable");
  if (payload.status === "FAILED") {
    return mapCodeforcesFailure(
      typeof payload.comment === "string" ? payload.comment : undefined,
    );
  }
  if (payload.status !== "OK" || !Array.isArray(payload.result)) {
    return makeFailure("unavailable");
  }

  const seen = new Set<number>();
  const contests: CfContestInfo[] = [];

  for (const item of payload.result) {
    if (!isRecord(item)) continue;
    const id = finiteNumber(item.id);
    const start = finiteNumber(item.startTimeSeconds);
    const duration = finiteNumber(item.durationSeconds);
    if (
      id === null ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      id > POSTGRES_INT_MAX
    ) {
      continue;
    }
    if (typeof item.name !== "string" || item.name.trim().length === 0) continue;
    if (start === null || start <= 0) continue;
    if (duration === null || duration <= 0) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    contests.push({
      id,
      name: item.name,
      startTimeSeconds: start,
      durationSeconds: duration,
    });
  }

  return { ok: true, contests };
}

export function findContestById(
  contests: readonly CfContestInfo[],
  contestId: number,
): CfContestInfo | null {
  const normalized = normalizeContestId(contestId);
  if (normalized === null) return null;
  return contests.find((contest) => contest.id === normalized) ?? null;
}

// ---------------------------------------------------------------------------
// In-memory caches (per server instance)
// ---------------------------------------------------------------------------

type StandingsCacheEntry = {
  expiresAt: number;
  result: ContestStandingsSuccess;
};

const standingsCache = new Map<string, StandingsCacheEntry>();
const inFlightStandings = new Map<string, Promise<ContestStandingsResult>>();

let contestListCache: { expiresAt: number; contests: CfContestInfo[] } | null =
  null;
let inFlightContestList: Promise<ContestCatalogResult> | null = null;

/** Clears standings and contest-list caches/in-flight maps (for tests). */
export function resetStandingsCache(): void {
  standingsCache.clear();
  inFlightStandings.clear();
  contestListCache = null;
  inFlightContestList = null;
}

export function resetContestListCache(): void {
  contestListCache = null;
  inFlightContestList = null;
}

export function getStandingsCacheSize(): number {
  return standingsCache.size;
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

function resolveFetchOptions(
  input: FetchLike | FetchStandingsOptions | undefined,
  defaultCacheTtlMs: number,
): {
  fetchImpl: FetchLike;
  nowMs: () => number;
  timeoutMs: number;
  cacheTtlMs: number;
} {
  if (typeof input === "function") {
    return {
      fetchImpl: input,
      nowMs: () => Date.now(),
      timeoutMs: CF_API_TIMEOUT_MS,
      cacheTtlMs: defaultCacheTtlMs,
    };
  }
  const options = input ?? {};
  return {
    fetchImpl:
      options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init)),
    nowMs: options.now ?? (() => Date.now()),
    timeoutMs: options.timeoutMs ?? CF_API_TIMEOUT_MS,
    cacheTtlMs: options.cacheTtlMs ?? defaultCacheTtlMs,
  };
}

type RawPayloadResult =
  | { ok: true; payload: unknown }
  | {
      ok: false;
      code: ContestStandingsErrorCode;
      error: string;
      appFailure: boolean;
    };

async function requestCodeforcesPayload(
  url: string,
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<RawPayloadResult> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    Math.max(1, Math.floor(timeoutMs)),
  );

  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        redirect: "error",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "User-Agent": CF_API_USER_AGENT,
        },
        signal: controller.signal,
      });
    } catch {
      return { ...makeFailure("unavailable"), appFailure: false };
    }

    let payload: unknown = null;
    let parsed = false;
    try {
      payload = await response.json();
      parsed = true;
    } catch {
      parsed = false;
    }

    if (response.status === 429) {
      return { ...makeFailure("rate_limited"), appFailure: false };
    }

    if (isRecord(payload) && payload.status === "FAILED") {
      const failure = mapCodeforcesFailure(
        typeof payload.comment === "string" ? payload.comment : undefined,
        response.status,
      );
      return {
        ...failure,
        appFailure: failure.code !== "rate_limited",
      };
    }

    if (!response.ok) {
      const failure = mapCodeforcesFailure(undefined, response.status);
      return { ...failure, appFailure: false };
    }

    if (!parsed) {
      return { ...makeFailure("unavailable"), appFailure: false };
    }

    return { ok: true, payload };
  } finally {
    clearTimeout(timer);
  }
}

function toFailure(raw: {
  code: ContestStandingsErrorCode;
  error: string;
}): ContestStandingsFailure {
  return { ok: false, code: raw.code, error: raw.error };
}

function lookupFailure(
  code: ContestStandingsErrorCode | "not_found",
): { ok: false; code: CfContestLookupErrorCode; error: string } {
  const mapped: CfContestLookupErrorCode =
    code === "rate_limited"
      ? "rate_limited"
      : code === "invalid" || code === "not_found"
        ? "not_found"
        : "unavailable";
  return {
    ok: false,
    code: mapped,
    error: CONTEST_LOOKUP_ERROR_MESSAGES[mapped],
  };
}

function storeStandingsCache(
  key: string,
  entry: StandingsCacheEntry,
  nowValue: number,
): void {
  for (const [existingKey, existingEntry] of standingsCache) {
    if (existingEntry.expiresAt <= nowValue) standingsCache.delete(existingKey);
  }
  standingsCache.delete(key);
  while (standingsCache.size >= CF_STANDINGS_CACHE_MAX_ENTRIES) {
    const oldestKey = standingsCache.keys().next().value;
    if (oldestKey === undefined) break;
    standingsCache.delete(oldestKey);
  }
  standingsCache.set(key, entry);
}

async function fetchStandingsChain(
  contestId: number,
  handles: readonly string[],
  fetchImpl: FetchLike,
  timeoutMs: number,
  fetchedAt: string,
): Promise<ContestStandingsResult> {
  const parseOptions = { contestId, fetchedAt };

  // 1. Filtered request with handles (semicolon-separated) + bounded page.
  const primary = await requestCodeforcesPayload(
    buildStandingsRequestUrl(contestId, handles),
    fetchImpl,
    timeoutMs,
  );
  if (primary.ok) {
    return parseCodeforcesStandingsPayload(primary.payload, handles, parseOptions);
  }
  if (!primary.appFailure) return toFailure(primary);

  // 2. Bounded single-page full standings fallback, then filter locally.
  const fallback = await requestCodeforcesPayload(
    buildFallbackStandingsRequestUrl(contestId),
    fetchImpl,
    timeoutMs,
  );
  if (fallback.ok) {
    return parseCodeforcesStandingsPayload(fallback.payload, handles, parseOptions);
  }
  if (!fallback.appFailure) return toFailure(fallback);

  // 3. Public anonymous regular-contest mode: exactly one query parameter.
  const publicMode = await requestCodeforcesPayload(
    buildPublicStandingsRequestUrl(contestId),
    fetchImpl,
    timeoutMs,
  );
  if (publicMode.ok) {
    return parseCodeforcesStandingsPayload(publicMode.payload, handles, parseOptions);
  }
  return toFailure(publicMode);
}

/**
 * Fetches and normalizes standings for a contest filtered to `handles`.
 * Never throws: all failures map to `{ ok: false, code, error }`.
 */
export async function fetchContestStandings(
  contestId: number,
  handles: readonly string[],
  fetchImplOrOptions?: FetchLike | FetchStandingsOptions,
): Promise<ContestStandingsResult> {
  const normalizedContestId = normalizeContestId(contestId);
  if (normalizedContestId === null) return makeFailure("invalid");

  const normalizedHandles = normalizeHandleList(handles);
  if (normalizedHandles.length === 0) {
    return {
      ok: false,
      code: "invalid",
      error: "No valid Codeforces handles were provided.",
    };
  }

  const { fetchImpl, nowMs, timeoutMs, cacheTtlMs } = resolveFetchOptions(
    fetchImplOrOptions,
    CF_STANDINGS_CACHE_TTL_MS,
  );
  const key = `${normalizedContestId}:${normalizedHandles.join(",")}`;
  const nowValue = nowMs();

  const cached = standingsCache.get(key);
  if (cached) {
    if (cached.expiresAt > nowValue) return cached.result;
    standingsCache.delete(key);
  }

  const existing = inFlightStandings.get(key);
  if (existing) return existing;

  const pending = (async (): Promise<ContestStandingsResult> => {
    const fetchedAt = new Date(nowMs()).toISOString();
    let result: ContestStandingsResult;
    try {
      result = await fetchStandingsChain(
        normalizedContestId,
        normalizedHandles,
        fetchImpl,
        timeoutMs,
        fetchedAt,
      );
    } catch {
      result = makeFailure("unavailable");
    }
    if (result.ok && cacheTtlMs > 0) {
      storeStandingsCache(
        key,
        { expiresAt: nowMs() + cacheTtlMs, result },
        nowMs(),
      );
    }
    return result;
  })().finally(() => {
    inFlightStandings.delete(key);
  });

  inFlightStandings.set(key, pending);
  return pending;
}

async function loadContestCatalog(
  fetchImpl: FetchLike,
  timeoutMs: number,
  nowMs: () => number,
  cacheTtlMs: number,
): Promise<ContestCatalogResult> {
  const nowValue = nowMs();
  if (contestListCache && contestListCache.expiresAt > nowValue) {
    return { ok: true, contests: contestListCache.contests };
  }

  if (!inFlightContestList) {
    inFlightContestList = (async (): Promise<ContestCatalogResult> => {
      const raw = await requestCodeforcesPayload(
        buildContestListUrl(),
        fetchImpl,
        timeoutMs,
      );
      if (!raw.ok) return lookupFailure(raw.code);

      const parsed = parseContestListPayload(raw.payload);
      if (!parsed.ok) return lookupFailure(parsed.code);

      if (cacheTtlMs > 0) {
        contestListCache = {
          expiresAt: nowMs() + cacheTtlMs,
          contests: parsed.contests,
        };
      }
      return { ok: true, contests: parsed.contests };
    })().finally(() => {
      inFlightContestList = null;
    });
  }

  return inFlightContestList;
}

/**
 * Resolves a Codeforces contest id (name, start, duration) from the contest
 * list. The catalog is cached in memory for 10 minutes per server instance.
 */
export async function fetchCodeforcesContestInfo(
  contestId: number,
  fetchImplOrOptions?: FetchLike | FetchStandingsOptions,
): Promise<CfContestLookupResult> {
  const normalizedId = normalizeContestId(contestId);
  if (normalizedId === null) return lookupFailure("not_found");

  const { fetchImpl, nowMs, timeoutMs, cacheTtlMs } = resolveFetchOptions(
    fetchImplOrOptions,
    CF_CONTEST_LIST_CACHE_TTL_MS,
  );

  let catalog: ContestCatalogResult;
  try {
    catalog = await loadContestCatalog(fetchImpl, timeoutMs, nowMs, cacheTtlMs);
  } catch {
    return lookupFailure("unavailable");
  }
  if (!catalog.ok) return catalog;

  const contest = findContestById(catalog.contests, normalizedId);
  if (!contest) return lookupFailure("not_found");
  return { ok: true, contest };
}
