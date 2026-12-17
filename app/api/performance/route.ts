import { NextRequest, NextResponse } from "next/server";
import {
  PERFORMANCE_PLATFORM_META,
  validatePerformanceHandle,
} from "@/lib/performance";
import { lookupPublicPerformance } from "@/lib/performanceStore";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  const limit = await rateLimit("performance-lookup", clientKey(request), 30, 60);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  const platformParam = request.nextUrl.searchParams.get("platform");
  const handleParam = request.nextUrl.searchParams.get("handle") ?? "";

  if (!platformParam) {
    return json(
      {
        ok: false,
        errorType: "invalid",
        error: `Choose a platform: ${Object.values(PERFORMANCE_PLATFORM_META)
          .map((meta) => meta.label)
          .join(", ")}.`,
      },
      400,
    );
  }

  const validation = validatePerformanceHandle(platformParam, handleParam);
  if (!validation.ok) {
    return json(
      { ok: false, errorType: "invalid", error: validation.error },
      400,
    );
  }

  try {
    const result = await lookupPublicPerformance(
      validation.platform,
      validation.handle,
    );

    if (result.ok) {
      return json({
        ok: true,
        profile: result.profile,
        cached: result.cached,
        stale: result.stale,
        ...(result.warning ? { warning: result.warning } : {}),
      });
    }

    const status = result.errorType === "not_found" ? 404 : 502;
    return json(
      { ok: false, errorType: result.errorType, error: result.error },
      status,
    );
  } catch (error) {
    console.error(
      "[api/performance] lookup failed:",
      error instanceof Error ? error.message : error,
    );
    return json(
      {
        ok: false,
        errorType: "unavailable",
        error: "Could not load that profile right now. Try again shortly.",
      },
      502,
    );
  }
}
