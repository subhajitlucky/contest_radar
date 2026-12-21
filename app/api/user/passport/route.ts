import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  buildFullPassport,
  createPassportShare,
  loadPassportData,
  normalizePassportFields,
} from "@/lib/passport";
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

async function loadShares(userId: string) {
  const result = await getPool().query(
    `SELECT id::text, label, fields, created_at, expires_at, revoked_at
       FROM passport_shares
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 100`,
    [userId]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    label: row.label ? String(row.label) : null,
    fields: Array.isArray(row.fields) ? (row.fields as unknown[]).map(String) : [],
    createdAt: new Date(row.created_at as string).toISOString(),
    expiresAt: row.expires_at ? new Date(row.expires_at as string).toISOString() : null,
    revokedAt: row.revoked_at ? new Date(row.revoked_at as string).toISOString() : null,
  }));
}

export async function GET() {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const [data, shares] = await Promise.all([
      loadPassportData(user.id),
      loadShares(user.id),
    ]);
    const full = buildFullPassport(user.id, data);
    const signed = signJson(full);
    return json({
      ok: true,
      passport: {
        ...full,
        signed: signed
          ? { ...signed, valid: verifyJsonSignature(full, signed.signature, signed.publicKey) }
          : null,
      },
      shares,
    });
  } catch (error) {
    console.error("[user/passport] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not build the passport." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-passport", user.id, 30, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const raw = body as Record<string, unknown>;
  const action = typeof raw.action === "string" ? raw.action : "create_share";

  try {
    if (action === "revoke_share") {
      if (!isUuid(raw.id)) return json({ ok: false, error: "Invalid share id." }, 400);
      const updated = await getPool().query(
        `UPDATE passport_shares
            SET revoked_at = NOW()
          WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
          RETURNING id::text`,
        [raw.id, user.id]
      );
      if ((updated.rowCount ?? 0) === 0) {
        return json({ ok: false, error: "Share link not found." }, 404);
      }
      return json({ ok: true, revoked: String(raw.id) });
    }

    if (action === "create_share") {
      const fields = normalizePassportFields(raw.fields);
      if (fields.length === 0) {
        return json({ ok: false, error: "Select at least one field to disclose." }, 400);
      }
      const label =
        typeof raw.label === "string" && raw.label.trim()
          ? raw.label.trim().slice(0, 80)
          : null;
      let expiresAt: Date | null = null;
      if (raw.expiresInDays !== undefined && raw.expiresInDays !== null) {
        const days = Number(raw.expiresInDays);
        if (!Number.isFinite(days) || days < 1 || days > 365) {
          return json({ ok: false, error: "expiresInDays must be between 1 and 365." }, 400);
        }
        expiresAt = new Date(Date.now() + Math.round(days) * 24 * 60 * 60 * 1000);
      }
      const data = await loadPassportData(user.id);
      const full = buildFullPassport(user.id, data);
      const share = await createPassportShare({
        userId: user.id,
        fullPassport: full,
        fields,
        label,
        expiresAt,
      });
      if (!share) {
        return json(
          { ok: false, error: "Credential signing is not configured on this server." },
          503
        );
      }
      return json({ ok: true, share }, 201);
    }

    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (error) {
    console.error("[user/passport] POST failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not update the passport." }, 500);
  }
}
