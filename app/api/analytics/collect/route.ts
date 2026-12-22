import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  deviceClassFromUserAgent,
  normalizeCountryHeader,
  parseReferrerHost,
  validateAnalyticsCollectInput,
} from "@/lib/analytics";
import { recordAnalyticsEvent } from "@/lib/analyticsStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  const limit = await rateLimit("analytics-collect", clientKey(request), 600, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin." }, { status: 403, headers: NO_STORE });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400, headers: NO_STORE });
  }
  const validated = validateAnalyticsCollectInput(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers: NO_STORE });
  }
  const user = await getSessionUser().catch(() => null);
  const device = deviceClassFromUserAgent(request.headers.get("user-agent"));
  const country = normalizeCountryHeader(request.headers.get("x-vercel-ip-country"));
  const referrerHost = parseReferrerHost(validated.value.referrer);
  await recordAnalyticsEvent({
    eventType: validated.value.eventType,
    path: validated.value.path,
    sessionId: validated.value.sessionId,
    userId: user?.id ?? null,
    referrerHost,
    country,
    device,
  });
  return new NextResponse(null, { status: 204, headers: NO_STORE });
}
