import { NextRequest, NextResponse } from "next/server";
import { getAnalyticsSummary } from "@/lib/analyticsStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { hasValidBearerToken } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  const token = process.env.COMMUNITY_MODERATION_TOKEN?.trim();
  if (!token) return json({ ok: false, error: "Analytics access is not configured." }, 503);
  if (!hasValidBearerToken(request.headers.get("authorization"), token)) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }
  const limit = await rateLimit("admin-analytics", clientKey(request), 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const daysRaw = request.nextUrl.searchParams.get("days");
  let days = 7;
  if (daysRaw !== null) {
    const parsed = Number(daysRaw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 90) {
      return json({ ok: false, error: "days must be an integer between 1 and 90." }, 400);
    }
    days = parsed;
  }
  try {
    const summary = await getAnalyticsSummary({ days });
    return json({ ok: true, ...summary });
  } catch (error) {
    console.error("[admin/analytics] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load analytics." }, 500);
  }
}
