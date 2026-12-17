import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  diffStandings,
  fetchContestStandings,
  type ContestStandingsErrorCode,
  type StandingsContestMeta,
  type StandingsProblem,
  type StandingsRow,
  type StandingsRowWithDelta,
} from "@/lib/cfStandings";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  canLeaveRoom,
  canManageRoom,
  getWatchRoomStatus,
  isRoomOwner,
  isWatchRoomRole,
  normalizeHandleList,
  normalizeRoomCode,
  sanitizeRoomMemberRow,
  type SanitizedWatchRoomMember,
} from "@/lib/watchRooms";
import {
  OWNER_ONLY_CLOSE_ERROR,
  invalidOrigin,
  jsonNoStore,
  logWatchRouteError,
  roomNotFound,
  serviceUnavailable,
  signInRequired,
  toIso,
  toIsoOrNull,
} from "../_utils";

export const dynamic = "force-dynamic";

const ENDED_STANDINGS_CACHE_TTL_MS = 5 * 60_000;
const MAX_ROOM_SNAPSHOTS = 500;

type RoomRow = {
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

type MemberDbRow = {
  user_id: string;
  cf_handle: string;
  role: string;
  joined_at: Date | string;
};

type DeleteRoomRow = {
  id: string;
  owner_user_id: string;
  role: string | null;
};

type PendingStandings = {
  ok: true;
  pending: true;
  rows: StandingsRowWithDelta[];
  problems: StandingsProblem[];
  contest: StandingsContestMeta | null;
  fetchedAt: string;
};

type LiveStandings = {
  ok: true;
  pending: false;
  rows: StandingsRowWithDelta[];
  problems: StandingsProblem[];
  contest: StandingsContestMeta;
  fetchedAt: string;
};

type FailedStandings = {
  ok: false;
  code: ContestStandingsErrorCode;
  error: string;
};

type DetailStandings = PendingStandings | LiveStandings | FailedStandings;

// Per-instance snapshot of the last successful raw rows per room code, used to
// compute rank/solved deltas between polls.
const roomSnapshots = new Map<string, { rows: StandingsRow[] }>();

function rememberRoomSnapshot(code: string, rows: StandingsRow[]): void {
  roomSnapshots.delete(code);
  while (roomSnapshots.size >= MAX_ROOM_SNAPSHOTS) {
    const oldest = roomSnapshots.keys().next().value;
    if (oldest === undefined) break;
    roomSnapshots.delete(oldest);
  }
  roomSnapshots.set(code, { rows });
}

function buildPendingRows(
  members: readonly SanitizedWatchRoomMember[],
): StandingsRowWithDelta[] {
  return [...members]
    .sort((a, b) => (a.cfHandle < b.cfHandle ? -1 : a.cfHandle > b.cfHandle ? 1 : 0))
    .map((member) => ({
      handle: member.cfHandle,
      rank: null,
      points: 0,
      penalty: 0,
      solvedCount: 0,
      problemResults: {},
      rankDelta: null,
      solvedDelta: 0,
    }));
}

function sanitizeMembers(
  rows: readonly MemberDbRow[],
  viewerId: string,
): SanitizedWatchRoomMember[] {
  return rows
    .map((row, index) => ({
      index,
      member: sanitizeRoomMemberRow(row as unknown as Record<string, unknown>, {
        isSelf: String(row.user_id) === viewerId,
      }),
    }))
    .sort((a, b) => {
      if (a.member.role !== b.member.role) {
        return a.member.role === "owner" ? -1 : 1;
      }
      return a.index - b.index;
    })
    .map((entry) => entry.member);
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);
  if (!code) return roomNotFound();

  try {
    const pool = getPool();
    const roomResult = await pool.query<RoomRow>(
      `SELECT id, code, title, contest_id, contest_name, contest_start,
              contest_end, created_at, expires_at
         FROM watch_rooms
        WHERE code = $1 AND expires_at > NOW()`,
      [code],
    );
    const roomRow = roomResult.rows[0];
    if (!roomRow) return roomNotFound();

    const membershipResult = await pool.query<{ role: string; cf_handle: string }>(
      "SELECT role, cf_handle FROM watch_room_members WHERE room_id = $1 AND user_id = $2",
      [roomRow.id, user.id],
    );
    const viewerMembership = membershipResult.rows[0];
    const now = new Date();
    const serverTime = now.toISOString();
    const contestStart = toIsoOrNull(roomRow.contest_start);
    const contestEnd = toIsoOrNull(roomRow.contest_end);
    const contestStatus = getWatchRoomStatus(contestStart, contestEnd, now);

    if (!viewerMembership) {
      const countResult = await pool.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM watch_room_members WHERE room_id = $1",
        [roomRow.id],
      );
      const memberCount = Number(countResult.rows[0]?.count ?? 0) || 0;
      return jsonNoStore({
        ok: true,
        joinRequired: true,
        room: {
          code: roomRow.code,
          title: roomRow.title,
          contestName: roomRow.contest_name,
          contestStart,
          contestEnd,
          memberCount,
          status: contestStatus,
        },
        serverTime,
      });
    }

    const [countResult, membersResult] = await Promise.all([
      pool.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM watch_room_members WHERE room_id = $1",
        [roomRow.id],
      ),
      pool.query<MemberDbRow>(
        `SELECT user_id, cf_handle, role, joined_at
           FROM watch_room_members
          WHERE room_id = $1
          ORDER BY joined_at ASC, cf_handle ASC`,
        [roomRow.id],
      ),
    ]);

    const viewerRole = isWatchRoomRole(viewerMembership.role)
      ? viewerMembership.role
      : "member";
    const members = sanitizeMembers(membersResult.rows, String(user.id));
    const memberCount = Number(countResult.rows[0]?.count ?? members.length) || 0;
    const handles = normalizeHandleList(members.map((member) => member.cfHandle));

    let standings: DetailStandings;
    if (handles.length === 0) {
      standings = {
        ok: true,
        pending: true,
        rows: [],
        problems: [],
        contest: null,
        fetchedAt: serverTime,
      };
    } else if (contestStatus === "upcoming") {
      roomSnapshots.delete(roomRow.code);
      standings = {
        ok: true,
        pending: true,
        rows: buildPendingRows(members),
        problems: [],
        contest: null,
        fetchedAt: serverTime,
      };
    } else {
      const contestId = Number(roomRow.contest_id);
      const result = await fetchContestStandings(
        contestId,
        handles,
        contestStatus === "ended"
          ? { cacheTtlMs: ENDED_STANDINGS_CACHE_TTL_MS }
          : undefined,
      );
      if (result.ok) {
        const previous = roomSnapshots.get(roomRow.code)?.rows ?? null;
        const rows = diffStandings(previous, result.rows);
        rememberRoomSnapshot(roomRow.code, result.rows);
        standings = {
          ok: true,
          pending: false,
          rows,
          problems: result.problems,
          contest: result.contest,
          fetchedAt: result.fetchedAt,
        };
      } else {
        standings = {
          ok: false,
          code: result.code,
          error: result.error,
        };
      }
    }

    return jsonNoStore({
      ok: true,
      joinRequired: false,
      room: {
        id: roomRow.id,
        code: roomRow.code,
        title: roomRow.title,
        contestId: Number(roomRow.contest_id),
        contestName: roomRow.contest_name,
        contestStart,
        contestEnd,
        status: contestStatus,
        role: viewerRole,
        memberCount,
        createdAt: toIso(roomRow.created_at),
        expiresAt: toIso(roomRow.expires_at),
        members,
      },
      viewer: {
        role: viewerRole,
        isOwner: isRoomOwner(viewerRole),
        canManage: canManageRoom(viewerRole),
        canLeave: canLeaveRoom(viewerRole),
      },
      standings,
      contestStatus,
      serverTime,
    });
  } catch (error) {
    logWatchRouteError("watch-rooms/detail", error);
    return jsonNoStore({ ok: false, error: "Could not load watch room." }, 500);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);
  if (!code) return roomNotFound();

  try {
    const limit = await rateLimit("watch-rooms-close", user.id, 30, 600);
    if (!limit.ok) return rateLimitResponse(limit);

    const pool = getPool();
    const roomResult = await pool.query<DeleteRoomRow>(
      `SELECT r.id, r.owner_user_id, m.role
         FROM watch_rooms r
         LEFT JOIN watch_room_members m
           ON m.room_id = r.id AND m.user_id = $2
        WHERE r.code = $1 AND r.expires_at > NOW()`,
      [code, user.id],
    );
    const room = roomResult.rows[0];
    if (!room || !room.role) return roomNotFound();

    if (
      !isRoomOwner(room.role) ||
      String(room.owner_user_id) !== String(user.id)
    ) {
      return jsonNoStore({ ok: false, error: OWNER_ONLY_CLOSE_ERROR }, 403);
    }

    const deleted = await pool.query(
      "DELETE FROM watch_rooms WHERE id = $1 AND owner_user_id = $2 RETURNING id",
      [room.id, user.id],
    );
    if ((deleted.rowCount ?? 0) === 0) return roomNotFound();

    roomSnapshots.delete(code);
    return jsonNoStore({ ok: true, deleted: true, closed: true });
  } catch (error) {
    logWatchRouteError("watch-rooms/close", error);
    return jsonNoStore(
      { ok: false, error: "Could not close watch room." },
      500,
    );
  }
}
