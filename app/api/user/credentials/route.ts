import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { isUuid } from "@/lib/passportNetwork";
import {
  listCredentialsForUser,
  loadEligibleCredentials,
  publishCredentialForUser,
  revokeCredentialForUser,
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
    const [credentials, eligible] = await Promise.all([
      listCredentialsForUser(user.id),
      loadEligibleCredentials(user.id),
    ]);
    return json({ ok: true, credentials, eligible });
  } catch (error) {
    console.error(
      "[user/credentials] GET failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not load published credentials." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-credentials", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Provide a credential type and source." }, 400);
  }
  const raw = body as Record<string, unknown>;
  try {
    const result = await publishCredentialForUser({
      userId: user.id,
      credentialType: raw.credentialType,
      sourceKey: raw.sourceKey,
      timeZone: raw.timeZone,
    });
    if (!result.ok) {
      const status = result.code === "signing_unavailable" ? 503 : 400;
      return json({ ok: false, error: result.error, code: result.code }, status);
    }
    return json(
      { ok: true, credential: result.credential, created: result.created },
      result.created ? 201 : 200
    );
  } catch (error) {
    console.error(
      "[user/credentials] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not publish the credential." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-credentials", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Invalid credential id." }, 400);
  try {
    const revoked = await revokeCredentialForUser({ userId: user.id, id });
    if (!revoked) return json({ ok: false, error: "Credential not found." }, 404);
    return json({ ok: true, revoked: id });
  } catch (error) {
    console.error(
      "[user/credentials] DELETE failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not revoke the credential." }, 500);
  }
}
