import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  maskAlertDestination,
  maskPushEndpoint,
  normalizePauseUntil,
} from "@/lib/alerts";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MUTATION_LIMIT = 40;
const MUTATION_WINDOW_SECONDS = 600;
const DEFAULT_PAUSE_MS = 24 * 60 * 60 * 1000;

type AlertType = "alert" | "push";

interface AlertSubscriptionRow {
  id: string;
  channel: string;
  destination: string;
  platforms: string[] | null;
  lead_minutes: number;
  confirmed: boolean;
  paused_until: Date | string | null;
}

interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  platforms: string[] | null;
  lead_minutes: number;
  paused_until: Date | string | null;
}

function toIsoTimestamp(value: Date | string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseType(value: unknown): AlertType | null {
  return value === "alert" || value === "push" ? value : null;
}

function parseId(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[1-9]\d{0,17}$/.test(trimmed) ? trimmed : null;
}

async function readJsonObject(
  request: NextRequest
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

type MutationGuard =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse };

async function guardMutation(request: NextRequest): Promise<MutationGuard> {
  if (!isSameOriginRequest(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Invalid request origin." },
        { status: 403 }
      ),
    };
  }

  if (!isDatabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Alert database is not configured yet." },
        { status: 503 }
      ),
    };
  }

  const limit = await rateLimit(
    "user-alerts",
    clientKey(request),
    MUTATION_LIMIT,
    MUTATION_WINDOW_SECONDS
  );
  if (!limit.ok) {
    return { ok: false, response: rateLimitResponse(limit) };
  }

  const user = await getSessionUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Sign in required." },
        { status: 401, headers: NO_STORE }
      ),
    };
  }

  return { ok: true, userId: user.id };
}

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Alert database is not configured yet." },
      { status: 503, headers: NO_STORE }
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Sign in required." },
      { status: 401, headers: NO_STORE }
    );
  }

  try {
    const pool = getPool();
    const [alertsResult, pushResult] = await Promise.all([
      pool.query<AlertSubscriptionRow>(
        `SELECT id, channel, destination, platforms, lead_minutes, confirmed,
                paused_until
         FROM alert_subscriptions
         WHERE user_id = $1
         ORDER BY created_at`,
        [user.id]
      ),
      pool.query<PushSubscriptionRow>(
        `SELECT id, endpoint, platforms, lead_minutes, paused_until
         FROM push_subscriptions
         WHERE user_id = $1
         ORDER BY created_at`,
        [user.id]
      ),
    ]);

    return NextResponse.json(
      {
        ok: true,
        alerts: alertsResult.rows.map((row) => ({
          id: String(row.id),
          type: "alert" as const,
          channel: row.channel,
          destination: maskAlertDestination(row.channel, row.destination),
          platforms: row.platforms ?? [],
          lead_minutes: row.lead_minutes,
          confirmed: row.confirmed,
          paused_until: toIsoTimestamp(row.paused_until),
        })),
        push: pushResult.rows.map((row) => ({
          id: String(row.id),
          type: "push" as const,
          channel: "push" as const,
          endpoint: maskPushEndpoint(row.endpoint),
          platforms: row.platforms ?? [],
          lead_minutes: row.lead_minutes,
          paused_until: toIsoTimestamp(row.paused_until),
        })),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[API/user/alerts] GET failed:", error);
    return NextResponse.json(
      { ok: false, error: "Could not load alerts." },
      { status: 500, headers: NO_STORE }
    );
  }
}

async function handleLifecycleUpdate(request: NextRequest) {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const body = await readJsonObject(request);
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }

  const type = parseType(body.type);
  const id = parseId(body.id);
  if (!type || !id) {
    return NextResponse.json(
      { ok: false, error: "Provide a valid alert type and id." },
      { status: 400 }
    );
  }

  const action = body.action;
  if (action !== undefined && action !== "pause" && action !== "resume") {
    return NextResponse.json(
      { ok: false, error: "Action must be pause or resume." },
      { status: 400 }
    );
  }

  let pausedUntil: Date | null;
  if (action === "resume") {
    pausedUntil = null;
  } else if (action === "pause" && body.until === undefined) {
    pausedUntil = new Date(Date.now() + DEFAULT_PAUSE_MS);
  } else if (action === undefined && body.until === undefined) {
    return NextResponse.json(
      { ok: false, error: "Provide an action or pause end time." },
      { status: 400 }
    );
  } else {
    const normalized = normalizePauseUntil(body.until);
    if (!normalized.ok) {
      return NextResponse.json(
        { ok: false, error: normalized.error },
        { status: 400 }
      );
    }
    pausedUntil = normalized.pausedUntil;
  }

  try {
    const result = await getPool().query(
      type === "alert"
        ? `UPDATE alert_subscriptions
           SET paused_until = $1
           WHERE id = $2 AND user_id = $3
           RETURNING id`
        : `UPDATE push_subscriptions
           SET paused_until = $1
           WHERE id = $2 AND user_id = $3
           RETURNING id`,
      [pausedUntil, id, guard.userId]
    );

    if (result.rowCount === 0) {
      return NextResponse.json(
        { ok: false, error: "Alert subscription not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        pausedUntil: pausedUntil ? pausedUntil.toISOString() : null,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[API/user/alerts] update failed:", error);
    return NextResponse.json(
      { ok: false, error: "Could not update alert." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleLifecycleUpdate(request);
}

export async function PATCH(request: NextRequest) {
  return handleLifecycleUpdate(request);
}

export async function DELETE(request: NextRequest) {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  let type = parseType(url.searchParams.get("type"));
  let id = parseId(url.searchParams.get("id"));

  if (!type || !id) {
    const body = await readJsonObject(request);
    if (body) {
      type = parseType(body.type);
      id = parseId(body.id);
    }
  }

  if (!type || !id) {
    return NextResponse.json(
      { ok: false, error: "Provide a valid alert type and id." },
      { status: 400 }
    );
  }

  try {
    const result = await getPool().query(
      type === "alert"
        ? `DELETE FROM alert_subscriptions
           WHERE id = $1 AND user_id = $2
           RETURNING id`
        : `DELETE FROM push_subscriptions
           WHERE id = $1 AND user_id = $2
           RETURNING id`,
      [id, guard.userId]
    );

    if (result.rowCount === 0) {
      return NextResponse.json(
        { ok: false, error: "Alert subscription not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("[API/user/alerts] delete failed:", error);
    return NextResponse.json(
      { ok: false, error: "Could not remove alert." },
      { status: 500 }
    );
  }
}
