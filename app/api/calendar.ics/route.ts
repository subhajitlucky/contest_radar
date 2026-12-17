import { NextRequest, NextResponse } from "next/server";
import { getUpcomingContests } from "@/lib/contestSchedule";
import {
  buildCalendarFeedMeta,
  filterCalendarContests,
  parseCalendarFeedParams,
} from "@/lib/calendarPlan";
import {
  type CommunityCalendarEvent,
  filterCommunityEventsForWindow,
} from "@/lib/community";
import { listApprovedCommunityContestsForCalendar } from "@/lib/communityStore";
import {
  buildCalendar,
  buildCalendarWithCommunity,
  toICSDate,
} from "@/lib/ics";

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

  const includeCommunityParam = request.nextUrl.searchParams.get("includeCommunity");
  const includeCommunity =
    includeCommunityParam !== "0" &&
    (platforms === null || includeCommunityParam === "1");

  let communityEvents: CommunityCalendarEvent[] = [];
  if (includeCommunity) {
    const now = new Date();
    try {
      const fetched = await listApprovedCommunityContestsForCalendar(
        {
          contestId: null,
          mode: null,
          region: null,
          tag: null,
          limit: 200,
        },
        now,
      );
      communityEvents = filterCommunityEventsForWindow(fetched, days, now);
    } catch (error) {
      // Keep the main platform feed working when the community board database
      // is unavailable or its tables have not been migrated yet.
      console.error(
        "[calendar.ics] community events unavailable:",
        error instanceof Error ? error.message : error,
      );
      communityEvents = [];
    }
  }

  const stamp = toICSDate(new Date().toISOString());
  const meta = buildCalendarFeedMeta(platforms, days);
  const body =
    communityEvents.length > 0
      ? buildCalendarWithCommunity(contests, communityEvents, stamp, meta.calendarName)
      : buildCalendar(contests, stamp, meta.calendarName);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${meta.filename}"`,
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
