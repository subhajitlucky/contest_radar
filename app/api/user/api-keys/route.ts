import { NextRequest, NextResponse } from "next/server";
import {
  API_KEY_MAX_ACTIVE_PER_USER,
  emptyApiKeyUsage,
  generateApiKey,
  readApiKeyUsage,
  validateApiKeyName,
  validateRateLimitPerHour,
  type ApiKeyUsage,
} from "@/lib/apiKeys";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

type ApiKeyListRow = {
  id: string;
  name: string;
  key_prefix: string;
  rate_limit_per_hour: number;
  created_at: Date;
  last_used_at: Date | null;
  revoked_at: Date | null;
};

type ApiKeyInsertRow = {
  id: string;
  name: string;
  key_prefix: string;
  rate_limit_per_hour: number;
  created_at: Date;
};

function serviceUnavailable() {
  return NextResponse.json(
    { ok: false, error: "Accounts are not configured." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

function signInRequired() {
  return NextResponse.json(
    { ok: false, error: "Sign in first." },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET() {
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  try {
    const result = await getPool().query<ApiKeyListRow>(
      `SELECT id, name, key_prefix, rate_limit_per_hour, created_at, last_used_at, revoked_at
       FROM api_keys
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [user.id],
    );

    let usageByKeyId = new Map<string, ApiKeyUsage>();
    if (result.rows.length > 0) {
      try {
        usageByKeyId = await readApiKeyUsage(result.rows.map((row) => String(row.id)));
      } catch (error) {
        console.error(
          "[user/api-keys] usage load failed:",
          error instanceof Error ? error.message : error,
        );
      }
    }

    return NextResponse.json(
      {
        ok: true,
        keys: result.rows.map((row) => {
          const id = String(row.id);
          return {
            id,
            name: row.name,
            key_prefix: row.key_prefix,
            rate_limit_per_hour: row.rate_limit_per_hour,
            created_at: row.created_at,
            last_used_at: row.last_used_at,
            revoked_at: row.revoked_at,
            usage: usageByKeyId.get(id) ?? emptyApiKeyUsage(),
          };
        }),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[user/api-keys] list failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not load API keys." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403 },
    );
  }

  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("user-api-keys", user.id, 10, 3600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 },
    );
  }

  const payload =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};

  const name = validateApiKeyName(payload.name);
  if (!name.ok) {
    return NextResponse.json({ ok: false, error: name.error }, { status: 400 });
  }

  const rateLimitPerHour = validateRateLimitPerHour(payload.rateLimitPerHour);
  if (!rateLimitPerHour.ok) {
    return NextResponse.json(
      { ok: false, error: rateLimitPerHour.error },
      { status: 400 },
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
       FROM api_keys
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [user.id],
    );

    if ((countResult.rows[0]?.count ?? 0) >= API_KEY_MAX_ACTIVE_PER_USER) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        {
          ok: false,
          error: `You can have at most ${API_KEY_MAX_ACTIVE_PER_USER} active API keys. Revoke one first.`,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    const generated = generateApiKey();
    const inserted = await client.query<ApiKeyInsertRow>(
      `INSERT INTO api_keys (user_id, name, key_prefix, key_hash, rate_limit_per_hour)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, key_prefix, rate_limit_per_hour, created_at`,
      [
        user.id,
        name.value,
        generated.keyPrefix,
        generated.keyHash,
        rateLimitPerHour.value,
      ],
    );

    const row = inserted.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      throw new Error("API key insert returned no row");
    }

    await client.query("COMMIT");

    return NextResponse.json(
      {
        ok: true,
        key: {
          id: String(row.id),
          name: row.name,
          key: generated.key,
          keyPrefix: generated.keyPrefix,
          rateLimitPerHour: row.rate_limit_per_hour,
          createdAt: row.created_at,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Transaction may already be closed.
    }
    console.error(
      "[user/api-keys] create failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not create API key." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}

function parseKeyId(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{1,18}$/.test(trimmed) && /[1-9]/.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403 },
    );
  }

  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("user-api-keys-delete", user.id, 20, 3600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  const rawQueryId = new URL(request.url).searchParams.get("id");
  let keyId: string | null = null;

  if (rawQueryId !== null) {
    keyId = parseKeyId(rawQueryId);
  } else {
    try {
      const body: unknown = await request.json();
      const payload =
        body && typeof body === "object" ? (body as Record<string, unknown>) : {};
      keyId = parseKeyId(payload.id);
    } catch {
      keyId = null;
    }
  }

  if (!keyId) {
    return NextResponse.json(
      { ok: false, error: "Invalid API key id." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await getPool().query<{ id: string }>(
      `UPDATE api_keys
       SET revoked_at = COALESCE(revoked_at, NOW())
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [keyId, user.id],
    );

    if ((result.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { ok: false, error: "API key not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[user/api-keys] revoke failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: "Could not revoke API key." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
