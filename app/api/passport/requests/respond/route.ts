import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { validateVerificationResponseInput } from "@/lib/passportNetwork";
import { respondToVerificationRequest } from "@/lib/passportNetworkStore";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("passport-request-respond", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateVerificationResponseInput(body);
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  try {
    const result = await respondToVerificationRequest({
      token: validated.value.token,
      userId: user.id,
      fields: validated.value.fields,
      label: validated.value.label,
    });
    if (!result.ok) {
      const status =
        result.code === "not_found"
          ? 404
          : result.code === "signing_unavailable"
            ? 503
            : 400;
      return json({ ok: false, error: result.error, code: result.code }, status);
    }
    return json({ ok: true, share: result.share, request: result.request }, 201);
  } catch (error) {
    console.error(
      "[passport/requests/respond] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not create the verification response." }, 500);
  }
}
