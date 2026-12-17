import { NextRequest, NextResponse } from "next/server";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { buildCalendar, toICSDate } from "@/lib/ics";
import { isUuid, normalizeInviteCode } from "@/lib/teams";
import {
  jsonNoStore,
  logTeamRouteError,
  serviceUnavailable,
  teamNotFound,
} from "../../_utils";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const { id } = await params;
  const code = normalizeInviteCode(request.nextUrl.searchParams.get("code"));
  if (!isUuid(id) || !code) return teamNotFound();

  try {
    const teamResult = await getPool().query<{ name: string }>(
      "SELECT name FROM teams WHERE id = $1 AND invite_code = $2",
      [id, code],
    );
    const team = teamResult.rows[0];
    if (!team) return teamNotFound();

    const contests = await getUpcomingContests();
    const body = buildCalendar(
      contests,
      toICSDate(new Date().toISOString()),
      `${team.name} · ContestRadar`,
    );

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="contestradar-team.ics"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logTeamRouteError("teams/calendar", error);
    return jsonNoStore({ ok: false, error: "Could not load calendar feed." }, 500);
  }
}
