import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hashUserId } from "@/lib/credentials";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  validateMandateInput,
  type MandateRowLike,
} from "@/lib/registrations";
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

function rowToMandate(row: Record<string, unknown>): MandateRowLike & {
  name: string;
  createdAt: string;
} {
  return {
    id: String(row.id),
    name: String(row.name),
    maxAmountCents: Number(row.max_amount_cents),
    currency: String(row.currency),
    allowedPlatforms: Array.isArray(row.allowed_platforms)
      ? (row.allowed_platforms as unknown[]).map(String)
      : [],
    expiresAt: new Date(row.expires_at as string).toISOString(),
    active: Boolean(row.active),
    revokedAt: row.revoked_at ? new Date(row.revoked_at as string).toISOString() : null,
    createdAt: new Date(row.created_at as string).toISOString(),
  };
}

function serializeMandate(userId: string, row: Record<string, unknown>) {
  const mandate = rowToMandate(row);
  const credential = {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://contestradar.vercel.app/context/mandate/v1",
    ],
    type: ["VerifiableCredential", "ContestRadarScopedMandate"],
    issuer: "https://contestradar.vercel.app",
    issuedAt: mandate.createdAt,
    subject: {
      userIdHash: hashUserId(userId),
      mandateId: mandate.id,
      name: mandate.name,
      maxAmountCents: mandate.maxAmountCents,
      currency: mandate.currency,
      allowedPlatforms: mandate.allowedPlatforms,
      expiresAt: mandate.expiresAt,
      active: mandate.active,
      revokedAt: mandate.revokedAt,
    },
  };
  const signed = signJson(credential);
  return {
    ...mandate,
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
      `SELECT id::text, name, max_amount_cents, currency, allowed_platforms,
              expires_at, active, revoked_at, created_at
         FROM agent_mandates
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 100`,
      [user.id]
    );
    return json({
      ok: true,
      mandates: result.rows.map((row) => serializeMandate(user.id, row)),
    });
  } catch (error) {
    console.error("[agent/mandates] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load mandates." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("agent-mandates", user.id, 30, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateMandateInput(body, Date.now());
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  const input = validated.value;
  try {
    const id = randomUUID();
    const inserted = await getPool().query(
      `INSERT INTO agent_mandates
         (id, user_id, name, max_amount_cents, currency, allowed_platforms, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id::text, name, max_amount_cents, currency, allowed_platforms,
                 expires_at, active, revoked_at, created_at`,
      [
        id,
        user.id,
        input.name,
        input.maxAmountCents,
        input.currency,
        input.allowedPlatforms,
        input.expiresAt,
      ]
    );
    return json(
      { ok: true, mandate: serializeMandate(user.id, inserted.rows[0]) },
      201
    );
  } catch (error) {
    console.error("[agent/mandates] POST failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not create the mandate." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("agent-mandates", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Invalid mandate id." }, 400);
  try {
    const updated = await getPool().query(
      `UPDATE agent_mandates
          SET active = FALSE, revoked_at = NOW()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
        RETURNING id::text`,
      [id, user.id]
    );
    if ((updated.rowCount ?? 0) === 0) {
      return json({ ok: false, error: "Mandate not found." }, 404);
    }
    return json({ ok: true, revoked: id });
  } catch (error) {
    console.error("[agent/mandates] DELETE failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not revoke the mandate." }, 500);
  }
}
