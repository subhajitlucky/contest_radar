import { NextRequest } from "next/server";
import type { PoolClient } from "pg";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  DUPLICATE_HANDLE_ERROR,
  checkJoinEligibility,
  extractRoomCode,
  normalizeCfHandle,
} from "@/lib/watchRooms";
import {
  CF_HANDLE_REQUIRED_JOIN,
  cfHandleRequired,
  invalidOrigin,
  isUniqueViolation,
  jsonNoStore,
  logWatchRouteError,
  readJsonObject,
  roomNotFound,
  serviceUnavailable,
  signInRequired,
} from "../_utils";

export const dynamic = "force-dynamic";

const JOIN_RATE_LIMIT = 60;
const JOIN_RATE_WINDOW_SECONDS = 600;

type JoinRoomRow = {
  id: string;
  code: string;
  title: string;
  owner_user_id: string;
};

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const payload = await readJsonObject(request);
  if (!payload) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }

  const code = extractRoomCode(payload.code);
  if (!code) return roomNotFound();

  let client: PoolClient | null = null;
  try {
    const limit = await rateLimit(
      "watch-rooms-join",
      user.id,
      JOIN_RATE_LIMIT,
      JOIN_RATE_WINDOW_SECONDS,
    );
    if (!limit.ok) return rateLimitResponse(limit);

    client = await getPool().connect();
    await client.query("BEGIN");

    const userResult = await client.query<{ cf_handle: string | null }>(
      "SELECT cf_handle FROM users WHERE id = $1 FOR UPDATE",
      [user.id],
    );
    if ((userResult.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return signInRequired();
    }

    const cfHandle = normalizeCfHandle(userResult.rows[0]?.cf_handle ?? null);
    if (!cfHandle) {
      await client.query("ROLLBACK");
      return cfHandleRequired(CF_HANDLE_REQUIRED_JOIN);
    }

    const roomResult = await client.query<JoinRoomRow>(
      `SELECT id, code, title, owner_user_id
         FROM watch_rooms
        WHERE code = $1 AND expires_at > NOW()
        FOR UPDATE`,
      [code],
    );
    const room = roomResult.rows[0];
    if (!room) {
      await client.query("ROLLBACK");
      return roomNotFound();
    }

    const existing = await client.query<{ role: string; cf_handle: string }>(
      "SELECT role, cf_handle FROM watch_room_members WHERE room_id = $1 AND user_id = $2",
      [room.id, user.id],
    );
    if (existing.rows[0]) {
      await client.query("COMMIT");
      return jsonNoStore({
        ok: true,
        alreadyMember: true,
        room: { id: room.id, code: room.code, title: room.title },
      });
    }

    const countResult = await client.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM watch_room_members WHERE room_id = $1",
      [room.id],
    );
    const memberCount = Number(countResult.rows[0]?.count ?? 0);

    const duplicateResult = await client.query<{ user_id: string }>(
      `SELECT user_id
         FROM watch_room_members
        WHERE room_id = $1 AND lower(cf_handle) = lower($2)
        LIMIT 1`,
      [room.id, cfHandle],
    );

    const eligibility = checkJoinEligibility({
      memberCount,
      alreadyMember: false,
      duplicateHandle: (duplicateResult.rowCount ?? 0) > 0,
    });
    if (!eligibility.ok) {
      await client.query("ROLLBACK");
      return jsonNoStore(
        { ok: false, code: eligibility.code, error: eligibility.error },
        409,
      );
    }

    await client.query(
      `INSERT INTO watch_room_members (room_id, user_id, cf_handle, role)
       VALUES ($1, $2, $3, 'member')
       ON CONFLICT (room_id, user_id) DO NOTHING`,
      [room.id, user.id, cfHandle],
    );

    await client.query("COMMIT");

    return jsonNoStore({
      ok: true,
      alreadyMember: false,
      room: { id: room.id, code: room.code, title: room.title },
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }
    }
    if (isUniqueViolation(error)) {
      return jsonNoStore(
        { ok: false, code: "handle_taken", error: DUPLICATE_HANDLE_ERROR },
        409,
      );
    }
    logWatchRouteError("watch-rooms/join", error);
    return jsonNoStore({ ok: false, error: "Could not join watch room." }, 500);
  } finally {
    client?.release();
  }
}
