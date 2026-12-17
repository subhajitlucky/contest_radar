import { NextRequest, NextResponse } from "next/server";
import {
  type CommunityCalendarEvent,
  parseCommunityCalendarParams,
} from "@/lib/community";
import { listApprovedCommunityContestsForCalendar } from "@/lib/communityStore";
import { buildCommunityContestCalendar, toICSDate } from "@/lib/ics";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = parseCommunityCalendarParams(request.nextUrl.searchParams);
  const now = new Date();
  let events: CommunityCalendarEvent[] = [];

  try {
    events = await listApprovedCommunityContestsForCalendar(params, now);
  } catch (error) {
    // Subscribers should keep receiving a valid (possibly empty) calendar even
    // when the community database is temporarily unavailable.
    console.error(
      "[api/community/calendar.ics] community feed unavailable:",
      error instanceof Error ? error.message : error,
    );
    events = [];
  }

  const body = buildCommunityContestCalendar(
    events,
    toICSDate(now.toISOString()),
  );

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="community-contests.ics"',
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
