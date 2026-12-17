import { NextRequest } from "next/server";
import type { PoolClient } from "pg";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { isRoomOwner, isWatchRoomRole, normalizeRoomCode } from "@/lib/watchRooms";
import {
  OWNER_CLOSE_ERROR,
  invalidOrigin,
  jsonNoStore,
  logWatchRouteError,
  roomNotFound,
  serviceUnavailable,
  signInRequired,
} from "../../_utils";

export const dynamic = "force-dynamic";

const LEAVE_RATE_LIMIT = 60;
const LEAVE_RATE_WINDOW_SECONDS = 600;

export async function POST(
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

  let client: PoolClient | null = null;
  try {
    const limit = await rateLimit(
      "watch-rooms-leave",
      user.id,
      LEAVE_RATE_LIMIT,
      LEAVE_RATE_WINDOW_SECONDS,
    );
    if (!limit.ok) return rateLimitResponse(limit);

    client = await getPool().connect();
    await client.query("BEGIN");

    const roomResult = await client.query<{
      id: string;
      owner_user_id: string;
    }>(
      `SELECT id, owner_user_id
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

    const membership = await client.query<{ role: string }>(
      "SELECT role FROM watch_room_members WHERE room_id = $1 AND user_id = $2",
      [room.id, user.id],
    );
    const role = membership.rows[0]?.role;
    if (!role) {
      await client.query("ROLLBACK");
      return roomNotFound();
    }

    if (
      (isWatchRoomRole(role) && isRoomOwner(role)) ||
      String(room.owner_user_id) === String(user.id)
    ) {
      await client.query("ROLLBACK");
      return jsonNoStore({ ok: false, error: OWNER_CLOSE_ERROR }, 409);
    }

    await client.query(
      "DELETE FROM watch_room_members WHERE room_id = $1 AND user_id = $2",
      [room.id, user.id],
    );
    await client.query("COMMIT");

    return jsonNoStore({ ok: true, left: true });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }
    }
    logWatchRouteError("watch-rooms/leave", error);
    return jsonNoStore({ ok: false, error: "Could not leave watch room." }, 500);
  } finally {
    client?.release();
  }
}
