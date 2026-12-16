import { NextRequest, NextResponse } from "next/server";
import {
  API_VERSION,
  CACHE_CONTROL_ANONYMOUS_CALENDAR,
  CACHE_CONTROL_KEY,
  apiV1ErrorHeaders,
  apiV1Headers,
  authorizeApi,
} from "@/lib/apiKeys";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import { buildCalendar, toICSDate } from "@/lib/ics";

export const dynamic = "force-dynamic";

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export async function GET(request: NextRequest) {
  try {
    const auth = await authorizeApi(request, "calendar");
    if (!auth.ok) return auth.response;

    const requestedPlatform = new URL(request.url).searchParams.get("platform");
    let platform: PlatformKey | null = null;

    if (requestedPlatform !== null) {
      const candidate = requestedPlatform.trim().toLowerCase();
      if (!candidate || !Object.hasOwn(PLATFORM_META, candidate)) {
        return NextResponse.json(
          {
            success: false,
            apiVersion: API_VERSION,
            error: `Invalid platform. Valid platforms: ${PLATFORM_KEYS.join(", ")}.`,
          },
          { status: 400, headers: apiV1Headers(auth) },
        );
      }
      platform = candidate as PlatformKey;
    }

    const allContests = await getUpcomingContests();
    const contests = platform
      ? allContests.filter((contest) => contest.platformKey === platform)
      : allContests;
    const stamp = toICSDate(new Date().toISOString());
    const body = buildCalendar(
      contests,
      stamp,
      `ContestRadar${platform ? ` ${PLATFORM_META[platform].name}` : ""}`,
    );

    return new NextResponse(body, {
      status: 200,
      headers: {
        ...apiV1Headers(
          auth,
          auth.mode === "key" ? CACHE_CONTROL_KEY : CACHE_CONTROL_ANONYMOUS_CALENDAR,
        ),
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="contestradar${platform ? `-${platform}` : ""}.ics"`,
      },
    });
  } catch (error) {
    console.error(
      "[API/v1/calendar.ics] Error:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        success: false,
        apiVersion: API_VERSION,
        error: "Failed to build calendar",
      },
      { status: 500, headers: apiV1ErrorHeaders() },
    );
  }
}
