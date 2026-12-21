import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { getWeekStreaks } from "@/lib/streak";
import {
  buildTeamAgentSummary,
  validateTeamNoteInput,
  type TeamAgentMemberInput,
} from "@/lib/teamAgent";
import {
  computeCommonAvailability,
  type MemberAvailability,
} from "@/lib/teamAvailability";
import { isUuid, memberDisplayName } from "@/lib/teams";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ id: string }> };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function serializeNote(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    kind: String(row.kind),
    content: String(row.content),
    authorUserId: row.author_user_id === null || row.author_user_id === undefined ? null : String(row.author_user_id),
    authorName: row.author_display ? String(row.author_display) : null,
    createdAt: new Date(row.created_at as string).toISOString(),
  };
}

async function loadRoom(teamId: string, viewerUserId: string) {
  const pool = getPool();
  const [membersResult, availabilityResult, notesResult, contests] = await Promise.all([
    pool.query<{
      user_id: string;
      cf_handle: string | null;
      cf_rating: number | null;
      role: string;
    }>(
      `SELECT tm.user_id::text, u.cf_handle, u.cf_rating, tm.role
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
        WHERE tm.team_id = $1
        ORDER BY tm.joined_at ASC`,
      [teamId]
    ),
    pool.query<{ user_id: string; dates: string[] | null }>(
      "SELECT user_id::text, dates FROM team_availability WHERE team_id = $1",
      [teamId]
    ),
    pool.query(
      `SELECT n.id::text, n.kind, n.content, n.author_user_id::text,
              u.cf_handle AS author_handle, u.email AS author_email, n.created_at
         FROM team_agent_notes n
         LEFT JOIN users u ON u.id = n.author_user_id
        WHERE n.team_id = $1
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT 100`,
      [teamId]
    ),
    getUpcomingContests(),
  ]);

  const memberIds = membersResult.rows.map((row) => String(row.user_id));
  const [handlesResult, historyResult] = await Promise.all([
    memberIds.length > 0
      ? pool.query<{ user_id: string; platform: string }>(
          `SELECT user_id::text, platform FROM user_platform_handles
            WHERE user_id = ANY($1::bigint[])`,
          [memberIds]
        )
      : Promise.resolve({ rows: [] as Array<{ user_id: string; platform: string }> }),
    memberIds.length > 0
      ? pool.query<{ user_id: string; timestamp: string | number }>(
          `SELECT user_id::text, timestamp FROM user_contest_history
            WHERE user_id = ANY($1::bigint[])`,
          [memberIds]
        )
      : Promise.resolve({ rows: [] as Array<{ user_id: string; timestamp: string | number }> }),
  ]);

  const platformsByUser = new Map<string, string[]>();
  for (const row of handlesResult.rows) {
    const list = platformsByUser.get(String(row.user_id)) ?? [];
    list.push(String(row.platform));
    platformsByUser.set(String(row.user_id), list);
  }
  const historyByUser = new Map<string, number[]>();
  for (const row of historyResult.rows) {
    const list = historyByUser.get(String(row.user_id)) ?? [];
    list.push(Number(row.timestamp));
    historyByUser.set(String(row.user_id), list);
  }
  const availabilityByUser = new Map(
    availabilityResult.rows.map((row) => [String(row.user_id), row.dates ?? []])
  );

  const availabilityMembers: MemberAvailability[] = membersResult.rows.map((row) => ({
    userId: String(row.user_id),
    displayName: memberDisplayName({ userId: row.user_id, cfHandle: row.cf_handle }),
    dates: availabilityByUser.get(String(row.user_id)) ?? [],
  }));
  const common = computeCommonAvailability(availabilityMembers);

  const agentMembers: TeamAgentMemberInput[] = membersResult.rows.map((row) => {
    const userId = String(row.user_id);
    const timestamps = historyByUser.get(userId) ?? [];
    const streaks = getWeekStreaks(timestamps);
    const platforms = platformsByUser.get(userId) ?? [];
    if (row.cf_handle && !platforms.includes("codeforces")) platforms.push("codeforces");
    return {
      userId,
      displayName: memberDisplayName({ userId, cfHandle: row.cf_handle }),
      cfHandle: row.cf_handle ?? null,
      cfRating: row.cf_rating ?? null,
      role: String(row.role),
      contests: timestamps.length,
      streak: streaks.current,
      platforms,
    };
  });

  const summary = buildTeamAgentSummary({
    members: agentMembers,
    commonDates: common.commonDates,
    contests,
  });

  const notes = notesResult.rows.map((row) =>
    serializeNote({
      ...row,
      author_display: row.author_handle ? String(row.author_handle) : null,
    })
  );

  return {
    summary,
    members: agentMembers.map((member) => ({
      userId: member.userId,
      displayName: member.displayName,
      cfHandle: member.cfHandle,
      cfRating: member.cfRating,
      role: member.role,
      contests: member.contests,
      streak: member.streak,
      platforms: member.platforms,
      isSelf: member.userId === viewerUserId,
    })),
    commonDates: common.commonDates,
    notes,
    viewerUserId,
  };
}

async function membershipFor(teamId: string, userId: string) {
  const result = await getPool().query<{ role: string }>(
    "SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2",
    [teamId, userId]
  );
  return result.rows[0] ?? null;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const { id } = await context.params;
  if (!isUuid(id)) return json({ ok: false, error: "Team not found." }, 404);
  try {
    const membership = await membershipFor(id, user.id);
    if (!membership) return json({ ok: false, error: "Team not found." }, 404);
    const room = await loadRoom(id, String(user.id));
    return json({ ok: true, teamId: id, viewerRole: membership.role, ...room });
  } catch (error) {
    console.error("[teams/agent] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load the team agent room." }, 500);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("teams-agent-notes", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const { id } = await context.params;
  if (!isUuid(id)) return json({ ok: false, error: "Team not found." }, 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateTeamNoteInput(body);
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  try {
    const membership = await membershipFor(id, user.id);
    if (!membership) return json({ ok: false, error: "Team not found." }, 404);
    const inserted = await getPool().query(
      `INSERT INTO team_agent_notes (team_id, author_user_id, kind, content)
       VALUES ($1, $2, $3, $4)
       RETURNING id::text, kind, content, author_user_id::text, created_at`,
      [id, user.id, validated.value.kind, validated.value.content]
    );
    const row = inserted.rows[0];
    return json(
      {
        ok: true,
        note: serializeNote({ ...row, author_display: null }),
      },
      201
    );
  } catch (error) {
    console.error("[teams/agent] POST failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not save the room note." }, 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("teams-agent-notes", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const { id } = await context.params;
  if (!isUuid(id)) return json({ ok: false, error: "Team not found." }, 404);
  const noteId = request.nextUrl.searchParams.get("noteId");
  if (!noteId || !/^\d{1,18}$/.test(noteId)) {
    return json({ ok: false, error: "Invalid note id." }, 400);
  }
  try {
    const membership = await membershipFor(id, user.id);
    if (!membership) return json({ ok: false, error: "Team not found." }, 404);
    const existing = await getPool().query<{ author_user_id: string | null }>(
      "SELECT author_user_id::text FROM team_agent_notes WHERE team_id = $1 AND id = $2",
      [id, noteId]
    );
    const note = existing.rows[0];
    if (!note) return json({ ok: false, error: "Note not found." }, 404);
    const canManage = membership.role === "owner" || membership.role === "admin";
    if (!canManage && String(note.author_user_id) !== String(user.id)) {
      return json({ ok: false, error: "You can only delete your own notes." }, 403);
    }
    await getPool().query("DELETE FROM team_agent_notes WHERE team_id = $1 AND id = $2", [
      id,
      noteId,
    ]);
    return json({ ok: true, deleted: noteId });
  } catch (error) {
    console.error("[teams/agent] DELETE failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not delete the room note." }, 500);
  }
}
