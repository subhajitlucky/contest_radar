import { NextRequest, NextResponse } from "next/server";
import {
  API_VERSION,
  apiV1ErrorHeaders,
  apiV1Headers,
  authorizeApi,
} from "@/lib/apiKeys";
import { getContestsByPlatform, getUpcomingContests } from "@/lib/contestSchedule";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";

export const dynamic = "force-dynamic";

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export async function GET(request: NextRequest) {
  try {
    const auth = await authorizeApi(request, "contests");
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(request.url);
    const platformParam = searchParams.get("platform");
    let platform: PlatformKey | null = null;

    if (platformParam !== null) {
      const candidate = platformParam.trim().toLowerCase();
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

    const contests = platform
      ? await getContestsByPlatform(platform)
      : await getUpcomingContests();

    return NextResponse.json(
      {
        success: true,
        apiVersion: API_VERSION,
        data: contests,
        count: contests.length,
        timestamp: new Date().toISOString(),
        meta: { auth: auth.mode === "key" ? "api-key" : "anonymous" },
      },
      { status: 200, headers: apiV1Headers(auth) },
    );
  } catch (error) {
    console.error(
      "[API/v1/contests] Error:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        success: false,
        apiVersion: API_VERSION,
        error: "Failed to fetch contests",
      },
      { status: 500, headers: apiV1ErrorHeaders() },
    );
  }
}
