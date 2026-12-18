import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { isPerformancePlatform } from "@/lib/performance";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  generateHandleVerificationCode,
  matchesHandleVerificationCode,
} from "@/lib/upsolve";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ platform: string }> };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("handle-verify", user.id, 20, 600);
  if (!limit.ok) return rateLimitResponse(limit);

  const { platform } = await context.params;
  if (!isPerformancePlatform(platform)) return json({ ok: false, error: "Unsupported platform." }, 400);
  if (platform !== "codeforces") {
    return json({ ok: false, error: "Handle verification currently supports Codeforces only." }, 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const action = body && typeof body === "object" && !Array.isArray(body) ? (body as { action?: unknown }).action : "";
  const pool = getPool();

  try {
    const handleResult = await pool.query<{
      handle: string;
      verification_code: string | null;
      verified_at: Date | string | null;
    }>(
      "SELECT handle, verification_code, verified_at FROM user_platform_handles WHERE user_id = $1 AND platform = $2",
      [user.id, platform]
    );
    const linked = handleResult.rows[0];
    if (!linked) return json({ ok: false, error: "Link a Codeforces handle first." }, 404);

    if (action === "start") {
      const code = generateHandleVerificationCode();
      await pool.query(
        `UPDATE user_platform_handles
            SET verification_code = $3, verification_started_at = NOW(), verified_at = NULL, updated_at = NOW()
          WHERE user_id = $1 AND platform = $2`,
        [user.id, platform, code]
      );
      return json({
        ok: true,
        started: true,
        code,
        instructions: `Set your Codeforces first or last name to ${code} (Profile → Settings → Social), then click Verify. You can remove it after verification.`,
      });
    }

    if (action === "check") {
      if (linked.verified_at) return json({ ok: true, verified: true, alreadyVerified: true });
      if (!linked.verification_code) return json({ ok: false, error: "Start verification first." }, 400);
      const response = await fetch(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(linked.handle)}`,
        { headers: { Accept: "application/json", "User-Agent": "ContestRadar/1.0" }, signal: AbortSignal.timeout(10000) }
      );
      if (!response.ok) return json({ ok: false, error: `Codeforces answered HTTP ${response.status}.` }, 502);
      const payload = (await response.json()) as { status?: string; result?: unknown[]; comment?: string };
      if (payload.status !== "OK" || !Array.isArray(payload.result) || !payload.result[0]) {
        return json({ ok: false, error: payload.comment || "Could not read the Codeforces profile." }, 502);
      }
      if (!matchesHandleVerificationCode(payload.result[0], linked.verification_code)) {
        return json(
          {
            ok: false,
            verified: false,
            error: `Code ${linked.verification_code} was not found in your Codeforces first/last name yet.`,
          },
          422
        );
      }
      await pool.query(
        `UPDATE user_platform_handles
            SET verified_at = NOW(), verification_code = NULL, updated_at = NOW()
          WHERE user_id = $1 AND platform = $2`,
        [user.id, platform]
      );
      return json({ ok: true, verified: true });
    }

    return json({ ok: false, error: "Unknown action. Use start or check." }, 400);
  } catch (error) {
    console.error("[handle-verify] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not verify handle right now." }, 500);
  }
}
