import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  attestationFromRow,
  buildIntegrityCredential,
} from "@/lib/integrity";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { signJson, verifyJsonSignature } from "@/lib/signing";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export async function GET(request: NextRequest) {
  const limit = await rateLimit("integrity-verify", clientKey(request), 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Provide a valid attestation id." }, 400);
  try {
    const result = await getPool().query(
      `SELECT id::text, user_id, platform, contest_id, contest_name, ai_use, tools_used,
              policy, policy_source_url, declaration, created_at, revoked_at
         FROM integrity_attestations
        WHERE id = $1 AND revoked_at IS NULL
        LIMIT 1`,
      [id]
    );
    const row = result.rows[0];
    if (!row) {
      return json({ ok: false, valid: false, error: "Attestation not found or revoked." }, 404);
    }
    const attestation = attestationFromRow(row);
    const credential = buildIntegrityCredential(String(row.user_id), attestation);
    const signed = signJson(credential);
    return json({
      ok: true,
      valid: Boolean(signed && verifyJsonSignature(credential, signed.signature, signed.publicKey)),
      attestation: {
        id: attestation.id,
        platform: attestation.platform,
        contestId: attestation.contestId,
        contestName: attestation.contestName,
        aiUse: attestation.aiUse,
        toolsUsed: attestation.toolsUsed,
        policy: attestation.policy,
        policySourceUrl: attestation.policySourceUrl,
        declaration: attestation.declaration,
        createdAt: attestation.createdAt,
      },
      credential,
      signed,
      signingConfigured: Boolean(signed),
    });
  } catch (error) {
    console.error("[integrity/verify] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not verify the attestation." }, 500);
  }
}

export async function POST(request: NextRequest) {
  const limit = await rateLimit("integrity-verify", clientKey(request), 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Provide a credential, signature, and publicKey." }, 400);
  }
  const raw = body as Record<string, unknown>;
  const credential = raw.credential;
  const signature =
    typeof raw.signature === "string"
      ? raw.signature
      : raw.signed && typeof raw.signed === "object" && !Array.isArray(raw.signed)
        ? (raw.signed as { signature?: unknown }).signature
        : undefined;
  const publicKey =
    typeof raw.publicKey === "string"
      ? raw.publicKey
      : raw.signed && typeof raw.signed === "object" && !Array.isArray(raw.signed)
        ? (raw.signed as { publicKey?: unknown }).publicKey
        : undefined;
  if (!credential || typeof signature !== "string" || typeof publicKey !== "string") {
    return json({ ok: false, error: "Provide a credential, signature, and publicKey." }, 400);
  }
  if (signature.length > 2048 || publicKey.length > 2048) {
    return json({ ok: false, error: "Signature or public key is too large." }, 400);
  }
  const valid = verifyJsonSignature(credential, signature, publicKey);
  return json({ ok: true, valid, algorithm: "Ed25519" });
}
