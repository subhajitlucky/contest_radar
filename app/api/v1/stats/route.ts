import { NextRequest, NextResponse } from "next/server";
import {
  API_VERSION,
  apiV1ErrorHeaders,
  apiV1Headers,
  authorizeApi,
} from "@/lib/apiKeys";
import { getContestStats } from "@/lib/contestSchedule";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await authorizeApi(request, "stats");
    if (!auth.ok) return auth.response;

    const stats = await getContestStats();

    return NextResponse.json(
      {
        success: true,
        apiVersion: API_VERSION,
        data: stats,
        timestamp: new Date().toISOString(),
        meta: { auth: auth.mode === "key" ? "api-key" : "anonymous" },
      },
      { status: 200, headers: apiV1Headers(auth) },
    );
  } catch (error) {
    console.error(
      "[API/v1/stats] Error:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        success: false,
        apiVersion: API_VERSION,
        error: "Failed to fetch stats",
      },
      { status: 500, headers: apiV1ErrorHeaders() },
    );
  }
}
