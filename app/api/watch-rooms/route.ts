import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import type { PoolClient } from "pg";
import { getSessionUser } from "@/lib/auth";
import { fetchCodeforcesContestInfo } from "@/lib/cfStandings";
import { readContestsFromDb } from "@/lib/contestStore";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  MAX_OWNED_ACTIVE_WATCH_ROOMS,
  computeRoomExpiresAt,
  generateRoomCode,
  getWatchRoomStatus,
  hasReachedOwnedRoomLimit,
  isWatchRoomRole,
  normalizeCfHandle,
  normalizeContestId,
  resolveRoomTitle,
  sortWatchRoomsByActivity,
  validateRoomTitle,
} from "@/lib/watchRooms";
import {
  CF_HANDLE_REQUIRED_CREATE,
  cfHandleRequired,
  invalidOrigin,
  isUniqueViolation,
  jsonNoStore,
  logWatchRouteError,
  readJsonObject,
  serviceUnavailable,
  signInRequired,
  toIso,
  toIsoOrNull,
} from "./_utils";

export const dynamic = "force-dynamic";

const MAX_CODE_ATTEMPTS = 5;
const CREATE_RATE_LIMIT = 20;
const CREATE_RATE_WINDOW_SECONDS = 3600;

type RoomListRow = {
  id: string;
  code: string;
  title: string;
  contest_id: number;
  contest_name: string;
  contest_start: Date | string | null;
  contest_end: Date | string | null;
  created_at: Date | string;
  expires_at: Date | string;
  role: string;
  member_count: number;
};

type RoomCreateRow = {
  id: string;
  code: string;
  title: string;
  contest_id: number;
  contest_name: string;
  contest_start: Date | string | null;
  contest_end: Date | string | null;
  created_at: Date | string;
  expires_at: Date | string;
};

type ResolvedContest = {
  name: string;
  start: Date;
  end: Date;
};

export async function GET() {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  try {
    const pool = getPool();
    const [userResult, roomsResult] = await Promise.all([
      pool.query<{ cf_handle: string | null }>(
        "SELECT cf_handle FROM users WHERE id = $1",
        [user.id],
      ),
      pool.query<RoomListRow>(
        `SELECT r.id, r.code, r.title, r.contest_id, r.contest_name,
                r.contest_start, r.contest_end, r.created_at, r.expires_at,
                m.role,
                (SELECT COUNT(*)::int FROM watch_room_members wm WHERE wm.room_id = r.id) AS member_count
           FROM watch_room_members m
           JOIN watch_rooms r ON r.id = m.room_id
          WHERE m.user_id = $1
            AND r.expires_at > NOW()`,
        [user.id],
      ),
    ]);

    const cfHandle = normalizeCfHandle(userResult.rows[0]?.cf_handle ?? null);
    const now = new Date();
    const rooms = roomsResult.rows.map((row) => {
      const contestStart = toIsoOrNull(row.contest_start);
      const contestEnd = toIsoOrNull(row.contest_end);
      return {
        id: row.id,
        code: row.code,
        title: row.title,
        contestId: Number(row.contest_id),
        contestName: row.contest_name,
        contestStart,
        contestEnd,
        status: getWatchRoomStatus(contestStart, contestEnd, now),
        role: isWatchRoomRole(row.role) ? row.role : "member",
        memberCount: Number(row.member_count) || 0,
        createdAt: toIso(row.created_at),
        expiresAt: toIso(row.expires_at),
      };
    });

    return jsonNoStore({
      ok: true,
      cfHandle,
      cfHandleLinked: cfHandle !== null,
      rooms: sortWatchRoomsByActivity(rooms, now),
    });
  } catch (error) {
    logWatchRouteError("watch-rooms/list", error);
    return jsonNoStore({ ok: false, error: "Could not load watch rooms." }, 500);
  }
}

async function lookupScheduledCodeforcesContest(
  contestId: number,
): Promise<ResolvedContest | null> {
  try {
    const contests = await readContestsFromDb();
    const found = contests.find(
      (contest) =>
        String(contest.platform).toLowerCase() === "codeforces" &&
        String(contest.id) === String(contestId),
    );
    if (!found) return null;
    const start = new Date(found.startTime);
    const end = new Date(found.endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return null;
    }
    return { name: found.name, start, end };
  } catch (error) {
    console.error(
      "[watch-rooms/create] scheduled contest lookup failed:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

async function resolveContest(
  contestId: number,
): Promise<
  | { ok: true; contest: ResolvedContest }
  | { ok: false; status: 404 | 502; error: string }
> {
  const scheduled = await lookupScheduledCodeforcesContest(contestId);
  if (scheduled) return { ok: true, contest: scheduled };

  const lookup = await fetchCodeforcesContestInfo(contestId);
  if (!lookup.ok) {
    return {
      ok: false,
      status: lookup.code === "not_found" ? 404 : 502,
      error: lookup.error,
    };
  }

  const start = new Date(lookup.contest.startTimeSeconds * 1000);
  const end = new Date(
    (lookup.contest.startTimeSeconds + lookup.contest.durationSeconds) * 1000,
  );
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      ok: false,
      status: 404,
      error: "Codeforces contest not found. Check the contest ID and try again.",
    };
  }
  return { ok: true, contest: { name: lookup.contest.name, start, end } };
}

async function insertRoomWithUniqueCode(
  client: PoolClient,
  input: {
    title: string;
    contestId: number;
    contestName: string;
    contestStart: Date;
    contestEnd: Date;
    ownerUserId: string;
    expiresAt: Date;
  },
): Promise<RoomCreateRow> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const id = randomUUID();
    const code = generateRoomCode();
    const savepoint = `watch_room_insert_${attempt}`;

    await client.query(`SAVEPOINT ${savepoint}`);
    try {
      const inserted = await client.query<RoomCreateRow>(
        `INSERT INTO watch_rooms (
           id, code, title, contest_id, contest_name, contest_start, contest_end,
           owner_user_id, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, code, title, contest_id, contest_name, contest_start,
                   contest_end, created_at, expires_at`,
        [
          id,
          code,
          input.title,
          input.contestId,
          input.contestName,
          input.contestStart,
          input.contestEnd,
          input.ownerUserId,
          input.expiresAt,
        ],
      );
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      const row = inserted.rows[0];
      if (!row) throw new Error("Watch room insert returned no row");
      return row;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      if (!isUniqueViolation(error)) throw error;
    }
  }

  throw new Error("Could not allocate a unique watch room code");
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const payload = await readJsonObject(request);
  if (!payload) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }

  const contestId = normalizeContestId(payload.contestId);
  if (contestId === null) {
    return jsonNoStore(
      { ok: false, error: "Enter a valid Codeforces contest ID." },
      400,
    );
  }

  // Fail fast on a malformed/oversized explicit title before any lookup.
  if (payload.title !== undefined && payload.title !== null) {
    if (typeof payload.title !== "string") {
      return jsonNoStore({ ok: false, error: "Room title must be text." }, 400);
    }
    if (payload.title.replace(/[\u0000-\u001f\u007f]/g, "").trim().length > 0) {
      const titleCheck = validateRoomTitle(payload.title);
      if (!titleCheck.ok) {
        return jsonNoStore({ ok: false, error: titleCheck.error }, 400);
      }
    }
  }

  let client: PoolClient | null = null;
  try {
    const limit = await rateLimit(
      "watch-rooms-create",
      user.id,
      CREATE_RATE_LIMIT,
      CREATE_RATE_WINDOW_SECONDS,
    );
    if (!limit.ok) return rateLimitResponse(limit);

    const userResult = await getPool().query<{ cf_handle: string | null }>(
      "SELECT cf_handle FROM users WHERE id = $1",
      [user.id],
    );
    if ((userResult.rowCount ?? 0) === 0) return signInRequired();
    const cfHandle = normalizeCfHandle(userResult.rows[0]?.cf_handle ?? null);
    if (!cfHandle) return cfHandleRequired(CF_HANDLE_REQUIRED_CREATE);

    const resolved = await resolveContest(contestId);
    if (!resolved.ok) {
      return jsonNoStore({ ok: false, error: resolved.error }, resolved.status);
    }

    const title = resolveRoomTitle(payload.title, resolved.contest.name);
    if (!title.ok) {
      return jsonNoStore({ ok: false, error: title.error }, 400);
    }

    const now = new Date();
    const expiresAt = computeRoomExpiresAt(resolved.contest.end, now);

    client = await getPool().connect();
    await client.query("BEGIN");

    const userLock = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE id = $1 FOR UPDATE",
      [user.id],
    );
    if ((userLock.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return signInRequired();
    }

    const counts = await client.query<{ owned: number }>(
      `SELECT COUNT(*)::int AS owned
         FROM watch_rooms
        WHERE owner_user_id = $1 AND expires_at > NOW()`,
      [user.id],
    );
    const owned = Number(counts.rows[0]?.owned ?? 0);
    if (hasReachedOwnedRoomLimit(owned)) {
      await client.query("ROLLBACK");
      return jsonNoStore(
        {
          ok: false,
          error: `You can own at most ${MAX_OWNED_ACTIVE_WATCH_ROOMS} active watch rooms. Close an old room or wait for one to expire.`,
        },
        409,
      );
    }

    const row = await insertRoomWithUniqueCode(client, {
      title: title.value,
      contestId,
      contestName: resolved.contest.name,
      contestStart: resolved.contest.start,
      contestEnd: resolved.contest.end,
      ownerUserId: user.id,
      expiresAt,
    });

    await client.query(
      `INSERT INTO watch_room_members (room_id, user_id, cf_handle, role)
       VALUES ($1, $2, $3, 'owner')`,
      [row.id, user.id, cfHandle],
    );

    await client.query("COMMIT");

    const contestStart = toIsoOrNull(row.contest_start) ?? resolved.contest.start.toISOString();
    const contestEnd = toIsoOrNull(row.contest_end) ?? resolved.contest.end.toISOString();

    return jsonNoStore(
      {
        ok: true,
        room: {
          id: row.id,
          code: row.code,
          title: row.title,
          contestId: Number(row.contest_id),
          contestName: row.contest_name,
          contestStart,
          contestEnd,
          status: getWatchRoomStatus(contestStart, contestEnd, now),
          role: "owner",
          memberCount: 1,
          createdAt: toIso(row.created_at),
          expiresAt: toIso(row.expires_at),
        },
        member: {
          cfHandle,
          role: "owner",
        },
      },
      201,
    );
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }
    }
    logWatchRouteError("watch-rooms/create", error);
    return jsonNoStore({ ok: false, error: "Could not create watch room." }, 500);
  } finally {
    client?.release();
  }
}
