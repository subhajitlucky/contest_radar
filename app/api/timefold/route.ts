import { NextRequest, NextResponse } from "next/server";
import { getUpcomingContests } from "@/lib/contestSchedule";
import {
  buildTimefoldPlan,
  parseTimefoldOptions,
} from "@/lib/timefold";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const options = parseTimefoldOptions(request.nextUrl.searchParams);
    const contests = await getUpcomingContests();
    const plan = buildTimefoldPlan(contests, options, Date.now());

    return NextResponse.json(
      {
        ok: true,
        plan,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch (error) {
    console.error(
      "[API/timefold] Error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      {
        ok: false,
        error: "Could not build a Timefold plan right now.",
      },
      { status: 500 }
    );
  }
}
