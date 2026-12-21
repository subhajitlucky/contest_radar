import { NextRequest, NextResponse } from "next/server";
import { keyIdForPublicKey, publicKeyBase64, signingConfigured, verifyJsonSignature } from "@/lib/signing";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const limit = await rateLimit("credentials-verify", clientKey(request), 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  if (!signingConfigured()) {
    return json(
      { ok: false, valid: false, error: "Credential verification is not configured." },
      503
    );
  }
  const trustedPublicKey = publicKeyBase64();
  if (!trustedPublicKey) {
    return json(
      { ok: false, valid: false, error: "Could not load the verification key." },
      500
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, valid: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(
      { ok: false, valid: false, error: "Provide credential and signature." },
      400
    );
  }
  const payload = body as Record<string, unknown>;
  if (
    typeof payload.credential !== "object" ||
    payload.credential === null ||
    Array.isArray(payload.credential) ||
    typeof payload.signature !== "string"
  ) {
    return json(
      { ok: false, valid: false, error: "Provide credential and signature." },
      400
    );
  }
  if (payload.signature.length > 2048) {
    return json({ ok: false, valid: false, error: "Invalid signature." }, 400);
  }
  try {
    if (JSON.stringify(payload.credential).length > 100_000) {
      return json({ ok: false, valid: false, error: "Credential is too large." }, 400);
    }
  } catch {
    return json({ ok: false, valid: false, error: "Invalid credential." }, 400);
  }

  // Always verify against ContestRadar's configured key. A public key embedded
  // in the pasted bundle is ignored so self-signed credentials cannot verify.
  const valid = verifyJsonSignature(
    payload.credential,
    payload.signature,
    trustedPublicKey
  );
  return json({
    ok: true,
    valid,
    algorithm: "Ed25519",
    keyId: keyIdForPublicKey(trustedPublicKey),
    trustedKey: true,
  });
}
