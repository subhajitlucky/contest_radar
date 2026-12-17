import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { getPool, isDatabaseConfigured } from "./db";
import {
  applyCommunityModerationAction,
  applyCommunityVoteState,
  isCommunityMode,
  isCommunityRegion,
  isCommunityStatus,
  isCommunityUuid,
  normalizeCommunityTag,
  normalizeVoteCount,
  sanitizePlainText,
  type CommunityCalendarEvent,
  type CommunityCalendarParams,
  type CommunityContestBase,
  type CommunityContestModeration,
  type CommunityContestPublic,
  type CommunityListFilters,
  type CommunityModerationAction,
  type CommunityModerationQuery,
  type CommunityMode,
  type CommunityRegion,
  type CommunityStatus,
  type CommunitySubmissionValue,
} from "./community";

export class CommunityStoreUnavailableError extends Error {
  constructor(message = "Community board database is unavailable.", cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "CommunityStoreUnavailableError";
  }
}

export class CommunityDuplicateContestError extends Error {
  constructor(
    message = "A contest with this URL and start time has already been submitted.",
  ) {
    super(message);
    this.name = "CommunityDuplicateContestError";
  }
}

export function isCommunityStoreUnavailableError(error: unknown): boolean {
  return error instanceof CommunityStoreUnavailableError;
}

const UNAVAILABLE_DB_CODES = new Set([
  "42P01", // undefined_table
  "42703", // undefined_column
  "3F000", // invalid_schema_name
  "42501", // insufficient_privilege
  "08000",
  "08003",
  "08006",
  "08001",
  "08004",
  "57P01",
  "57P03",
  "53300",
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ECONNRESET",
  "EHOSTUNREACH",
  "EAI_AGAIN",
]);

function isUnavailableDatabaseError(error: unknown): boolean {
  if (error instanceof CommunityStoreUnavailableError) return true;
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && UNAVAILABLE_DB_CODES.has(code)) return true;
  }
  const message = error instanceof Error ? error.message : "";
  return message.includes("DATABASE_URL is not configured");
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      (error as { code?: unknown }).code === "23505",
  );
}

async function runCommunityDb<T>(
  operation: string,
  fn: (pool: Pool) => Promise<T>,
): Promise<T> {
  if (!isDatabaseConfigured()) {
    throw new CommunityStoreUnavailableError();
  }

  try {
    return await fn(getPool());
  } catch (error) {
    if (
      error instanceof CommunityDuplicateContestError ||
      error instanceof CommunityStoreUnavailableError
    ) {
      throw error;
    }
    if (isUnavailableDatabaseError(error)) {
      console.error(
        `[community-store] ${operation} unavailable:`,
        error instanceof Error ? error.message : error,
      );
      throw new CommunityStoreUnavailableError(undefined, error);
    }
    throw error;
  }
}

type CommunityContestRow = {
  id: string;
  title: string;
  description: string;
  url: string;
  organizer: string | null;
  start_time: Date | string;
  end_time: Date | string;
  mode: string;
  location: string | null;
  region: string;
  tags: string[] | null;
  eligibility: string | null;
  prize: string | null;
  status: string;
  verified: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  vote_count?: number | string | null;
  has_voted?: boolean | null;
  submitter_name?: string | null;
  rejection_reason?: string | null;
  moderated_at?: Date | string | null;
};

function toIsoString(value: Date | string): string {
  return new Date(value).toISOString();
}

function mapBase(row: CommunityContestRow): CommunityContestBase {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    url: row.url,
    organizer: row.organizer ?? null,
    startTime: toIsoString(row.start_time),
    endTime: toIsoString(row.end_time),
    mode: isCommunityMode(row.mode) ? row.mode : ("online" as CommunityMode),
    location: row.location ?? null,
    region: isCommunityRegion(row.region)
      ? row.region
      : ("global" as CommunityRegion),
    tags: Array.isArray(row.tags)
      ? row.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
    eligibility: row.eligibility ?? null,
    prize: row.prize ?? null,
    status: isCommunityStatus(row.status)
      ? row.status
      : ("pending" as CommunityStatus),
    verified: Boolean(row.verified),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function mapPublic(row: CommunityContestRow): CommunityContestPublic {
  return applyCommunityVoteState(
    mapBase(row),
    row.vote_count,
    row.has_voted,
  );
}

function mapModeration(row: CommunityContestRow): CommunityContestModeration {
  return {
    ...mapBase(row),
    upvoteCount: normalizeVoteCount(row.vote_count),
    submitterName: row.submitter_name ?? null,
    rejectionReason: row.rejection_reason ?? null,
    moderatedAt: row.moderated_at ? toIsoString(row.moderated_at) : null,
  };
}

function mapCalendarEvent(row: CommunityContestRow): CommunityCalendarEvent {
  const base = mapBase(row);
  return {
    id: base.id,
    title: base.title,
    description: base.description,
    url: base.url,
    organizer: base.organizer,
    startTime: base.startTime,
    endTime: base.endTime,
    mode: base.mode,
    location: base.location,
    region: base.region,
    tags: base.tags,
  };
}

const PUBLIC_COLUMNS = `c.id, c.title, c.description, c.url, c.organizer,
  c.start_time, c.end_time, c.mode, c.location, c.region, c.tags,
  c.eligibility, c.prize, c.status, c.verified, c.created_at, c.updated_at`;

const MODERATION_COLUMNS = `${PUBLIC_COLUMNS}, c.submitter_name,
  c.rejection_reason, c.moderated_at`;

const VOTE_COUNT_SUBQUERY =
  "(SELECT COUNT(*)::int FROM community_contest_votes cv WHERE cv.contest_id = c.id) AS vote_count";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function buildApprovedWhere(
  filters: Partial<CommunityListFilters>,
  now: Date,
): { where: string; params: unknown[] } {
  const clauses: string[] = ["c.status = 'approved'"];
  const params: unknown[] = [];
  const push = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  const includePast = filters.includePast === true || filters.timeframe === "all";
  if (!includePast) {
    clauses.push(`c.end_time > ${push(now)}`);
  }
  if (filters.mode) {
    clauses.push(`c.mode = ${push(filters.mode)}`);
  }
  if (filters.region) {
    clauses.push(`c.region = ${push(filters.region)}`);
  }
  if (filters.tag) {
    clauses.push(`${push(filters.tag)} = ANY(c.tags)`);
  }

  const q = sanitizePlainText(filters.q ?? "", { multiline: false });
  const tokens = q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  for (const token of tokens) {
    const placeholder = push(`%${escapeLikePattern(token)}%`);
    clauses.push(
      `(c.title ILIKE ${placeholder} OR COALESCE(c.organizer, '') ILIKE ${placeholder} OR c.description ILIKE ${placeholder} OR COALESCE(c.location, '') ILIKE ${placeholder} OR array_to_string(c.tags, ' ') ILIKE ${placeholder} OR c.region ILIKE ${placeholder} OR c.mode ILIKE ${placeholder})`,
    );
  }

  return { where: `WHERE ${clauses.join(" AND ")}`, params };
}

export type CommunityApprovedListResult = {
  contests: CommunityContestPublic[];
  total: number;
  hasMore: boolean;
};

export async function listApprovedCommunityContests(
  filters: Partial<CommunityListFilters>,
  options: { voterKey?: string | null; now?: Date } = {},
): Promise<CommunityApprovedListResult> {
  const now = options.now ?? new Date();
  const voterKey = options.voterKey ?? null;
  const limit = clampInt(
    filters.limit ?? 20,
    1,
    50,
    20,
  );
  const offset = clampInt(filters.offset ?? 0, 0, 1_000_000, 0);

  return runCommunityDb("list-approved", async (pool) => {
    const { where, params } = buildApprovedWhere(filters, now);

    const countResult = await pool.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM community_contests c ${where}`,
      params,
    );
    const total = normalizeVoteCount(countResult.rows[0]?.count);

    const voterParam = `$${params.length + 1}`;
    const limitParam = `$${params.length + 2}`;
    const offsetParam = `$${params.length + 3}`;
    const rows = await pool.query<CommunityContestRow>(
      `SELECT ${PUBLIC_COLUMNS}, ${VOTE_COUNT_SUBQUERY},
              EXISTS (
                SELECT 1 FROM community_contest_votes mv
                WHERE mv.contest_id = c.id AND mv.voter_key = ${voterParam}
              ) AS has_voted
       FROM community_contests c
       ${where}
       ORDER BY c.start_time ASC, c.title ASC, c.id ASC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      [...params, voterKey, limit, offset],
    );

    const contests = rows.rows.map(mapPublic);
    return {
      contests,
      total,
      hasMore: offset + contests.length < total,
    };
  });
}

export async function getApprovedCommunityContest(
  id: string,
  voterKey: string | null = null,
): Promise<CommunityContestPublic | null> {
  if (!isCommunityUuid(id)) return null;
  const normalizedId = id.trim();

  return runCommunityDb("get-approved", async (pool) => {
    const result = await pool.query<CommunityContestRow>(
      `SELECT ${PUBLIC_COLUMNS}, ${VOTE_COUNT_SUBQUERY},
              EXISTS (
                SELECT 1 FROM community_contest_votes mv
                WHERE mv.contest_id = c.id AND mv.voter_key = $2
              ) AS has_voted
       FROM community_contests c
       WHERE c.id = $1 AND c.status = 'approved'
       LIMIT 1`,
      [normalizedId, voterKey],
    );
    const row = result.rows[0];
    return row ? mapPublic(row) : null;
  });
}

export async function createCommunityContest(
  input: CommunitySubmissionValue,
  options: { submitterUserId?: string | null } = {},
): Promise<{ id: string; status: "pending" }> {
  return runCommunityDb("create", async (pool) => {
    const id = randomUUID();
    try {
      await pool.query(
        `INSERT INTO community_contests (
           id, title, description, url, organizer, start_time, end_time,
           mode, location, region, tags, eligibility, prize, status,
           verified, submitter_user_id, submitter_name
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
           'pending', FALSE, $14, $15
         )`,
        [
          id,
          input.title,
          input.description,
          input.url,
          input.organizer,
          input.startTime,
          input.endTime,
          input.mode,
          input.location,
          input.region,
          input.tags,
          input.eligibility,
          input.prize,
          options.submitterUserId ?? null,
          input.submitterName,
        ],
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CommunityDuplicateContestError();
      }
      throw error;
    }
    return { id, status: "pending" as const };
  });
}

export type CommunityVoteToggleResult =
  | { found: false }
  | { found: true; voted: boolean; upvoteCount: number };

export async function toggleCommunityContestVote(
  contestId: string,
  voterKey: string,
): Promise<CommunityVoteToggleResult> {
  if (!isCommunityUuid(contestId)) return { found: false };
  const normalizedId = contestId.trim();

  return runCommunityDb("toggle-vote", async (pool) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const contestResult = await client.query<{ status: string }>(
        "SELECT status FROM community_contests WHERE id = $1 FOR UPDATE",
        [normalizedId],
      );
      if (contestResult.rows[0]?.status !== "approved") {
        await client.query("ROLLBACK");
        return { found: false };
      }

      const deleted = await client.query(
        `DELETE FROM community_contest_votes
         WHERE contest_id = $1 AND voter_key = $2
         RETURNING contest_id`,
        [normalizedId, voterKey],
      );

      let voted: boolean;
      if ((deleted.rowCount ?? 0) > 0) {
        voted = false;
      } else {
        await client.query(
          `INSERT INTO community_contest_votes (contest_id, voter_key)
           VALUES ($1, $2)
           ON CONFLICT (contest_id, voter_key) DO NOTHING`,
          [normalizedId, voterKey],
        );
        voted = true;
      }

      const countResult = await client.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM community_contest_votes
         WHERE contest_id = $1`,
        [normalizedId],
      );
      const upvoteCount = normalizeVoteCount(countResult.rows[0]?.count);
      await client.query("COMMIT");
      return { found: true, voted, upvoteCount };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }
      throw error;
    } finally {
      client.release();
    }
  });
}

export type CommunityModerationListResult = {
  contests: CommunityContestModeration[];
  total: number;
  hasMore: boolean;
};

export async function listCommunityContestsForModeration(
  filters: Partial<CommunityModerationQuery> = {},
): Promise<CommunityModerationListResult> {
  const status: CommunityStatus | "all" = filters.status ?? "pending";
  const limit = clampInt(filters.limit ?? 50, 1, 100, 50);
  const offset = clampInt(filters.offset ?? 0, 0, 1_000_000, 0);

  return runCommunityDb("moderation-list", async (pool) => {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (status !== "all") {
      params.push(status);
      clauses.push(`c.status = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

    const countResult = await pool.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM community_contests c ${where}`,
      params,
    );
    const total = normalizeVoteCount(countResult.rows[0]?.count);

    const limitParam = `$${params.length + 1}`;
    const offsetParam = `$${params.length + 2}`;
    const rows = await pool.query<CommunityContestRow>(
      `SELECT ${MODERATION_COLUMNS}, ${VOTE_COUNT_SUBQUERY}
       FROM community_contests c
       ${where}
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      [...params, limit, offset],
    );

    const contests = rows.rows.map(mapModeration);
    return {
      contests,
      total,
      hasMore: offset + contests.length < total,
    };
  });
}

export async function moderateCommunityContest(
  id: string,
  action: CommunityModerationAction,
  reason: string | null = null,
): Promise<CommunityContestModeration | null> {
  if (!isCommunityUuid(id)) return null;
  const normalizedId = id.trim();

  return runCommunityDb("moderate", async (pool) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const currentResult = await client.query<{
        status: string;
        verified: boolean;
        rejection_reason: string | null;
      }>(
        `SELECT status, verified, rejection_reason
         FROM community_contests
         WHERE id = $1
         FOR UPDATE`,
        [normalizedId],
      );
      const current = currentResult.rows[0];
      if (!current) {
        await client.query("ROLLBACK");
        return null;
      }

      const currentStatus = isCommunityStatus(current.status)
        ? current.status
        : "pending";
      const transition = applyCommunityModerationAction(
        {
          status: currentStatus,
          verified: Boolean(current.verified),
          rejectionReason: current.rejection_reason ?? null,
        },
        action,
        reason,
        new Date(),
      );
      if (!transition.ok) {
        await client.query("ROLLBACK");
        throw new Error(transition.error);
      }

      await client.query(
        `UPDATE community_contests
         SET status = $2,
             verified = $3,
             rejection_reason = $4,
             moderated_at = $5,
             updated_at = NOW()
         WHERE id = $1`,
        [
          normalizedId,
          transition.state.status,
          transition.state.verified,
          transition.state.rejectionReason,
          transition.state.moderatedAt,
        ],
      );

      const updated = await client.query<CommunityContestRow>(
        `SELECT ${MODERATION_COLUMNS}, ${VOTE_COUNT_SUBQUERY}
         FROM community_contests c
         WHERE c.id = $1
         LIMIT 1`,
        [normalizedId],
      );
      await client.query("COMMIT");
      const row = updated.rows[0];
      return row ? mapModeration(row) : null;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }
      throw error;
    } finally {
      client.release();
    }
  });
}

export async function listApprovedCommunityContestsForCalendar(
  filters: CommunityCalendarParams,
  now: Date = new Date(),
): Promise<CommunityCalendarEvent[]> {
  if (filters.contestId !== null && !isCommunityUuid(filters.contestId)) {
    return [];
  }
  const contestId = filters.contestId ? filters.contestId.trim() : null;
  const limit = clampInt(filters.limit, 1, 200, 200);

  return runCommunityDb("calendar", async (pool) => {
    const clauses: string[] = ["c.status = 'approved'"];
    const params: unknown[] = [];
    const push = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (contestId) {
      clauses.push(`c.id = ${push(contestId)}`);
    } else {
      clauses.push(`c.end_time > ${push(now)}`);
    }
    if (isCommunityMode(filters.mode)) {
      clauses.push(`c.mode = ${push(filters.mode)}`);
    }
    if (isCommunityRegion(filters.region)) {
      clauses.push(`c.region = ${push(filters.region)}`);
    }
    if (filters.tag) {
      const tag = normalizeCommunityTag(filters.tag);
      if (tag) clauses.push(`${push(tag)} = ANY(c.tags)`);
    }

    const limitParam = push(limit);
    const rows = await pool.query<CommunityContestRow>(
      `SELECT ${PUBLIC_COLUMNS}
       FROM community_contests c
       WHERE ${clauses.join(" AND ")}
       ORDER BY c.start_time ASC, c.title ASC, c.id ASC
       LIMIT ${limitParam}`,
      params,
    );
    return rows.rows.map(mapCalendarEvent);
  });
}
