import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  WEBHOOK_MAX_PER_USER,
  generateWebhookSecret,
  normalizeWebhookEvents,
  serializeWebhook,
  validateWebhookDescription,
  validateWebhookUrlAsync,
} from "@/lib/webhooks";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type WebhookRow = {
  id: string;
  url: string;
  secret: string;
  description: string | null;
  events: string[] | null;
  active: boolean;
  created_at: Date;
  last_triggered_at: Date | null;
  last_error: string | null;
};

type WebhookListRow = WebhookRow & {
  deliveries_total: number;
  deliveries_succeeded: number;
  last_status_code: number | null;
  last_success: boolean | null;
  last_attempted_at: Date | null;
};

function toIsoTimestamp(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "23505",
  );
}

function serviceUnavailable() {
  return NextResponse.json(
    { ok: false, error: "Webhook storage is not configured." },
    { status: 503, headers: NO_STORE },
  );
}

function signInRequired() {
  return NextResponse.json(
    { ok: false, error: "Sign in first." },
    { status: 401, headers: NO_STORE },
  );
}

export async function GET() {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  try {
    const result = await getPool().query<WebhookListRow>(
      `SELECT w.id, w.url, w.secret, w.description, w.events, w.active,
              w.created_at, w.last_triggered_at, w.last_error,
              COALESCE(d.total, 0)::int AS deliveries_total,
              COALESCE(d.succeeded, 0)::int AS deliveries_succeeded,
              ld.status_code AS last_status_code,
              ld.success AS last_success,
              ld.attempted_at AS last_attempted_at
         FROM user_webhooks w
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE success)::int AS succeeded
             FROM webhook_deliveries wd
            WHERE wd.webhook_id = w.id
         ) d ON TRUE
         LEFT JOIN LATERAL (
           SELECT status_code, success, attempted_at
             FROM webhook_deliveries wd
            WHERE wd.webhook_id = w.id
            ORDER BY attempted_at DESC, id DESC
            LIMIT 1
         ) ld ON TRUE
        WHERE w.user_id = $1
        ORDER BY w.created_at DESC, w.id DESC`,
      [user.id],
    );

    return NextResponse.json(
      {
        ok: true,
        webhooks: result.rows.map((row) => ({
          ...serializeWebhook(row),
          deliveries_total: row.deliveries_total ?? 0,
          deliveries_succeeded: row.deliveries_succeeded ?? 0,
          last_delivery: row.last_attempted_at
            ? {
                status_code: row.last_status_code,
                success: row.last_success,
                attempted_at: toIsoTimestamp(row.last_attempted_at),
              }
            : null,
        })),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    console.error(
      "[user/webhooks] list failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not load webhooks." },
      { status: 500, headers: NO_STORE },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403, headers: NO_STORE },
    );
  }

  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("user-webhooks", user.id, 20, 3600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400, headers: NO_STORE },
    );
  }

  const payload = body as Record<string, unknown>;

  const description = validateWebhookDescription(payload.description);
  if (!description.ok) {
    return NextResponse.json(
      { ok: false, error: description.error },
      { status: 400, headers: NO_STORE },
    );
  }

  const events = normalizeWebhookEvents(payload.events);
  if (!events.ok) {
    return NextResponse.json(
      { ok: false, error: events.error },
      { status: 400, headers: NO_STORE },
    );
  }

  const url = await validateWebhookUrlAsync(payload.url);
  if (!url.ok) {
    return NextResponse.json(
      { ok: false, error: url.error },
      { status: 400, headers: NO_STORE },
    );
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const userLock = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE id = $1 FOR UPDATE",
      [user.id],
    );

    if ((userLock.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return signInRequired();
    }

    const countResult = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM user_webhooks
       WHERE user_id = $1`,
      [user.id],
    );

    if ((countResult.rows[0]?.count ?? 0) >= WEBHOOK_MAX_PER_USER) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        {
          ok: false,
          error: `You can have at most ${WEBHOOK_MAX_PER_USER} webhooks. Delete one first.`,
        },
        { status: 409, headers: NO_STORE },
      );
    }

    const duplicate = await client.query<{ id: string }>(
      `SELECT id FROM user_webhooks WHERE user_id = $1 AND url = $2`,
      [user.id, url.value],
    );

    if ((duplicate.rowCount ?? 0) > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { ok: false, error: "A webhook with this URL already exists." },
        { status: 409, headers: NO_STORE },
      );
    }

    const secret = generateWebhookSecret();
    const inserted = await client.query<WebhookRow>(
      `INSERT INTO user_webhooks (user_id, url, secret, description, events)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, url, secret, description, events, active, created_at,
                 last_triggered_at, last_error`,
      [user.id, url.value, secret, description.value, events.value],
    );

    const row = inserted.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      throw new Error("Webhook insert returned no row");
    }

    await client.query("COMMIT");

    return NextResponse.json(
      {
        ok: true,
        webhook: serializeWebhook(row, { includeSecret: true }),
      },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Transaction may already be closed.
    }

    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { ok: false, error: "A webhook with this URL already exists." },
        { status: 409, headers: NO_STORE },
      );
    }

    console.error(
      "[user/webhooks] create failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not create webhook." },
      { status: 500, headers: NO_STORE },
    );
  } finally {
    client.release();
  }
}
