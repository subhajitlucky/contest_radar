import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import type { PoolClient } from "pg";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  MAX_JOINED_TEAMS,
  MAX_OWNED_TEAMS,
  generateInviteCode,
  validateTeamDescription,
  validateTeamName,
} from "@/lib/teams";
import {
  invalidOrigin,
  isUniqueViolation,
  jsonNoStore,
  logTeamRouteError,
  readJsonObject,
  serviceUnavailable,
  signInRequired,
} from "./_utils";

export const dynamic = "force-dynamic";

const MAX_INVITE_CODE_ATTEMPTS = 5;
const CREATE_RATE_LIMIT = 20;
const CREATE_RATE_WINDOW_SECONDS = 3600;

type TeamListRow = {
  id: string;
  name: string;
  description: string | null;
  invite_code: string;
  role: string;
  created_at: Date | string;
  member_count: number;
};

type TeamCreateRow = {
  id: string;
  name: string;
  description: string | null;
  invite_code: string;
  created_at: Date | string;
};

export async function GET() {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  try {
    const result = await getPool().query<TeamListRow>(
      `SELECT t.id, t.name, t.description, t.invite_code, tm.role, t.created_at,
              (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS member_count
       FROM team_members tm
       JOIN teams t ON t.id = tm.team_id
       WHERE tm.user_id = $1
       ORDER BY t.created_at DESC, t.id DESC`,
      [user.id],
    );

    return jsonNoStore({
      ok: true,
      teams: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        inviteCode: row.invite_code,
        role: row.role,
        memberCount: Number(row.member_count) || 0,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    });
  } catch (error) {
    logTeamRouteError("teams/list", error);
    return jsonNoStore({ ok: false, error: "Could not load teams." }, 500);
  }
}

async function insertTeamWithUniqueInviteCode(
  client: PoolClient,
  input: { name: string; description: string | null; ownerUserId: string },
): Promise<TeamCreateRow> {
  for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt += 1) {
    const id = randomUUID();
    const inviteCode = generateInviteCode();
    const savepoint = `team_insert_${attempt}`;

    await client.query(`SAVEPOINT ${savepoint}`);
    try {
      const inserted = await client.query<TeamCreateRow>(
        `INSERT INTO teams (id, name, description, invite_code, owner_user_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, description, invite_code, created_at`,
        [id, input.name, input.description, inviteCode, input.ownerUserId],
      );
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      const row = inserted.rows[0];
      if (!row) throw new Error("Team insert returned no row");
      return row;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      if (!isUniqueViolation(error)) throw error;
    }
  }

  throw new Error("Could not allocate a unique invite code");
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

  const name = validateTeamName(payload.name);
  if (!name.ok) {
    return jsonNoStore({ ok: false, error: name.error }, 400);
  }

  const description = validateTeamDescription(payload.description);
  if (!description.ok) {
    return jsonNoStore({ ok: false, error: description.error }, 400);
  }

  let client: PoolClient | null = null;
  try {
    const limit = await rateLimit(
      "teams-create",
      user.id,
      CREATE_RATE_LIMIT,
      CREATE_RATE_WINDOW_SECONDS,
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

    const counts = await client.query<{ owned: number; memberships: number }>(
      `SELECT
         (SELECT COUNT(*)::int FROM teams WHERE owner_user_id = $1) AS owned,
         (SELECT COUNT(*)::int FROM team_members WHERE user_id = $1) AS memberships`,
      [user.id],
    );
    const owned = Number(counts.rows[0]?.owned ?? 0);
    const memberships = Number(counts.rows[0]?.memberships ?? 0);

    if (owned >= MAX_OWNED_TEAMS) {
      await client.query("ROLLBACK");
      return jsonNoStore(
        {
          ok: false,
          error: `You can own at most ${MAX_OWNED_TEAMS} teams.`,
        },
        409,
      );
    }
    if (memberships >= MAX_JOINED_TEAMS) {
      await client.query("ROLLBACK");
      return jsonNoStore(
        {
          ok: false,
          error: `You can be a member of at most ${MAX_JOINED_TEAMS} teams.`,
        },
        409,
      );
    }

    const row = await insertTeamWithUniqueInviteCode(client, {
      name: name.value,
      description: description.value,
      ownerUserId: user.id,
    });

    await client.query(
      "INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'owner')",
      [row.id, user.id],
    );

    await client.query("COMMIT");

    return jsonNoStore(
      {
        ok: true,
        team: {
          id: row.id,
          name: row.name,
          description: row.description,
          inviteCode: row.invite_code,
          role: "owner",
          memberCount: 1,
          createdAt: new Date(row.created_at).toISOString(),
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
    logTeamRouteError("teams/create", error);
    return jsonNoStore({ ok: false, error: "Could not create team." }, 500);
  } finally {
    client?.release();
  }
}
