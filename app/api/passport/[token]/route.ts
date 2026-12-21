import { NextRequest, NextResponse } from "next/server";
import { readPassportShare } from "@/lib/passport";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const limit = await rateLimit("public-passport", clientKey(request), 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const { token } = await context.params;
  if (!token || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return NextResponse.json(
      { ok: false, error: "Passport share not found." },
      { status: 404, headers: NO_STORE }
    );
  }
  try {
    const bundle = await readPassportShare(token);
    if (!bundle) {
      return NextResponse.json(
        { ok: false, error: "Passport share not found, revoked, or expired." },
        { status: 404, headers: NO_STORE }
      );
    }
    return NextResponse.json(
      { ok: true, passport: bundle },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error("[passport/token] GET failed:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { ok: false, error: "Could not load the passport share." },
      { status: 500, headers: NO_STORE }
    );
  }
}
