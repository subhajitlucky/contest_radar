import { NextRequest } from "next/server";
import type { PoolClient } from "pg";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { MAX_JOINED_TEAMS, normalizeInviteCode } from "@/lib/teams";
import {
  invalidOrigin,
  jsonNoStore,
  logTeamRouteError,
  readJsonObject,
  serviceUnavailable,
  signInRequired,
} from "../_utils";

export const dynamic = "force-dynamic";

const JOIN_RATE_LIMIT = 30;
const JOIN_RATE_WINDOW_SECONDS = 600;

function invalidInviteCode() {
  return jsonNoStore({ ok: false, error: "Invalid invite code." }, 404);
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

  const inviteCode = normalizeInviteCode(payload.inviteCode);
  if (!inviteCode) return invalidInviteCode();

  let client: PoolClient | null = null;
  try {
    const limit = await rateLimit(
      "teams-join",
      user.id,
      JOIN_RATE_LIMIT,
      JOIN_RATE_WINDOW_SECONDS,
    );
    if (!limit.ok) return rateLimitResponse(limit);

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

    const teamResult = await client.query<{
      id: string;
      name: string;
      invite_code: string;
    }>(
      `SELECT id, name, invite_code
       FROM teams
       WHERE invite_code = $1
       FOR SHARE`,
      [inviteCode],
    );
    const team = teamResult.rows[0];
    if (!team) {
      await client.query("ROLLBACK");
      return invalidInviteCode();
    }

    const existing = await client.query<{ role: string }>(
      "SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2",
      [team.id, user.id],
    );
    if (existing.rows[0]) {
      await client.query("COMMIT");
      return jsonNoStore({
        ok: true,
        alreadyMember: true,
        team: {
          id: team.id,
          name: team.name,
          inviteCode: team.invite_code,
        },
      });
    }

    const countResult = await client.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM team_members WHERE user_id = $1",
      [user.id],
    );
    if (Number(countResult.rows[0]?.count ?? 0) >= MAX_JOINED_TEAMS) {
      await client.query("ROLLBACK");
      return jsonNoStore(
        {
          ok: false,
          error: `You can be a member of at most ${MAX_JOINED_TEAMS} teams.`,
        },
        409,
      );
    }

    await client.query(
      `INSERT INTO team_members (team_id, user_id, role)
       VALUES ($1, $2, 'member')
       ON CONFLICT (team_id, user_id) DO NOTHING`,
      [team.id, user.id],
    );
    await client.query("COMMIT");

    return jsonNoStore({
      ok: true,
      alreadyMember: false,
      team: {
        id: team.id,
        name: team.name,
        inviteCode: team.invite_code,
      },
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }
    }
    logTeamRouteError("teams/join", error);
    return jsonNoStore({ ok: false, error: "Could not join team." }, 500);
  } finally {
    client?.release();
  }
}
