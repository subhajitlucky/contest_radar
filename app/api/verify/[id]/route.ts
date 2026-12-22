import { NextRequest, NextResponse } from "next/server";
import { isUuid, VERIFIABLE_CREDENTIAL_TYPE_LABELS } from "@/lib/passportNetwork";
import { readCredentialForVerification } from "@/lib/passportNetworkStore";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const limit = await rateLimit("public-verify", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const { id } = await context.params;
  if (!isUuid(id)) {
    return json(
      { ok: false, valid: false, status: "not_found", error: "Credential not found." },
      404
    );
  }
  try {
    const record = await readCredentialForVerification(id);
    if (!record) {
      return json(
        { ok: false, valid: false, status: "not_found", error: "Credential not found." },
        404
      );
    }
    return json({
      ok: true,
      valid: record.status === "valid",
      status: record.status,
      credential: {
        id: record.id,
        credentialType: record.credentialType,
        typeLabel: VERIFIABLE_CREDENTIAL_TYPE_LABELS[record.credentialType],
        title: record.title,
        issuedAt: record.issuedAt,
        expiresAt: record.expiresAt,
        revokedAt: record.revokedAt,
        createdAt: record.createdAt,
        verifyPath: record.verifyPath,
        badgePath: record.badgePath,
        issuer: record.issuer,
        signatureValid: record.signatureValid,
        credential: record.credential,
        proof: {
          algorithm: record.algorithm,
          keyId: record.keyId,
          publicKey: record.publicKey,
          signature: record.signature,
        },
      },
    });
  } catch (error) {
    console.error("[verify/[id]] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, valid: false, error: "Could not verify the credential." }, 500);
  }
}
