import { NextRequest, NextResponse } from "next/server";
import {
  API_VERSION,
  apiV1ErrorHeaders,
  apiV1Headers,
  authorizeApi,
} from "@/lib/apiKeys";
import { getContestById } from "@/lib/contestSchedule";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await authorizeApi(request, "contest");
    if (!auth.ok) return auth.response;

    const { id } = await params;
    const contest = await getContestById(id);

    if (!contest) {
      return NextResponse.json(
        {
          success: false,
          apiVersion: API_VERSION,
          error: "Contest not found",
        },
        { status: 404, headers: apiV1Headers(auth) },
      );
    }

    return NextResponse.json(
      {
        success: true,
        apiVersion: API_VERSION,
        data: contest,
        timestamp: new Date().toISOString(),
        meta: { auth: auth.mode === "key" ? "api-key" : "anonymous" },
      },
      { status: 200, headers: apiV1Headers(auth) },
    );
  } catch (error) {
    console.error(
      "[API/v1/contests/[id]] Error:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        success: false,
        apiVersion: API_VERSION,
        error: "Failed to fetch contest",
      },
      { status: 500, headers: apiV1ErrorHeaders() },
    );
  }
}
