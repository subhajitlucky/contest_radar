import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import {
  fetchPlatformProfile,
  validatePerformanceHandle,
} from "@/lib/performance";
import {
  putPlatformProfileCache,
  saveSyncedUserHandleWithLegacy,
} from "@/lib/performanceStore";
import { getWeekStreaks } from "@/lib/streak";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Accounts are not configured." }, { status: 503 });
  }

  const limit = await rateLimit("codeforces-link", clientKey(request), 10, 600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  const rawHandle =
    typeof (body as { handle?: unknown }).handle === "string"
      ? (body as { handle: string }).handle
      : "";
  const validation = validatePerformanceHandle("codeforces", rawHandle);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: "Enter a valid Codeforces handle." },
      { status: 400 }
    );
  }

  try {
    const result = await fetchPlatformProfile("codeforces", validation.handle);
    if (!result.ok) {
      if (result.errorType === "not_found") {
        return NextResponse.json(
          { ok: false, error: "Codeforces handle not found." },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { ok: false, error: "Could not fetch that Codeforces profile." },
        { status: 502 }
      );
    }

    const saved = await saveSyncedUserHandleWithLegacy(
      user.id,
      result.profile,
      result.legacyCodeforcesHistory
    );
    if (!saved) {
      return NextResponse.json(
        { ok: false, error: "Could not save that Codeforces handle." },
        { status: 500 }
      );
    }
    await putPlatformProfileCache(result.profile).catch(() => {});

    const timestamps =
      result.legacyCodeforcesHistory && result.legacyCodeforcesHistory.length > 0
        ? result.legacyCodeforcesHistory.map((entry) => entry.timestamp)
        : saved.history
            .map((point) => Math.floor(Date.parse(point.date) / 1000))
            .filter((value) => Number.isFinite(value) && value > 0);

    return NextResponse.json({
      ok: true,
      handle: saved.handle,
      rating: saved.rating,
      contests:
        result.legacyCodeforcesHistory?.length ??
        result.profile.contestsCount,
      streak: getWeekStreaks(timestamps),
    });
  } catch (error) {
    console.error(
      "[user/codeforces] failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { ok: false, error: "Could not fetch that Codeforces profile." },
      { status: 502 }
    );
  }
}
