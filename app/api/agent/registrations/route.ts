import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  buildRegistrationChecklist,
  evaluateMandateCoverage,
  validateRegistrationInput,
  type MandateRowLike,
  type RegistrationStatus,
} from "@/lib/registrations";
import { isSameOriginRequest } from "@/lib/requestOrigin";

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

function serializeRegistration(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    contestKey: String(row.contest_key),
    platform: String(row.platform),
    contestId: String(row.contest_id),
    contestName: String(row.contest_name),
    contestUrl: String(row.contest_url),
    startsAt: row.starts_at ? new Date(row.starts_at as string).toISOString() : null,
    feeCents: Number(row.fee_cents),
    currency: String(row.currency),
    status: String(row.status),
    mandateId: row.mandate_id ? String(row.mandate_id) : null,
    checklist: Array.isArray(row.checklist)
      ? (row.checklist as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
    notes: row.notes ? String(row.notes) : null,
    cancelledAt: row.cancelled_at ? new Date(row.cancelled_at as string).toISOString() : null,
    createdAt: new Date(row.created_at as string).toISOString(),
    updatedAt: new Date(row.updated_at as string).toISOString(),
  };
}

const SELECT_COLUMNS = `id::text, contest_key, platform, contest_id, contest_name,
  contest_url, starts_at, fee_cents, currency, status, mandate_id::text,
  checklist, notes, cancelled_at, created_at, updated_at`;

async function loadMandates(userId: string): Promise<MandateRowLike[]> {
  const result = await getPool().query(
    `SELECT id::text, name, max_amount_cents, currency, allowed_platforms,
            expires_at, active, revoked_at, created_at
       FROM agent_mandates
      WHERE user_id = $1 AND revoked_at IS NULL
      ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    maxAmountCents: Number(row.max_amount_cents),
    currency: String(row.currency),
    allowedPlatforms: Array.isArray(row.allowed_platforms)
      ? (row.allowed_platforms as unknown[]).map(String)
      : [],
    expiresAt: new Date(row.expires_at as string).toISOString(),
    active: Boolean(row.active),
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
    const result = await getPool().query(
      `SELECT ${SELECT_COLUMNS}
         FROM contest_registrations
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 100`,
      [user.id]
    );
    return json({
      ok: true,
      registrations: result.rows.map(serializeRegistration),
    });
  } catch (error) {
    console.error(
      "[agent/registrations] GET failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not load registrations." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("agent-registrations", user.id, 40, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateRegistrationInput(body);
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  const input = validated.value;
  const contestKey = `${input.platform}:${input.contestId}`;
  const pool = getPool();
  try {
    const existing = await pool.query<{ status: string }>(
      "SELECT status FROM contest_registrations WHERE user_id = $1 AND contest_key = $2",
      [user.id, contestKey]
    );
    if (existing.rows[0]?.status === "registered") {
      return json(
        { ok: false, error: "This contest is already marked registered. Cancel it before re-preparing." },
        409
      );
    }
    const mandates = await loadMandates(user.id);
    const coverage = evaluateMandateCoverage({
      feeCents: input.feeCents,
      currency: input.currency,
      platform: input.platform,
      mandates,
      now: Date.now(),
    });
    const status: RegistrationStatus = coverage.covered ? "ready" : "awaiting_approval";
    const checklist = buildRegistrationChecklist({
      feeCents: input.feeCents,
      startsAt: input.startsAt,
      platform: input.platform,
    });
    const id = randomUUID();
    const upserted = await pool.query(
      `INSERT INTO contest_registrations
         (id, user_id, contest_key, platform, contest_id, contest_name, contest_url,
          starts_at, fee_cents, currency, status, mandate_id, checklist, notes,
          cancelled_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, NULL, NOW())
       ON CONFLICT (user_id, contest_key) DO UPDATE SET
         contest_name = EXCLUDED.contest_name,
         contest_url = EXCLUDED.contest_url,
         starts_at = EXCLUDED.starts_at,
         fee_cents = EXCLUDED.fee_cents,
         currency = EXCLUDED.currency,
         status = EXCLUDED.status,
         mandate_id = EXCLUDED.mandate_id,
         checklist = EXCLUDED.checklist,
         notes = EXCLUDED.notes,
         cancelled_at = NULL,
         updated_at = NOW()
       RETURNING ${SELECT_COLUMNS}`,
      [
        id,
        user.id,
        contestKey,
        input.platform,
        input.contestId,
        input.contestName,
        input.contestUrl,
        input.startsAt,
        input.feeCents,
        input.currency,
        status,
        coverage.mandateId,
        JSON.stringify(checklist),
        input.notes,
      ]
    );
    return json(
      {
        ok: true,
        registration: serializeRegistration(upserted.rows[0]),
        coverage,
        note: "Draft prepared locally — ContestRadar never submits the external registration or charges a fee for you.",
      },
      201
    );
  } catch (error) {
    console.error(
      "[agent/registrations] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not prepare the registration." }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("agent-registrations", user.id, 60, 3600);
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
  if (!isUuid(raw.id)) return json({ ok: false, error: "Invalid registration id." }, 400);
  const requestedStatus = typeof raw.status === "string" ? raw.status : undefined;
  const notes =
    raw.notes === undefined
      ? undefined
      : typeof raw.notes === "string"
        ? raw.notes.trim().slice(0, 500) || null
        : null;
  if (
    requestedStatus !== undefined &&
    !["ready", "registered", "cancelled", "awaiting_approval"].includes(requestedStatus)
  ) {
    return json(
      { ok: false, error: "status must be ready, registered, awaiting_approval, or cancelled." },
      400
    );
  }
  try {
    const pool = getPool();
    const existingResult = await pool.query(
      `SELECT ${SELECT_COLUMNS} FROM contest_registrations WHERE id = $1 AND user_id = $2`,
      [raw.id, user.id]
    );
    const existing = existingResult.rows[0];
    if (!existing) return json({ ok: false, error: "Registration not found." }, 404);
    const currentStatus = String(existing.status);
    let nextStatus: string = currentStatus;
    let mandateId: string | null = existing.mandate_id ? String(existing.mandate_id) : null;
    let cancelledAtSql = "cancelled_at";

    if (requestedStatus === "cancelled") {
      nextStatus = "cancelled";
      cancelledAtSql = "NOW()";
    } else if (requestedStatus === "ready" || requestedStatus === "awaiting_approval") {
      if (currentStatus === "registered") {
        return json({ ok: false, error: "A registered entry cannot be moved back without cancelling first." }, 409);
      }
      if (requestedStatus === "awaiting_approval" && Number(existing.fee_cents) === 0) {
        return json({ ok: false, error: "Free contests do not need fee approval." }, 400);
      }
      const mandates = await loadMandates(user.id);
      const coverage = evaluateMandateCoverage({
        feeCents: Number(existing.fee_cents),
        currency: String(existing.currency),
        platform: String(existing.platform),
        mandates,
        now: Date.now(),
      });
      if (requestedStatus === "ready" && !coverage.covered) {
        return json({ ok: false, error: coverage.reason }, 400);
      }
      nextStatus = requestedStatus;
      mandateId = coverage.mandateId;
      cancelledAtSql = "NULL";
    } else if (requestedStatus === "registered") {
      if (currentStatus !== "ready") {
        return json(
          { ok: false, error: "Mark an entry ready (and fee-covered) before recording it as registered." },
          400
        );
      }
      nextStatus = "registered";
    }

    const updated = await pool.query(
      `UPDATE contest_registrations
          SET status = $3,
              mandate_id = $4,
              notes = COALESCE($5, notes),
              cancelled_at = ${cancelledAtSql},
              updated_at = NOW()
        WHERE id = $1 AND user_id = $2
        RETURNING ${SELECT_COLUMNS}`,
      [raw.id, user.id, nextStatus, mandateId, notes ?? null]
    );
    return json({
      ok: true,
      registration: serializeRegistration(updated.rows[0]),
      note:
        nextStatus === "registered"
          ? "Recorded as registered based on your confirmation — verify the organizer's own confirmation email."
          : undefined,
    });
  } catch (error) {
    console.error(
      "[agent/registrations] PATCH failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not update the registration." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("agent-registrations", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Invalid registration id." }, 400);
  try {
    const deleted = await getPool().query(
      "DELETE FROM contest_registrations WHERE id = $1 AND user_id = $2 RETURNING id::text",
      [id, user.id]
    );
    if ((deleted.rowCount ?? 0) === 0) {
      return json({ ok: false, error: "Registration not found." }, 404);
    }
    return json({ ok: true, deleted: id });
  } catch (error) {
    console.error(
      "[agent/registrations] DELETE failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not delete the registration." }, 500);
  }
}
