import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import {
  fetchPlatformProfile,
  validatePerformanceHandle,
} from "@/lib/performance";
import {
  isMissingRelationError,
  listUserHandles,
  putPlatformProfileCache,
  saveSyncedUserHandleWithLegacy,
  saveUnsyncedUserHandleWithLegacy,
} from "@/lib/performanceStore";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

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

export async function GET() {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  try {
    const handles = await listUserHandles(user.id);
    return json({ ok: true, handles });
  } catch (error) {
    if (isMissingRelationError(error)) {
      console.error(
        "[user/handles] table missing:",
        error instanceof Error ? error.message : error,
      );
      return storageNotReady();
    }
    console.error(
      "[user/handles] list failed:",
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: "Could not load linked handles." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("performance-handles-save", user.id, 10, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const payload =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const validation = validatePerformanceHandle(payload.platform, payload.handle);
  if (!validation.ok) {
    return json({ ok: false, errorType: "invalid", error: validation.error }, 400);
  }

  const { platform, handle } = validation;

  try {
    const result = await fetchPlatformProfile(platform, handle);

    if (result.ok) {
      const saved = await saveSyncedUserHandleWithLegacy(
        user.id,
        result.profile,
        result.legacyCodeforcesHistory,
      );
      if (!saved) {
        return json({ ok: false, error: "Could not save handle." }, 500);
      }
      await putPlatformProfileCache(result.profile);
      return json({ ok: true, handle: saved }, 201);
    }

    if (result.errorType === "invalid") {
      return json(
        { ok: false, errorType: "invalid", error: result.error },
        400,
      );
    }

    if (result.errorType === "not_found") {
      return json(
        { ok: false, errorType: "not_found", error: result.error },
        404,
      );
    }

    const saved = await saveUnsyncedUserHandleWithLegacy(
      user.id,
      platform,
      handle,
      result.error,
    );
    if (!saved) {
      return json({ ok: false, error: "Could not save handle." }, 500);
    }
    return json(
      {
        ok: true,
        warning: "Could not sync right now; saved handle. Try Sync later.",
        handle: saved,
      },
      201,
    );
  } catch (error) {
    if (isMissingRelationError(error)) {
      console.error(
        "[user/handles] table missing:",
        error instanceof Error ? error.message : error,
      );
      return storageNotReady();
    }
    console.error(
      "[user/handles] save failed:",
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: "Could not save handle." }, 500);
  }
}
