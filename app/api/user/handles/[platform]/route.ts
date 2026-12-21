import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import {
  PERFORMANCE_PLATFORM_META,
  fetchPlatformProfile,
  isPerformancePlatform,
} from "@/lib/performance";
import {
  clearCodeforcesLegacyProfile,
  deleteUserHandle,
  getUserHandle,
  isMissingRelationError,
  markUserHandleError,
  putPlatformProfileCache,
  saveSyncedUserHandleWithLegacy,
  type StoredUserHandle,
} from "@/lib/performanceStore";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ platform: string }> };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function serviceUnavailable() {
  return json({ ok: false, error: "Accounts are not configured." }, 503);
}

function storageNotReady() {
  return json(
    { ok: false, error: "Handle storage is not ready. Run database migrations." },
    503,
  );
}

function signInRequired() {
  return json({ ok: false, error: "Sign in first." }, 401);
}

function invalidOrigin() {
  return json({ ok: false, error: "Invalid request origin." }, 403);
}

function hasCachedStats(handle: StoredUserHandle): boolean {
  return (
    handle.lastSyncedAt !== null ||
    handle.rating !== null ||
    handle.contestsCount > 0 ||
    handle.history.length > 0 ||
    Object.keys(handle.tagStats).length > 0
  );
}

async function syncUserHandle(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("performance-handles-sync", user.id, 20, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  const { platform: rawPlatform } = await context.params;
  if (!isPerformancePlatform(rawPlatform)) {
    return json({ ok: false, error: "Unsupported platform." }, 400);
  }
  const platform = rawPlatform;
  const meta = PERFORMANCE_PLATFORM_META[platform];

  try {
    const existing = await getUserHandle(user.id, platform);
    if (!existing) {
      return json({ ok: false, error: "That handle is not linked." }, 404);
    }

    const result = await fetchPlatformProfile(platform, existing.handle);

    if (result.ok) {
      const saved = await saveSyncedUserHandleWithLegacy(
        user.id,
        result.profile,
        result.legacyCodeforcesHistory,
      );
      if (!saved) {
        return json({ ok: false, error: "Could not sync handle." }, 500);
      }
      await putPlatformProfileCache(result.profile);
      return json({ ok: true, handle: saved });
    }

    if (result.errorType === "invalid") {
      return json(
        { ok: false, errorType: "invalid", error: result.error, handle: existing },
        400,
      );
    }

    const updated = await markUserHandleError(user.id, platform, result.error);

    if (result.errorType === "not_found") {
      return json(
        {
          ok: false,
          errorType: "not_found",
          error: result.error,
          handle: updated ?? existing,
        },
        404,
      );
    }

    if (hasCachedStats(existing)) {
      return json({
        ok: true,
        warning: `Could not reach ${meta.label} right now. Showing last synced data; try Sync again later.`,
        handle: updated ?? existing,
      });
    }

    return json(
      {
        ok: false,
        errorType: "unavailable",
        error: result.error,
        handle: updated ?? existing,
      },
      502,
    );
  } catch (error) {
    if (isMissingRelationError(error)) {
      console.error(
        "[user/handles/[platform]] table missing:",
        error instanceof Error ? error.message : error,
      );
      return storageNotReady();
    }
    console.error(
      "[user/handles/[platform]] sync failed:",
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: "Could not sync handle." }, 500);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  return syncUserHandle(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return syncUserHandle(request, context);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("performance-handles-delete", user.id, 30, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  const { platform: rawPlatform } = await context.params;
  if (!isPerformancePlatform(rawPlatform)) {
    return json({ ok: false, error: "Unsupported platform." }, 400);
  }

  try {
    const removed = await deleteUserHandle(user.id, rawPlatform);
    if (removed && rawPlatform === "codeforces") {
      await clearCodeforcesLegacyProfile(user.id);
    }
    return json({ ok: true, removed });
  } catch (error) {
    if (isMissingRelationError(error)) {
      console.error(
        "[user/handles/[platform]] table missing:",
        error instanceof Error ? error.message : error,
      );
      return storageNotReady();
    }
    console.error(
      "[user/handles/[platform]] delete failed:",
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: "Could not unlink handle." }, 500);
  }
}
