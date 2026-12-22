import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { effectiveAiPolicy, readAiPolicies } from "@/lib/aiPolicy";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  attestationFromRow,
  buildIntegrityCredential,
  checkPolicyCompatibility,
  validateAttestationInput,
  type StoredAttestation,
} from "@/lib/integrity";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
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

function withCredential(userId: string, attestation: StoredAttestation) {
  const credential = buildIntegrityCredential(userId, attestation);
  const signed = signJson(credential);
  return {
    ...attestation,
    credential,
    signed: signed
      ? { ...signed, valid: verifyJsonSignature(credential, signed.signature, signed.publicKey) }
      : null,
  };
}

export async function GET() {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const result = await getPool().query(
      `SELECT id::text, platform, contest_id, contest_name, ai_use, tools_used,
              policy, policy_source_url, declaration, created_at, revoked_at
         FROM integrity_attestations
        WHERE user_id = $1 AND revoked_at IS NULL
        ORDER BY created_at DESC
        LIMIT 100`,
      [user.id]
    );
    const attestations = result.rows.map((row) =>
      withCredential(user.id, attestationFromRow(row))
    );
    return json({ ok: true, attestations });
  } catch (error) {
    console.error(
      "[integrity/attestations] GET failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not load integrity attestations." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("integrity-attestations", user.id, 30, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateAttestationInput(body);
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  const input = validated.value;

  try {
    const policies = await readAiPolicies();
    const policyRow = effectiveAiPolicy(policies, input.platform, input.contestId);
    const compatibility = checkPolicyCompatibility(policyRow.policy, input.aiUse);
    if (!compatibility.ok) return json({ ok: false, error: compatibility.error }, 400);

    const id = randomUUID();
    const inserted = await getPool().query(
      `INSERT INTO integrity_attestations
         (id, user_id, platform, contest_id, contest_name, ai_use, tools_used,
          policy, policy_source_url, declaration)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id::text, platform, contest_id, contest_name, ai_use, tools_used,
                 policy, policy_source_url, declaration, created_at, revoked_at`,
      [
        id,
        user.id,
        input.platform,
        input.contestId,
        input.contestName,
        input.aiUse,
        input.toolsUsed,
        policyRow.policy,
        policyRow.sourceUrl,
        input.declaration,
      ]
    );
    const attestation = attestationFromRow(inserted.rows[0]);
    return json(
      { ok: true, attestation: withCredential(user.id, attestation), note: compatibility.note },
      201
    );
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "23505") {
      return json(
        {
          ok: false,
          error: "You already have an active attestation for this contest. Revoke it before attesting again.",
        },
        409
      );
    }
    console.error(
      "[integrity/attestations] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not save the integrity attestation." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("integrity-attestations", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Invalid attestation id." }, 400);
  try {
    const updated = await getPool().query(
      `WITH revoked AS (
         UPDATE integrity_attestations
            SET revoked_at = NOW()
          WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
          RETURNING id::text
       ),
       revoked_credentials AS (
         UPDATE verifiable_credentials
            SET revoked_at = NOW()
          WHERE credential_type = 'integrity_attestation'
            AND source_key IN (SELECT id FROM revoked)
            AND revoked_at IS NULL
          RETURNING id
       )
       SELECT id FROM revoked`,
      [id, user.id]
    );
    if ((updated.rowCount ?? 0) === 0) {
      return json({ ok: false, error: "Attestation not found." }, 404);
    }
    return json({ ok: true, revoked: id });
  } catch (error) {
    console.error(
      "[integrity/attestations] DELETE failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not revoke the attestation." }, 500);
  }
}
