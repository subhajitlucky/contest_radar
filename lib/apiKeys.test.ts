import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ANONYMOUS_RATE_LIMIT,
  API_KEY_DEFAULT_RATE_LIMIT,
  API_KEY_MAX_LENGTH,
  API_KEY_PREFIX,
  API_KEY_PREFIX_LENGTH,
  apiV1Headers,
  authenticateApiRequest,
  authorizeApi,
  emptyApiKeyUsage,
  extractApiKeyCredential,
  generateApiKey,
  hashApiKey,
  isValidApiKeyFormat,
  rateLimitHeaders,
  readApiKeyUsage,
  recordApiKeyUsage,
  validateApiKeyName,
  validateRateLimitPerHour,
} from "./apiKeys";

function makeRequest(headers: Record<string, string> = {}): NextRequest {
  return {
    headers: new Headers(headers),
    url: "https://contestradar.vercel.app/api/v1/contests",
  } as unknown as NextRequest;
}

describe("API key generation and hashing", () => {
  it("generates cr_live_ keys with a 12-character display prefix and SHA-256 hash", () => {
    const generated = generateApiKey();

    expect(generated.key.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(generated.key).toMatch(/^cr_live_[A-Za-z0-9_-]{32}$/);
    expect(generated.key.length).toBeLessThanOrEqual(API_KEY_MAX_LENGTH);
    expect(generated.keyPrefix).toBe(generated.key.slice(0, API_KEY_PREFIX_LENGTH));
    expect(generated.keyPrefix).toBe(generated.key.slice(0, 12));
    expect(generated.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(generated.keyHash).toBe(hashApiKey(generated.key));
    expect(generated.keyHash).not.toContain(generated.key);
  });

  it("generates unique keys", () => {
    const keys = new Set(Array.from({ length: 5 }, () => generateApiKey().key));
    expect(keys.size).toBe(5);
  });

  it("hashes deterministically with SHA-256 hex", () => {
    expect(hashApiKey("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    expect(hashApiKey("hello")).toBe(hashApiKey("hello"));
    expect(hashApiKey("hello")).not.toBe(hashApiKey("hello!"));
  });
});

describe("API key format validation", () => {
  it("accepts generated keys and rejects malformed or oversized values", () => {
    const generated = generateApiKey();
    expect(isValidApiKeyFormat(generated.key)).toBe(true);
    expect(isValidApiKeyFormat("cr_live_abcdefgh")).toBe(true);

    expect(isValidApiKeyFormat("")).toBe(false);
    expect(isValidApiKeyFormat(null)).toBe(false);
    expect(isValidApiKeyFormat(123)).toBe(false);
    expect(isValidApiKeyFormat("sk_live_abcdefghijkl")).toBe(false);
    expect(isValidApiKeyFormat("cr_live_short")).toBe(false);
    expect(isValidApiKeyFormat("cr_live_abcdefgh!")).toBe(false);
    expect(isValidApiKeyFormat("cr_live_abc defghijkl")).toBe(false);
    expect(
      isValidApiKeyFormat(`${API_KEY_PREFIX}${"a".repeat(API_KEY_MAX_LENGTH)}`),
    ).toBe(false);
    expect(
      isValidApiKeyFormat(`${API_KEY_PREFIX}${"a".repeat(API_KEY_MAX_LENGTH - 8)}`),
    ).toBe(true);
  });
});

describe("API key option validation", () => {
  it("trims and bounds key names to 1-64 characters", () => {
    expect(validateApiKeyName("  My integration  ")).toEqual({
      ok: true,
      value: "My integration",
    });
    expect(validateApiKeyName("a".repeat(64))).toEqual({
      ok: true,
      value: "a".repeat(64),
    });

    expect(validateApiKeyName("")).toMatchObject({ ok: false });
    expect(validateApiKeyName("   ")).toMatchObject({ ok: false });
    expect(validateApiKeyName("a".repeat(65))).toMatchObject({ ok: false });
    expect(validateApiKeyName(undefined)).toMatchObject({ ok: false });
    expect(validateApiKeyName(42)).toMatchObject({ ok: false });
  });

  it("defaults and bounds the hourly rate limit between 60 and 10000", () => {
    expect(validateRateLimitPerHour(undefined)).toEqual({
      ok: true,
      value: API_KEY_DEFAULT_RATE_LIMIT,
    });
    expect(validateRateLimitPerHour(60)).toEqual({ ok: true, value: 60 });
    expect(validateRateLimitPerHour(10000)).toEqual({ ok: true, value: 10000 });

    for (const invalid of [59, 10001, 600.5, NaN, Infinity, "600", null]) {
      expect(validateRateLimitPerHour(invalid)).toMatchObject({ ok: false });
    }
  });
});

describe("API key credential extraction", () => {
  it("reads Bearer authorization and x-api-key headers", () => {
    expect(extractApiKeyCredential(makeRequest())).toEqual({
      present: false,
      value: null,
    });
    expect(
      extractApiKeyCredential(makeRequest({ authorization: "Bearer cr_live_abc" })),
    ).toEqual({ present: true, value: "cr_live_abc" });
    expect(
      extractApiKeyCredential(makeRequest({ authorization: "bearer cr_live_abc" })),
    ).toEqual({ present: true, value: "cr_live_abc" });
    expect(
      extractApiKeyCredential(makeRequest({ "x-api-key": "  cr_live_xyz  " })),
    ).toEqual({ present: true, value: "cr_live_xyz" });
  });

  it("prefers authorization and treats malformed credentials as present but invalid", () => {
    expect(
      extractApiKeyCredential(
        makeRequest({
          authorization: "Bearer cr_live_auth",
          "x-api-key": "cr_live_header",
        }),
      ),
    ).toEqual({ present: true, value: "cr_live_auth" });
    expect(
      extractApiKeyCredential(makeRequest({ authorization: "Basic abc" })),
    ).toEqual({ present: true, value: null });
    expect(
      extractApiKeyCredential(makeRequest({ authorization: "Bearer a b" })),
    ).toEqual({ present: true, value: null });
    expect(
      extractApiKeyCredential(makeRequest({ "x-api-key": "   " })),
    ).toEqual({ present: true, value: null });
  });
});

describe("rate limit headers", () => {
  it("returns standard quota and version headers", () => {
    const resetAt = new Date("2026-01-01T01:00:00.000Z");
    const headers = rateLimitHeaders({
      ok: true,
      limit: 600,
      remaining: 599,
      resetAt,
    });

    expect(headers).toEqual({
      "X-RateLimit-Limit": "600",
      "X-RateLimit-Remaining": "599",
      "X-RateLimit-Reset": String(Math.ceil(resetAt.getTime() / 1000)),
      "X-API-Version": "1",
    });
  });

  it("sets key responses to private no-store and anonymous responses to public caching", () => {
    const base = {
      ok: true as const,
      headers: { "X-RateLimit-Limit": "600", "X-API-Version": "1" },
      rateLimit: {
        ok: true,
        limit: 600,
        remaining: 600,
        resetAt: new Date("2026-01-01T01:00:00.000Z"),
      },
    };

    const keyHeaders = apiV1Headers({
      ...base,
      mode: "key",
      key: { id: "1", name: "ci", prefix: "cr_live_abcd", limit: 600 },
    });
    expect(keyHeaders["Cache-Control"]).toBe("private, no-store");
    expect(keyHeaders.Vary).toBe("Authorization, x-api-key");
    expect(keyHeaders["X-API-Version"]).toBe("1");

    const anonymousHeaders = apiV1Headers({
      ...base,
      mode: "anonymous",
      key: null,
      rateLimit: { ...base.rateLimit, limit: ANONYMOUS_RATE_LIMIT },
    });
    expect(anonymousHeaders["Cache-Control"]).toBe(
      "public, s-maxage=60, stale-while-revalidate=120",
    );
    expect(anonymousHeaders.Vary).toBe("Authorization, x-api-key");
  });
});

describe("API key usage helpers", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("returns zeroed usage counters", () => {
    expect(emptyApiKeyUsage()).toEqual({
      today: 0,
      last_7d: 0,
      last_30d: 0,
      current_window: 0,
      current_window_reset_at: null,
    });
  });

  it("resolves safely without a configured database", async () => {
    delete process.env.DATABASE_URL;

    await expect(recordApiKeyUsage("1")).resolves.toBeUndefined();
    const usage = await readApiKeyUsage([]);
    expect(usage.size).toBe(0);
  });
});

describe("authorizeApi without a database", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("allows anonymous requests using the in-memory quota fallback", async () => {
    const result = await authorizeApi(
      makeRequest({ "x-real-ip": "203.0.113.60" }),
      "test",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.mode).toBe("anonymous");
    expect(result.key).toBeNull();
    expect(result.headers["X-API-Version"]).toBe("1");
    expect(result.headers["X-RateLimit-Limit"]).toBe("60");
    expect(result.headers["X-RateLimit-Remaining"]).toBe("59");
    expect(result.rateLimit.resetAt).toBeInstanceOf(Date);
    expect(authenticateApiRequest).toBe(authorizeApi);
  });

  it("rejects anonymous requests past 60 per minute with Retry-After", async () => {
    const request = makeRequest({ "x-real-ip": "198.51.100.201" });

    for (let index = 0; index < ANONYMOUS_RATE_LIMIT; index += 1) {
      const allowed = await authorizeApi(request, "test");
      expect(allowed.ok).toBe(true);
    }

    const blocked = await authorizeApi(request, "test");
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;

    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(Number(blocked.response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(blocked.response.headers.get("X-RateLimit-Limit")).toBe("60");
    expect(blocked.response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(blocked.response.headers.get("X-API-Version")).toBe("1");
    expect(blocked.response.headers.get("Cache-Control")).toBe("no-store");

    const body = await blocked.response.json();
    expect(body).toMatchObject({
      success: false,
      apiVersion: 1,
      error: "Rate limit exceeded. Try again later.",
    });
  });

  it("returns 503 when an API key is supplied without a configured database", async () => {
    const rawKey = generateApiKey().key;
    const result = await authorizeApi(
      makeRequest({ authorization: `Bearer ${rawKey}` }),
      "test",
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.response.status).toBe(503);
    expect(result.response.headers.get("Cache-Control")).toBe("no-store");
    expect(result.response.headers.get("X-API-Version")).toBe("1");
    const text = await result.response.text();
    expect(text).not.toContain(rawKey);
    expect(JSON.parse(text)).toEqual({
      success: false,
      apiVersion: 1,
      error: "API key authentication is unavailable.",
    });
  });

  it("returns a generic 401 for malformed credentials without touching the database", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@127.0.0.1:1/unreachable";

    const result = await authorizeApi(
      makeRequest({ "x-api-key": "not-a-valid-key" }),
      "test",
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.response.status).toBe(401);
    expect(result.response.headers.get("WWW-Authenticate")).toBe(
      'Bearer realm="api"',
    );
    expect(result.response.headers.get("Cache-Control")).toBe("no-store");
    expect(result.response.headers.get("X-API-Version")).toBe("1");
    const body = await result.response.json();
    expect(body).toEqual({
      success: false,
      apiVersion: 1,
      error: "Invalid API key.",
    });
  });
});
