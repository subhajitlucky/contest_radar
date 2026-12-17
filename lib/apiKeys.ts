import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getPool, isDatabaseConfigured } from "./db";
import { clientKey, rateLimit, type RateLimitResult } from "./rateLimit";

export const API_VERSION = 1 as const;
export const API_KEY_PREFIX = "cr_live_";
export const API_KEY_PREFIX_LENGTH = 12;
export const API_KEY_MAX_LENGTH = 128;
export const API_KEY_DEFAULT_RATE_LIMIT = 600;
export const API_KEY_MIN_RATE_LIMIT = 60;
export const API_KEY_MAX_RATE_LIMIT = 10000;
export const API_KEY_MAX_ACTIVE_PER_USER = 10;

export const ANONYMOUS_RATE_LIMIT = 60;
export const ANONYMOUS_RATE_WINDOW_SECONDS = 60;
export const KEY_RATE_WINDOW_SECONDS = 3600;

export const CACHE_CONTROL_KEY = "private, no-store";
export const CACHE_CONTROL_ANONYMOUS = "public, s-maxage=60, stale-while-revalidate=120";
export const CACHE_CONTROL_ANONYMOUS_CALENDAR =
  "public, s-maxage=300, stale-while-revalidate=600";
export const VARY_API_AUTH = "Authorization, x-api-key";

export type ApiAuthMode = "key" | "anonymous";

export type AuthorizedApiKey = {
  id: string;
  name: string;
  prefix: string;
  limit: number;
};

export type ApiAuthSuccess = {
  ok: true;
  mode: ApiAuthMode;
  key: AuthorizedApiKey | null;
  headers: Record<string, string>;
  rateLimit: RateLimitResult;
};

export type ApiAuthFailure = {
  ok: false;
  response: NextResponse;
};

export type ApiAuthResult = ApiAuthSuccess | ApiAuthFailure;

export type KeyNameValidation =
  | { ok: true; value: string }
  | { ok: false; error: string };

export type RateLimitValidation =
  | { ok: true; value: number }
  | { ok: false; error: string };

export type GeneratedApiKey = {
  key: string;
  keyPrefix: string;
  keyHash: string;
};

type ApiKeyRow = {
  id: string;
  name: string;
  key_prefix: string;
  rate_limit_per_hour: number;
};

export type ApiKeyUsage = {
  today: number;
  last_7d: number;
  last_30d: number;
  current_window: number;
  current_window_reset_at: string | null;
};

type ApiKeyUsageAggregateRow = {
  api_key_id: string;
  today: number;
  last_7d: number;
  last_30d: number;
};

type ApiKeyWindowRow = {
  key: string;
  current_window: number;
  reset_at: Date | string | null;
};

const API_KEY_FORMAT = /^cr_live_[A-Za-z0-9_-]{8,120}$/;

export function apiKeyPrefix(rawKey: string): string {
  return rawKey.slice(0, API_KEY_PREFIX_LENGTH);
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export function generateApiKey(): GeneratedApiKey {
  const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  return {
    key,
    keyPrefix: apiKeyPrefix(key),
    keyHash: hashApiKey(key),
  };
}

export function isValidApiKeyFormat(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length > API_KEY_MAX_LENGTH) return false;
  return API_KEY_FORMAT.test(value);
}

export function validateApiKeyName(value: unknown): KeyNameValidation {
  if (typeof value !== "string") {
    return { ok: false, error: "Name is required." };
  }

  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 64) {
    return { ok: false, error: "Name must be between 1 and 64 characters." };
  }

  return { ok: true, value: trimmed };
}

export function validateRateLimitPerHour(value: unknown): RateLimitValidation {
  if (value === undefined) {
    return { ok: true, value: API_KEY_DEFAULT_RATE_LIMIT };
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < API_KEY_MIN_RATE_LIMIT ||
    value > API_KEY_MAX_RATE_LIMIT
  ) {
    return {
      ok: false,
      error: `Rate limit must be a whole number between ${API_KEY_MIN_RATE_LIMIT} and ${API_KEY_MAX_RATE_LIMIT} requests per hour.`,
    };
  }

  return { ok: true, value };
}

export function extractApiKeyCredential(request: {
  headers: Pick<Headers, "get">;
}): { present: boolean; value: string | null } {
  const authorization = request.headers.get("authorization");
  if (authorization !== null) {
    const trimmed = authorization.trim();
    if (!trimmed) return { present: true, value: null };
    const match = /^Bearer[ \t]+(\S+)$/i.exec(trimmed);
    return { present: true, value: match?.[1] ?? null };
  }

  const apiKey = request.headers.get("x-api-key");
  if (apiKey !== null) {
    const trimmed = apiKey.trim();
    return { present: true, value: trimmed || null };
  }

  return { present: false, value: null };
}

export function retryAfterSeconds(result: RateLimitResult): number {
  return Math.max(1, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000));
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt.getTime() / 1000)),
    "X-API-Version": String(API_VERSION),
  };
}

export function apiV1Headers(
  auth: ApiAuthSuccess,
  cacheControl?: string,
): Record<string, string> {
  return {
    ...auth.headers,
    "Cache-Control":
      cacheControl ??
      (auth.mode === "key" ? CACHE_CONTROL_KEY : CACHE_CONTROL_ANONYMOUS),
    Vary: VARY_API_AUTH,
  };
}

export function apiV1ErrorHeaders(cacheControl = "no-store"): Record<string, string> {
  return {
    "Cache-Control": cacheControl,
    "X-API-Version": String(API_VERSION),
    Vary: VARY_API_AUTH,
  };
}

function authFailure(
  status: number,
  error: string,
  extraHeaders: Record<string, string> = {},
): ApiAuthFailure {
  return {
    ok: false,
    response: NextResponse.json(
      { success: false, apiVersion: API_VERSION, error },
      {
        status,
        headers: {
          ...apiV1ErrorHeaders(),
          ...extraHeaders,
        },
      },
    ),
  };
}

function rateLimitFailure(quota: RateLimitResult): ApiAuthFailure {
  return {
    ok: false,
    response: NextResponse.json(
      {
        success: false,
        apiVersion: API_VERSION,
        error: "Rate limit exceeded. Try again later.",
      },
      {
        status: 429,
        headers: {
          ...rateLimitHeaders(quota),
          "Retry-After": String(retryAfterSeconds(quota)),
          "Cache-Control": "no-store",
          Vary: VARY_API_AUTH,
        },
      },
    ),
  };
}

function invalidKeyFailure(): ApiAuthFailure {
  return authFailure(401, "Invalid API key.", {
    "WWW-Authenticate": 'Bearer realm="api"',
  });
}

export function emptyApiKeyUsage(): ApiKeyUsage {
  return {
    today: 0,
    last_7d: 0,
    last_30d: 0,
    current_window: 0,
    current_window_reset_at: null,
  };
}

export async function recordApiKeyUsage(apiKeyId: string): Promise<void> {
  if (!isDatabaseConfigured()) return;

  try {
    await getPool().query(
      `INSERT INTO api_usage_daily (api_key_id, day, requests)
       VALUES ($1, (NOW() AT TIME ZONE 'UTC')::date, 1)
       ON CONFLICT (api_key_id, day) DO UPDATE SET requests = api_usage_daily.requests + 1`,
      [apiKeyId],
    );
  } catch (error) {
    console.error(
      "[apiKeys] usage tracking failed:",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function readApiKeyUsage(
  apiKeyIds: string[],
): Promise<Map<string, ApiKeyUsage>> {
  const ids = Array.from(new Set(apiKeyIds.map((id) => String(id))));
  const usage = new Map<string, ApiKeyUsage>();
  for (const id of ids) usage.set(id, emptyApiKeyUsage());
  if (ids.length === 0) return usage;

  const pool = getPool();
  const [usageResult, windowResult] = await Promise.all([
    pool.query<ApiKeyUsageAggregateRow>(
      `SELECT api_key_id::text AS api_key_id,
              COALESCE(SUM(requests) FILTER (WHERE day = (NOW() AT TIME ZONE 'UTC')::date), 0)::int AS today,
              COALESCE(SUM(requests) FILTER (WHERE day >= (NOW() AT TIME ZONE 'UTC')::date - 6), 0)::int AS last_7d,
              COALESCE(SUM(requests) FILTER (WHERE day >= (NOW() AT TIME ZONE 'UTC')::date - 29), 0)::int AS last_30d
         FROM api_usage_daily
        WHERE api_key_id = ANY($1::bigint[])
          AND day >= (NOW() AT TIME ZONE 'UTC')::date - 29
        GROUP BY api_key_id`,
      [ids],
    ),
    pool.query<ApiKeyWindowRow>(
      `SELECT key,
              CASE WHEN reset_at > NOW() THEN count ELSE 0 END::int AS current_window,
              CASE WHEN reset_at > NOW() THEN reset_at ELSE NULL END AS reset_at
         FROM rate_limits
        WHERE key = ANY($1::text[])`,
      [ids.flatMap((id) => [`api-key:${id}`, `api-key:${id}:hour`])],
    ),
  ]);

  for (const row of usageResult.rows) {
    const entry = usage.get(String(row.api_key_id));
    if (!entry) continue;
    entry.today = Number(row.today) || 0;
    entry.last_7d = Number(row.last_7d) || 0;
    entry.last_30d = Number(row.last_30d) || 0;
  }

  for (const row of windowResult.rows) {
    const key = String(row.key);
    if (!key.startsWith("api-key:")) continue;
    const entry = usage.get(
      key.slice("api-key:".length).replace(/:hour$/, ""),
    );
    if (!entry) continue;
    entry.current_window = Number(row.current_window) || 0;
    const resetAt = row.reset_at ? new Date(row.reset_at) : null;
    entry.current_window_reset_at =
      resetAt && !Number.isNaN(resetAt.getTime()) ? resetAt.toISOString() : null;
  }

  return usage;
}

export async function authorizeApi(
  request: NextRequest,
  scope: string,
): Promise<ApiAuthResult> {
  const credential = extractApiKeyCredential(request);

  if (credential.present) {
    if (!isDatabaseConfigured()) {
      return authFailure(503, "API key authentication is unavailable.");
    }

    const rawKey = credential.value;
    if (!isValidApiKeyFormat(rawKey)) {
      return invalidKeyFailure();
    }

    try {
      const keyHash = hashApiKey(rawKey);
      const result = await getPool().query<ApiKeyRow>(
        `UPDATE api_keys
         SET last_used_at = NOW()
         WHERE key_hash = $1 AND revoked_at IS NULL
         RETURNING id, name, key_prefix, rate_limit_per_hour`,
        [keyHash],
      );

      const row = result.rows[0];
      if (!row) {
        return invalidKeyFailure();
      }

      const limit =
        Number.isFinite(row.rate_limit_per_hour) && row.rate_limit_per_hour > 0
          ? row.rate_limit_per_hour
          : API_KEY_DEFAULT_RATE_LIMIT;

      const quota = await rateLimit(
        `api-key:${row.id}`,
        "hour",
        limit,
        KEY_RATE_WINDOW_SECONDS,
      );

      if (!quota.ok) {
        return rateLimitFailure(quota);
      }

      await recordApiKeyUsage(String(row.id));

      return {
        ok: true,
        mode: "key",
        key: {
          id: String(row.id),
          name: row.name,
          prefix: row.key_prefix,
          limit,
        },
        headers: rateLimitHeaders(quota),
        rateLimit: quota,
      };
    } catch (error) {
      console.error(
        `[apiKeys] ${scope} key authentication failed:`,
        error instanceof Error ? error.message : error,
      );
      return authFailure(503, "API authentication is temporarily unavailable.");
    }
  }

  try {
    const quota = await rateLimit(
      "v1:anon",
      clientKey(request),
      ANONYMOUS_RATE_LIMIT,
      ANONYMOUS_RATE_WINDOW_SECONDS,
    );

    if (!quota.ok) {
      return rateLimitFailure(quota);
    }

    return {
      ok: true,
      mode: "anonymous",
      key: null,
      headers: rateLimitHeaders(quota),
      rateLimit: quota,
    };
  } catch (error) {
    console.error(
      `[apiKeys] ${scope} anonymous rate limit failed:`,
      error instanceof Error ? error.message : error,
    );
    return authFailure(503, "API service is temporarily unavailable.");
  }
}

export const authenticateApiRequest = authorizeApi;
