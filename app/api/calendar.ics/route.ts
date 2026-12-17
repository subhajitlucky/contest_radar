import { NextRequest, NextResponse } from "next/server";
import { getUpcomingContests } from "@/lib/contestSchedule";
import {
  buildCalendarFeedMeta,
  filterCalendarContests,
  parseCalendarFeedParams,
} from "@/lib/calendarPlan";
import { buildCalendar, toICSDate } from "@/lib/ics";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { platforms, days } = parseCalendarFeedParams(request.nextUrl.searchParams);
  const allContests = await getUpcomingContests();

  // Without `days`, keep the original single-platform behaviour exactly
  // (including passing through `getUpcomingContests()` untouched when no
  // valid platform is requested). With `days`, keep live contests and
  // contests starting inside the window: end >= now && start <= now + days.
  const contests =
    days === null
      ? platforms === null
        ? allContests
        : allContests.filter((contest) => platforms.includes(contest.platformKey))
      : filterCalendarContests(allContests, { platforms, days, now: new Date() });

  const stamp = toICSDate(new Date().toISOString());
  const meta = buildCalendarFeedMeta(platforms, days);
  const body = buildCalendar(contests, stamp, meta.calendarName);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${meta.filename}"`,
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
