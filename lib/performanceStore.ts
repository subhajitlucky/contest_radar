import type { QueryResult, QueryResultRow } from "pg";
import { getPool, isDatabaseConfigured } from "./db";
import {
  PERFORMANCE_CACHE_TTL_MS,
  PERFORMANCE_PLATFORM_META,
  PERFORMANCE_PLATFORMS,
  coercePerformanceProfile,
  fetchPlatformProfile,
  isCacheFresh,
  isPerformancePlatform,
  normalizeHandle,
  validatePerformanceHandle,
  type AdapterErrorType,
  type CodeforcesLegacyHistoryEntry,
  type FetchLike,
  type PerformancePlatform,
  type PerformanceProfile,
  type RatingPoint,
} from "./performance";

/** Minimal query surface shared by `Pool` and `PoolClient`. */
export interface SqlExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
}

interface HandleRow {
  platform: string;
  handle: string;
  normalized_handle: string;
  rating: number | string | null;
  max_rating: number | string | null;
  rank_title: string | null;
  contests_count: number | string | null;
  profile_url: string | null;
  rating_history: unknown;
  tag_stats: unknown;
  last_synced_at: Date | string | null;
  last_error: string | null;
}

export interface StoredUserHandle {
  platform: PerformancePlatform;
  handle: string;
  normalizedHandle: string;
  profileUrl: string;
  rating: number | null;
  maxRating: number | null;
  rankTitle: string;
  contestsCount: number;
  history: RatingPoint[];
  tagStats: Record<string, number>;
  lastSyncedAt: string | null;
  lastError: string | null;
  profile: PerformanceProfile;
}

export interface CachedProfileEntry {
  profile: PerformanceProfile;
  fetchedAt: number;
  fresh: boolean;
}

export type PublicLookupResult =
  | {
      ok: true;
      profile: PerformanceProfile;
      cached: boolean;
      stale: boolean;
      warning?: string;
    }
  | { ok: false; errorType: AdapterErrorType; error: string };

/**
 * True when a Postgres error means the table/column from a pending migration
 * is missing. Callers translate this into a friendly 503 instead of a 500.
 */
export function isMissingRelationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  if (code === "42P01" || code === "42703") return true;
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown }).message === "string"
        ? ((error as { message: string }).message)
        : "";
  return /relation .+ does not exist|column .+ does not exist|table .+ does not exist/i.test(
    message,
  );
}

function safeJsonParse(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toDbInteger(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.round(value);
}

function platformOrder(platform: PerformancePlatform): number {
  return (PERFORMANCE_PLATFORMS as readonly string[]).indexOf(platform);
}

function mapHandleRow(row: HandleRow): StoredUserHandle | null {
  if (!isPerformancePlatform(row.platform)) return null;

  const history = safeJsonParse(row.rating_history);
  const tagStats = safeJsonParse(row.tag_stats);
  const profile = coercePerformanceProfile(
    {
      platform: row.platform,
      handle: row.handle,
      rating: toFiniteNumber(row.rating),
      maxRating: toFiniteNumber(row.max_rating),
      rankTitle: row.rank_title ?? "Unrated",
      contestsCount: toFiniteNumber(row.contests_count) ?? 0,
      history: Array.isArray(history) ? history : [],
      tagStats: tagStats && typeof tagStats === "object" ? tagStats : {},
    },
    row.platform,
    row.normalized_handle,
  );
  if (!profile) return null;

  return {
    platform: profile.platform,
    handle: profile.handle,
    normalizedHandle: normalizeHandle(profile.handle),
    profileUrl: profile.profileUrl,
    rating: profile.rating,
    maxRating: profile.maxRating,
    rankTitle: profile.rankTitle,
    contestsCount: profile.contestsCount,
    history: profile.history,
    tagStats: profile.tagStats,
    lastSyncedAt: toIsoOrNull(row.last_synced_at),
    lastError: row.last_error ?? null,
    profile,
  };
}

const HANDLE_COLUMNS = `platform, handle, normalized_handle, rating, max_rating, rank_title,
  contests_count, profile_url, rating_history, tag_stats, last_synced_at, last_error`;

export async function listUserHandles(userId: string): Promise<StoredUserHandle[]> {
  const result = await getPool().query<HandleRow>(
    `SELECT ${HANDLE_COLUMNS}
     FROM user_platform_handles
     WHERE user_id = $1
     ORDER BY created_at ASC, platform ASC`,
    [userId],
  );

  return result.rows
    .map(mapHandleRow)
    .filter((row): row is StoredUserHandle => row !== null)
    .sort((a, b) => platformOrder(a.platform) - platformOrder(b.platform));
}

export async function getUserHandle(
  userId: string,
  platform: PerformancePlatform,
): Promise<StoredUserHandle | null> {
  const result = await getPool().query<HandleRow>(
    `SELECT ${HANDLE_COLUMNS}
     FROM user_platform_handles
     WHERE user_id = $1 AND platform = $2`,
    [userId, platform],
  );
  const row = result.rows[0];
  return row ? mapHandleRow(row) : null;
}

export async function saveSyncedUserHandle(
  userId: string,
  profile: PerformanceProfile,
  executor: SqlExecutor = getPool(),
): Promise<StoredUserHandle | null> {
  const normalizedHandle = normalizeHandle(profile.handle);
  const result = await executor.query<HandleRow>(
    `INSERT INTO user_platform_handles
       (user_id, platform, handle, normalized_handle, rating, max_rating, rank_title,
        contests_count, profile_url, rating_history, tag_stats, last_synced_at,
        last_error, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, NOW(), NULL, NOW(), NOW())
     ON CONFLICT (user_id, platform) DO UPDATE SET
       handle = EXCLUDED.handle,
       normalized_handle = EXCLUDED.normalized_handle,
       rating = EXCLUDED.rating,
       max_rating = EXCLUDED.max_rating,
       rank_title = EXCLUDED.rank_title,
       contests_count = EXCLUDED.contests_count,
       profile_url = EXCLUDED.profile_url,
       rating_history = EXCLUDED.rating_history,
       tag_stats = EXCLUDED.tag_stats,
       last_synced_at = NOW(),
       last_error = NULL,
       verified_at = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.verified_at
         ELSE NULL
       END,
       verification_code = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.verification_code
         ELSE NULL
       END,
       verification_started_at = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.verification_started_at
         ELSE NULL
       END,
       updated_at = NOW()
     RETURNING ${HANDLE_COLUMNS}`,
    [
      userId,
      profile.platform,
      profile.handle,
      normalizedHandle,
      toDbInteger(profile.rating),
      toDbInteger(profile.maxRating),
      profile.rankTitle.slice(0, 80),
      Math.min(Math.max(Math.floor(profile.contestsCount), 0), 1_000_000),
      profile.profileUrl,
      JSON.stringify(profile.history),
      JSON.stringify(profile.tagStats),
    ],
  );

  const row = result.rows[0];
  return row ? mapHandleRow(row) : null;
}

export async function saveUnsyncedUserHandle(
  userId: string,
  platform: PerformancePlatform,
  handle: string,
  errorMessage: string,
  executor: SqlExecutor = getPool(),
): Promise<StoredUserHandle | null> {
  const validation = validatePerformanceHandle(platform, handle);
  if (!validation.ok) return null;
  const result = await executor.query<HandleRow>(
    `INSERT INTO user_platform_handles
       (user_id, platform, handle, normalized_handle, profile_url, last_error,
        created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
     ON CONFLICT (user_id, platform) DO UPDATE SET
       handle = EXCLUDED.handle,
       normalized_handle = EXCLUDED.normalized_handle,
       profile_url = EXCLUDED.profile_url,
       last_error = EXCLUDED.last_error,
       rating = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.rating
         ELSE NULL
       END,
       max_rating = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.max_rating
         ELSE NULL
       END,
       rank_title = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.rank_title
         ELSE NULL
       END,
       contests_count = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.contests_count
         ELSE 0
       END,
       rating_history = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.rating_history
         ELSE '[]'::jsonb
       END,
       tag_stats = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.tag_stats
         ELSE '{}'::jsonb
       END,
       last_synced_at = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.last_synced_at
         ELSE NULL
       END,
       verified_at = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.verified_at
         ELSE NULL
       END,
       verification_code = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.verification_code
         ELSE NULL
       END,
       verification_started_at = CASE
         WHEN user_platform_handles.normalized_handle = EXCLUDED.normalized_handle
           THEN user_platform_handles.verification_started_at
         ELSE NULL
       END,
       updated_at = NOW()
     RETURNING ${HANDLE_COLUMNS}`,
    [
      userId,
      platform,
      validation.handle,
      validation.normalizedHandle,
      validation.profileUrl,
      errorMessage.slice(0, 500),
    ],
  );
  const row = result.rows[0];
  return row ? mapHandleRow(row) : null;
}

/**
 * Keeps the legacy `users.cf_handle` / `users.cf_rating` / `user_contest_history`
 * fields in sync with the unified `user_platform_handles` record. Older feature
 * surfaces (watch rooms, leaderboard opt-in, post-mortem prefill, ratings cron)
 * still read these columns, so every Codeforces link/unlink must update both.
 */
export async function syncCodeforcesLegacyProfile(
  userId: string,
  input: {
    handle: string;
    rating: number | null;
    history?: readonly CodeforcesLegacyHistoryEntry[];
  },
  executor: SqlExecutor = getPool(),
): Promise<void> {
  const normalized = normalizeHandle(input.handle);
  const current = await executor.query<{ cf_handle: string | null }>(
    "SELECT cf_handle FROM users WHERE id = $1",
    [userId],
  );
  const previous = current.rows[0]?.cf_handle ?? null;
  const handleChanged =
    previous === null || normalizeHandle(previous) !== normalized;

  await executor.query(
    `UPDATE users
        SET cf_handle = $1, cf_rating = $2, cf_synced_at = NOW()
      WHERE id = $3`,
    [input.handle, toDbInteger(input.rating), userId],
  );

  if (input.history !== undefined) {
    await executor.query("DELETE FROM user_contest_history WHERE user_id = $1", [
      userId,
    ]);
    for (const item of input.history) {
      await executor.query(
        `INSERT INTO user_contest_history
           (user_id, contest_id, contest_name, rank, old_rating, new_rating, timestamp)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (user_id, contest_id) DO UPDATE SET
           contest_name = EXCLUDED.contest_name,
           rank = EXCLUDED.rank,
           old_rating = EXCLUDED.old_rating,
           new_rating = EXCLUDED.new_rating,
           timestamp = EXCLUDED.timestamp`,
        [
          userId,
          item.contestId,
          item.contestName,
          item.rank,
          item.oldRating,
          item.newRating,
          item.timestamp,
        ],
      );
    }
  } else if (handleChanged) {
    await executor.query("DELETE FROM user_contest_history WHERE user_id = $1", [
      userId,
    ]);
  }
}

export async function clearCodeforcesLegacyProfile(
  userId: string,
  executor: SqlExecutor = getPool(),
): Promise<void> {
  await executor.query(
    `UPDATE users
        SET cf_handle = NULL, cf_rating = NULL, cf_synced_at = NULL
      WHERE id = $1`,
    [userId],
  );
  await executor.query("DELETE FROM user_contest_history WHERE user_id = $1", [
    userId,
  ]);
}

/**
 * Saves a fetched platform profile and, for Codeforces, atomically mirrors it
 * into the legacy account columns/history table.
 */
export async function saveSyncedUserHandleWithLegacy(
  userId: string,
  profile: PerformanceProfile,
  legacyHistory?: readonly CodeforcesLegacyHistoryEntry[],
): Promise<StoredUserHandle | null> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const saved = await saveSyncedUserHandle(userId, profile, client);
    if (saved && profile.platform === "codeforces") {
      await syncCodeforcesLegacyProfile(
        userId,
        { handle: saved.handle, rating: saved.rating, history: legacyHistory },
        client,
      );
    }
    await client.query("COMMIT");
    return saved;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Saves an unsynced handle (upstream unavailable). For Codeforces this still
 * mirrors the handle into the legacy columns so other surfaces see the link.
 */
export async function saveUnsyncedUserHandleWithLegacy(
  userId: string,
  platform: PerformancePlatform,
  handle: string,
  errorMessage: string,
): Promise<StoredUserHandle | null> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const saved = await saveUnsyncedUserHandle(
      userId,
      platform,
      handle,
      errorMessage,
      client,
    );
    if (saved && platform === "codeforces") {
      await syncCodeforcesLegacyProfile(
        userId,
        { handle: saved.handle, rating: saved.rating },
        client,
      );
    }
    await client.query("COMMIT");
    return saved;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function markUserHandleError(
  userId: string,
  platform: PerformancePlatform,
  errorMessage: string,
): Promise<StoredUserHandle | null> {
  const result = await getPool().query<HandleRow>(
    `UPDATE user_platform_handles
     SET last_error = $3, updated_at = NOW()
     WHERE user_id = $1 AND platform = $2
     RETURNING ${HANDLE_COLUMNS}`,
    [userId, platform, errorMessage.slice(0, 500)],
  );
  const row = result.rows[0];
  return row ? mapHandleRow(row) : null;
}

export async function deleteUserHandle(
  userId: string,
  platform: PerformancePlatform,
): Promise<boolean> {
  const result = await getPool().query<{ platform: string }>(
    `DELETE FROM user_platform_handles
     WHERE user_id = $1 AND platform = $2
     RETURNING platform`,
    [userId, platform],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function getPlatformProfileCache(
  platform: PerformancePlatform,
  normalizedHandle: string,
  now: number = Date.now(),
): Promise<CachedProfileEntry | null> {
  if (!isDatabaseConfigured()) return null;

  try {
    const result = await getPool().query<{
      profile_json: unknown;
      fetched_at: Date | string;
    }>(
      `SELECT profile_json, fetched_at
       FROM platform_profile_cache
       WHERE platform = $1 AND normalized_handle = $2`,
      [platform, normalizeHandle(normalizedHandle)],
    );
    const row = result.rows[0];
    if (!row) return null;

    const profile = coercePerformanceProfile(
      safeJsonParse(row.profile_json),
      platform,
      normalizeHandle(normalizedHandle),
    );
    if (!profile) return null;

    const fetchedAt =
      row.fetched_at instanceof Date
        ? row.fetched_at.getTime()
        : Date.parse(row.fetched_at);
    if (!Number.isFinite(fetchedAt)) return null;

    return {
      profile,
      fetchedAt,
      fresh: isCacheFresh(fetchedAt, now, PERFORMANCE_CACHE_TTL_MS),
    };
  } catch (error) {
    if (!isMissingRelationError(error)) {
      console.error(
        "[performance/cache] read failed:",
        error instanceof Error ? error.message : error,
      );
    }
    return null;
  }
}

export async function putPlatformProfileCache(
  profile: PerformanceProfile,
): Promise<void> {
  if (!isDatabaseConfigured()) return;

  try {
    await getPool().query(
      `INSERT INTO platform_profile_cache
         (platform, normalized_handle, profile_json, fetched_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (platform, normalized_handle) DO UPDATE SET
         profile_json = EXCLUDED.profile_json,
         fetched_at = NOW()`,
      [
        profile.platform,
        normalizeHandle(profile.handle),
        JSON.stringify(profile),
      ],
    );
  } catch (error) {
    if (!isMissingRelationError(error)) {
      console.error(
        "[performance/cache] write failed:",
        error instanceof Error ? error.message : error,
      );
    }
  }
}

export async function lookupPublicPerformance(
  platformInput: unknown,
  handleInput: unknown,
  options: {
    now?: number;
    fetchImpl?: FetchLike;
    timeoutMs?: number;
  } = {},
): Promise<PublicLookupResult> {
  const validation = validatePerformanceHandle(platformInput, handleInput);
  if (!validation.ok) {
    const error = isPerformancePlatform(platformInput)
      ? validation.error
      : "Choose a supported platform.";
    return { ok: false, errorType: "invalid", error };
  }

  const { platform, handle, normalizedHandle } = validation;
  const now = options.now ?? Date.now();
  const cached = await getPlatformProfileCache(platform, normalizedHandle, now);

  if (cached?.fresh) {
    return { ok: true, profile: cached.profile, cached: true, stale: false };
  }

  const fresh = await fetchPlatformProfile(platform, handle, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });

  if (fresh.ok) {
    await putPlatformProfileCache(fresh.profile);
    return { ok: true, profile: fresh.profile, cached: false, stale: false };
  }

  if (fresh.errorType === "unavailable" && cached) {
    return {
      ok: true,
      profile: cached.profile,
      cached: true,
      stale: true,
      warning: `Live sync from ${PERFORMANCE_PLATFORM_META[platform].label} is unavailable. Showing cached data.`,
    };
  }

  return fresh;
}
