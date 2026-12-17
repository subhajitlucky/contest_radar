import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { getWeekStreaks } from "@/lib/streak";
import {
  canDeleteTeam,
  canLeaveTeam,
  canManageTeam,
  generateInviteCode,
  isTeamRole,
  isUuid,
  memberDisplayName,
  sortTeamLeaderboard,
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
  teamNotFound,
} from "../_utils";

export const dynamic = "force-dynamic";

const MAX_INVITE_CODE_ATTEMPTS = 5;
const UPDATE_RATE_LIMIT = 60;
const UPDATE_RATE_WINDOW_SECONDS = 600;
const REMOVE_RATE_LIMIT = 30;

type TeamDetailRow = {
  id: string;
  name: string;
  description: string | null;
  invite_code: string;
  owner_user_id: string;
  created_at: Date | string;
  role: string;
  joined_at: Date | string;
  member_count: number;
};

type TeamMemberRow = {
  user_id: string;
  role: string;
  joined_at: Date | string;
  cf_handle: string | null;
  cf_rating: number | null;
};

type HistoryRow = {
  user_id: string;
  timestamp: string | number;
};

type UpcomingContestSummary = {
  id: string;
  name: string;
  platform: string;
  platformKey: string;
  startTime: string;
  url: string;
};

function toIso(value: Date | string): string {
  return new Date(value).toISOString();
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { id } = await params;
  if (!isUuid(id)) return teamNotFound();

  try {
    const pool = getPool();
    const teamResult = await pool.query<TeamDetailRow>(
      `SELECT t.id, t.name, t.description, t.invite_code, t.owner_user_id, t.created_at,
              tm.role, tm.joined_at,
              (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS member_count
       FROM teams t
       JOIN team_members tm ON tm.team_id = t.id
       WHERE t.id = $1 AND tm.user_id = $2`,
      [id, user.id],
    );
    const teamRow = teamResult.rows[0];
    if (!teamRow) return teamNotFound();

    const membersResult = await pool.query<TeamMemberRow>(
      `SELECT tm.user_id, tm.role, tm.joined_at, u.cf_handle, u.cf_rating
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = $1`,
      [id],
    );

    const memberIds = membersResult.rows.map((row) => String(row.user_id));
    const historyByUser = new Map<string, number[]>();

    if (memberIds.length > 0) {
      const historyResult = await pool.query<HistoryRow>(
        `SELECT user_id, timestamp
         FROM user_contest_history
         WHERE user_id = ANY($1::bigint[])`,
        [memberIds],
      );
      for (const row of historyResult.rows) {
        const memberId = String(row.user_id);
        const list = historyByUser.get(memberId) ?? [];
        list.push(Number(row.timestamp));
        historyByUser.set(memberId, list);
      }
    }

    const roster = membersResult.rows.map((row) => {
      const userId = String(row.user_id);
      const cfHandle =
        typeof row.cf_handle === "string" && row.cf_handle.trim().length > 0
          ? row.cf_handle.trim()
          : null;
      const cfRating =
        cfHandle && typeof row.cf_rating === "number" ? row.cf_rating : null;
      const timestamps = historyByUser.get(userId) ?? [];
      const role = isTeamRole(row.role) ? row.role : "member";

      return {
        userId,
        displayName: memberDisplayName({ userId, cfHandle }),
        cfHandle,
        cfRating,
        contests: timestamps.length,
        streak: getWeekStreaks(timestamps).current,
        role,
        joinedAt: toIso(row.joined_at),
      };
    });

    const viewerId = String(user.id);
    const sorted = sortTeamLeaderboard(roster);
    const members = sorted.map((member, index) => ({
      rank: index + 1,
      displayName: member.displayName,
      cfHandle: member.cfHandle,
      cfRating: member.cfRating,
      contests: member.contests,
      streak: member.streak,
      role: member.role,
      joinedAt: member.joinedAt,
      isSelf: member.userId === viewerId,
    }));
    const leaderboard = members.map((member) => ({
      rank: member.rank,
      displayName: member.displayName,
      cfHandle: member.cfHandle,
      cfRating: member.cfRating,
      contests: member.contests,
      streak: member.streak,
    }));

    let upcomingContestCount = 0;
    let upcomingContests: UpcomingContestSummary[] = [];
    try {
      const contests = await getUpcomingContests();
      upcomingContestCount = contests.length;
      upcomingContests = contests.slice(0, 4).map((contest) => ({
        id: String(contest.id),
        name: contest.name,
        platform: contest.platform,
        platformKey: contest.platformKey,
        startTime: contest.startTime,
        url: contest.url,
      }));
    } catch (error) {
      console.error(
        "[teams/detail] upcoming contests lookup failed:",
        error instanceof Error ? error.message : error,
      );
    }

    const role = isTeamRole(teamRow.role) ? teamRow.role : "member";

    return jsonNoStore({
      ok: true,
      team: {
        id: teamRow.id,
        name: teamRow.name,
        description: teamRow.description,
        inviteCode: teamRow.invite_code,
        role,
        memberCount: Number(teamRow.member_count) || members.length,
        createdAt: toIso(teamRow.created_at),
        joinedAt: toIso(teamRow.joined_at),
      },
      viewer: {
        role,
        canManage: canManageTeam(role),
        isOwner: canDeleteTeam(role),
      },
      members,
      leaderboard,
      upcomingContestCount,
      upcomingContests,
    });
  } catch (error) {
    logTeamRouteError("teams/detail", error);
    return jsonNoStore({ ok: false, error: "Could not load team." }, 500);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { id } = await params;
  if (!isUuid(id)) return teamNotFound();

  const payload = await readJsonObject(request);
  if (!payload) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }

  try {
    const limit = await rateLimit(
      "teams-update",
      user.id,
      UPDATE_RATE_LIMIT,
      UPDATE_RATE_WINDOW_SECONDS,
    );
    if (!limit.ok) return rateLimitResponse(limit);

    const pool = getPool();
    const membership = await pool.query<{ role: string }>(
      "SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2",
      [id, user.id],
    );
    const memberRole = membership.rows[0]?.role;
    if (!memberRole) return teamNotFound();
    if (!canManageTeam(memberRole)) {
      return jsonNoStore(
        { ok: false, error: "Only team owners and admins can update this team." },
        403,
      );
    }

    const action = payload.action;
    if (action !== undefined && action !== "regenerate") {
      return jsonNoStore({ ok: false, error: "Invalid action." }, 400);
    }

    if (action === "regenerate") {
      for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt += 1) {
        const inviteCode = generateInviteCode();
        try {
          const updated = await pool.query<{ invite_code: string }>(
            `UPDATE teams AS t
             SET invite_code = $1
             WHERE t.id = $2
               AND EXISTS (
                 SELECT 1
                 FROM team_members tm
                 WHERE tm.team_id = t.id
                   AND tm.user_id = $3
                   AND tm.role IN ('owner', 'admin')
               )
             RETURNING t.invite_code`,
            [inviteCode, id, user.id],
          );
          const row = updated.rows[0];
          if (!row) return teamNotFound();
          return jsonNoStore({ ok: true, inviteCode: row.invite_code });
        } catch (error) {
          if (!isUniqueViolation(error)) throw error;
        }
      }
      throw new Error("Could not allocate a unique invite code");
    }

    const hasName = Object.hasOwn(payload, "name");
    const hasDescription = Object.hasOwn(payload, "description");
    if (!hasName && !hasDescription) {
      return jsonNoStore(
        { ok: false, error: "Provide a name or description to update." },
        400,
      );
    }

    const assignments: string[] = [];
    const values: unknown[] = [];

    if (hasName) {
      const name = validateTeamName(payload.name);
      if (!name.ok) {
        return jsonNoStore({ ok: false, error: name.error }, 400);
      }
      values.push(name.value);
      assignments.push(`name = $${values.length}`);
    }

    if (hasDescription) {
      const description = validateTeamDescription(payload.description);
      if (!description.ok) {
        return jsonNoStore({ ok: false, error: description.error }, 400);
      }
      values.push(description.value);
      assignments.push(`description = $${values.length}`);
    }

    values.push(id);
    const idPlaceholder = `$${values.length}`;
    values.push(user.id);
    const userPlaceholder = `$${values.length}`;

    const updated = await pool.query<{
      id: string;
      name: string;
      description: string | null;
      invite_code: string;
      created_at: Date | string;
    }>(
      `UPDATE teams AS t
       SET ${assignments.join(", ")}
       WHERE t.id = ${idPlaceholder}
         AND EXISTS (
           SELECT 1
           FROM team_members tm
           WHERE tm.team_id = t.id
             AND tm.user_id = ${userPlaceholder}
             AND tm.role IN ('owner', 'admin')
         )
       RETURNING t.id, t.name, t.description, t.invite_code, t.created_at`,
      values,
    );
    const row = updated.rows[0];
    if (!row) return teamNotFound();

    return jsonNoStore({
      ok: true,
      team: {
        id: row.id,
        name: row.name,
        description: row.description,
        inviteCode: row.invite_code,
        role: memberRole,
        createdAt: toIso(row.created_at),
      },
    });
  } catch (error) {
    logTeamRouteError("teams/update", error);
    return jsonNoStore({ ok: false, error: "Could not update team." }, 500);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { id } = await params;
  if (!isUuid(id)) return teamNotFound();

  let action: string | null = new URL(request.url).searchParams.get("action");
  if (action === null) {
    try {
      const body: unknown = await request.json();
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const candidate = (body as { action?: unknown }).action;
        if (typeof candidate === "string") action = candidate;
      }
    } catch {
      // No JSON body; treat as a plain team delete request.
    }
  }

  if (action !== null && action !== "leave" && action !== "delete") {
    return jsonNoStore({ ok: false, error: "Invalid action." }, 400);
  }
  const leave = action === "leave";

  try {
    const limit = await rateLimit(
      "teams-remove",
      user.id,
      REMOVE_RATE_LIMIT,
      UPDATE_RATE_WINDOW_SECONDS,
    );
    if (!limit.ok) return rateLimitResponse(limit);

    const pool = getPool();
    const membership = await pool.query<{ role: string }>(
      "SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2",
      [id, user.id],
    );
    const role = membership.rows[0]?.role;
    if (!role) return teamNotFound();

    if (leave) {
      if (!canLeaveTeam(role)) {
        return jsonNoStore(
          {
            ok: false,
            error: "The team owner cannot leave. Delete the team instead.",
          },
          409,
        );
      }
      await pool.query(
        "DELETE FROM team_members WHERE team_id = $1 AND user_id = $2",
        [id, user.id],
      );
      return jsonNoStore({ ok: true, left: true });
    }

    if (!canDeleteTeam(role)) {
      return jsonNoStore(
        { ok: false, error: "Only the team owner can delete this team." },
        403,
      );
    }

    const deleted = await pool.query(
      "DELETE FROM teams WHERE id = $1 AND owner_user_id = $2 RETURNING id",
      [id, user.id],
    );
    if ((deleted.rowCount ?? 0) === 0) return teamNotFound();

    return jsonNoStore({ ok: true, deleted: true });
  } catch (error) {
    logTeamRouteError("teams/delete", error);
    return jsonNoStore(
      { ok: false, error: leave ? "Could not leave team." : "Could not delete team." },
      500,
    );
  }
}
