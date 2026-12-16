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
