import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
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

function parseWebhookId(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^[1-9]\d{0,17}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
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

type GuardResult =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse };

async function guardMutation(request: NextRequest): Promise<GuardResult> {
  if (!isSameOriginRequest(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Invalid request origin." },
        { status: 403, headers: NO_STORE },
      ),
    };
  }

  if (!isDatabaseConfigured()) {
    return { ok: false, response: serviceUnavailable() };
  }

  const user = await getSessionUser();
  if (!user) {
    return { ok: false, response: signInRequired() };
  }

  const limit = await rateLimit("user-webhooks-mutate", user.id, 60, 3600);
  if (!limit.ok) {
    return { ok: false, response: rateLimitResponse(limit) };
  }

  return { ok: true, userId: user.id };
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const { id: rawId } = await params;
  const webhookId = parseWebhookId(rawId);
  if (!webhookId) {
    return NextResponse.json(
      { ok: false, error: "Invalid webhook id." },
      { status: 400, headers: NO_STORE },
    );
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
  const updates: string[] = [];
  const values: unknown[] = [webhookId, guard.userId];
  let rotated = false;

  const addUpdate = (column: string, value: unknown) => {
    values.push(value);
    updates.push(`${column} = $${values.length}`);
  };

  if (payload.url !== undefined) {
    const url = await validateWebhookUrlAsync(payload.url);
    if (!url.ok) {
      return NextResponse.json(
        { ok: false, error: url.error },
        { status: 400, headers: NO_STORE },
      );
    }
    addUpdate("url", url.value);
  }

  if (payload.description !== undefined) {
    const description = validateWebhookDescription(payload.description);
    if (!description.ok) {
      return NextResponse.json(
        { ok: false, error: description.error },
        { status: 400, headers: NO_STORE },
      );
    }
    addUpdate("description", description.value);
  }

  if (payload.events !== undefined) {
    const events = normalizeWebhookEvents(payload.events);
    if (!events.ok) {
      return NextResponse.json(
        { ok: false, error: events.error },
        { status: 400, headers: NO_STORE },
      );
    }
    addUpdate("events", events.value);
  }

  if (payload.active !== undefined) {
    if (typeof payload.active !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "Active must be true or false." },
        { status: 400, headers: NO_STORE },
      );
    }
    addUpdate("active", payload.active);
  }

  if (payload.rotateSecret !== undefined) {
    if (typeof payload.rotateSecret !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "rotateSecret must be true or false." },
        { status: 400, headers: NO_STORE },
      );
    }
    if (payload.rotateSecret) {
      addUpdate("secret", generateWebhookSecret());
      rotated = true;
    }
  }

  if (updates.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Provide at least one field to update." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const result = await getPool().query<WebhookRow>(
      `UPDATE user_webhooks
          SET ${updates.join(", ")}
        WHERE id = $1 AND user_id = $2
        RETURNING id, url, secret, description, events, active, created_at,
                  last_triggered_at, last_error`,
      values,
    );

    const row = result.rows[0];
    if (!row) {
      return NextResponse.json(
        { ok: false, error: "Webhook not found." },
        { status: 404, headers: NO_STORE },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        webhook: serializeWebhook(row, { includeSecret: rotated }),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { ok: false, error: "A webhook with this URL already exists." },
        { status: 409, headers: NO_STORE },
      );
    }

    console.error(
      "[user/webhooks/[id]] update failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not update webhook." },
      { status: 500, headers: NO_STORE },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const { id: rawId } = await params;
  const webhookId = parseWebhookId(rawId);
  if (!webhookId) {
    return NextResponse.json(
      { ok: false, error: "Invalid webhook id." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const result = await getPool().query<{ id: string }>(
      `DELETE FROM user_webhooks
        WHERE id = $1 AND user_id = $2
        RETURNING id`,
      [webhookId, guard.userId],
    );

    if ((result.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { ok: false, error: "Webhook not found." },
        { status: 404, headers: NO_STORE },
      );
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error(
      "[user/webhooks/[id]] delete failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not delete webhook." },
      { status: 500, headers: NO_STORE },
    );
  }
}
