import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { isUuid, memberDisplayName } from "@/lib/teams";
import {
  computeCommonAvailability,
  suggestedContestsOnDates,
  upcomingDateKeys,
  validateAvailabilityDates,
} from "@/lib/teamAvailability";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ id: string }> };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

async function loadAvailability(teamId: string) {
  const pool = getPool();
  const [membersResult, availabilityResult, contests] = await Promise.all([
    pool.query<{ user_id: string; cf_handle: string | null }>(
      `SELECT tm.user_id, u.cf_handle
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
        WHERE tm.team_id = $1
        ORDER BY tm.joined_at ASC`,
      [teamId]
    ),
    pool.query<{ user_id: string; dates: string[] | null }>(
      "SELECT user_id, dates FROM team_availability WHERE team_id = $1",
      [teamId]
    ),
    getUpcomingContests(),
  ]);
  const byUser = new Map(
    availabilityResult.rows.map((row) => [String(row.user_id), row.dates ?? []])
  );
  const members = membersResult.rows.map((row) => ({
    userId: String(row.user_id),
    displayName: memberDisplayName({ userId: row.user_id, cfHandle: row.cf_handle }),
    dates: byUser.get(String(row.user_id)) ?? [],
  }));
  const common = computeCommonAvailability(members);
  const suggested = suggestedContestsOnDates(contests, common.commonDates)
    .slice(0, 10)
    .map((contest) => ({
      id: String(contest.id),
      name: contest.name,
      platform: contest.platform,
      platformKey: contest.platformKey,
      startTime: contest.startTime,
      url: contest.url,
    }));
  return {
    members,
    commonDates: common.commonDates,
    suggestedContests: suggested,
  };
}

export async function GET(_request: NextRequest, context: RouteContext) {
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const { id } = await context.params;
  if (!isUuid(id)) return json({ ok: false, error: "Team not found." }, 404);
  try {
    const membership = await getPool().query(
      "SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2",
      [id, user.id]
    );
    if ((membership.rowCount ?? 0) === 0) return json({ ok: false, error: "Team not found." }, 404);
    const data = await loadAvailability(id);
    return json({
      ok: true,
      teamId: id,
      nextDays: upcomingDateKeys(Date.now(), 7),
      ...data,
      viewerUserId: String(user.id),
    });
  } catch (error) {
    console.error("[teams/availability] load failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load team availability." }, 500);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("teams-availability", user.id, 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const { id } = await context.params;
  if (!isUuid(id)) return json({ ok: false, error: "Team not found." }, 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const raw = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const validation = validateAvailabilityDates(raw.dates, Date.now());
  if (!validation.ok) return json({ ok: false, error: validation.error }, 400);

  try {
    const membership = await getPool().query(
      "SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2",
      [id, user.id]
    );
    if ((membership.rowCount ?? 0) === 0) return json({ ok: false, error: "Team not found." }, 404);
    await getPool().query(
      `INSERT INTO team_availability (team_id, user_id, dates, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (team_id, user_id) DO UPDATE SET dates = EXCLUDED.dates, updated_at = NOW()`,
      [id, user.id, validation.dates]
    );
    return json({ ok: true, dates: validation.dates });
  } catch (error) {
    console.error("[teams/availability] save failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not save availability." }, 500);
  }
}
