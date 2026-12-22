import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import {
  isUuid,
  validateVerificationRequestInput,
} from "@/lib/passportNetwork";
import {
  createVerificationRequestForVerifier,
  listVerificationRequestsForVerifier,
  revokeVerificationRequestForVerifier,
} from "@/lib/passportNetworkStore";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET() {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const requests = await listVerificationRequestsForVerifier(user.id);
    return json({ ok: true, requests });
  } catch (error) {
    console.error(
      "[passport/requests] GET failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not load verification requests." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("passport-requests", user.id, 30, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateVerificationRequestInput(body);
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  try {
    const created = await createVerificationRequestForVerifier({
      verifierUserId: user.id,
      ...validated.value,
    });
    return json({ ok: true, request: created }, 201);
  } catch (error) {
    console.error(
      "[passport/requests] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not create the verification request." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("passport-requests", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Invalid verification request id." }, 400);
  try {
    const revoked = await revokeVerificationRequestForVerifier({
      verifierUserId: user.id,
      id,
    });
    if (!revoked) return json({ ok: false, error: "Verification request not found." }, 404);
    return json({ ok: true, revoked: id });
  } catch (error) {
    console.error(
      "[passport/requests] DELETE failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not revoke the verification request." }, 500);
  }
}
