import { NextRequest, NextResponse } from "next/server";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { buildCalendar, toICSDate } from "@/lib/ics";
import {
  buildTimefoldPlan,
  parseTimefoldOptions,
  timefoldIcsFilename,
} from "@/lib/timefold";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const options = parseTimefoldOptions(request.nextUrl.searchParams);
    const contests = await getUpcomingContests();
    const plan = buildTimefoldPlan(contests, options, Date.now());
    const stamp = toICSDate(new Date().toISOString());
    const body = buildCalendar(
      plan.selected.map((item) => item.contest),
      stamp,
      `ContestRadar Timefold (${plan.options.days} days)`
    );

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${timefoldIcsFilename(options)}"`,
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error(
      "[API/timefold.ics] Error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      {
        ok: false,
        error: "Could not export the Timefold calendar right now.",
      },
      { status: 500 }
    );
  }
}
