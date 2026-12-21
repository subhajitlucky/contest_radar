import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkRateLimit,
  cleanupRateLimits,
  clientKey,
  rateLimit,
  resetRateLimit,
} from "./rateLimit";

function request(headers: Record<string, string>): NextRequest {
  return { headers: new Headers(headers) } as NextRequest;
}

describe("clientKey", () => {
  it("prefers x-real-ip over forwarded-for", () => {
    expect(
      clientKey(
        request({
          "x-real-ip": "9.9.9.9",
          "x-forwarded-for": "1.2.3.4, 5.6.7.8",
        }),
      ),
    ).toBe("9.9.9.9");
  });

  it("uses the right-most forwarded address to avoid spoofed prefixes", () => {
    expect(clientKey(request({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("5.6.7.8");
  });

  it("normalizes quoted, bracketed, and port-bearing values", () => {
    expect(clientKey(request({ "x-real-ip": '"203.0.113.7"' }))).toBe("203.0.113.7");
    expect(clientKey(request({ "x-forwarded-for": "[2001:db8::1]:443" }))).toBe(
      "2001:db8::1",
    );
    expect(clientKey(request({ "x-forwarded-for": "198.51.100.4:8080" }))).toBe(
      "198.51.100.4",
    );
  });

  it("ignores malformed forwarded entries instead of trusting the left side", () => {
    expect(clientKey(request({ "x-forwarded-for": "1.2.3.4, not-an-ip" }))).toBe("unknown");
  });

  it("falls back to x-real-ip", () => {
    expect(clientKey(request({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
  });

  it("uses a deterministic header fingerprint when no IP is available", () => {
    const first = clientKey(request({ "user-agent": "Browser/1.0" }));
    const second = clientKey(request({ "user-agent": "Browser/1.0" }));

    expect(first).toBe(second);
    expect(first).not.toBe("unknown");
    expect(first.startsWith("fingerprint:")).toBe(true);
  });

  it("uses a shared bucket when no headers are available", () => {
    expect(clientKey(request({}))).toBe("unknown");
  });
});

describe("rateLimit in-memory fallback", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  let counter = 0;

  function uniqueKey(prefix: string): string {
    counter += 1;
    return `${prefix}-${Date.now()}-${counter}`;
  }

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("allows requests up to the limit and rejects the next one with a fixed window", async () => {
    const scope = uniqueKey("memory-limit");
    const identifier = "203.0.113.10";

    const first = await rateLimit(scope, identifier, 3, 60);
    expect(first.ok).toBe(true);
    expect(first.limit).toBe(3);
    expect(first.remaining).toBe(2);
    expect(first.resetAt).toBeInstanceOf(Date);
    expect(first.resetAt.getTime()).toBeGreaterThan(Date.now());

    const second = await rateLimit(scope, identifier, 3, 60);
    expect(second.ok).toBe(true);
    expect(second.remaining).toBe(1);
    expect(second.resetAt.getTime()).toBe(first.resetAt.getTime());

    const third = await rateLimit(scope, identifier, 3, 60);
    expect(third.ok).toBe(true);
    expect(third.remaining).toBe(0);
    expect(third.resetAt.getTime()).toBe(first.resetAt.getTime());

    const fourth = await rateLimit(scope, identifier, 3, 60);
    expect(fourth.ok).toBe(false);
    expect(fourth.limit).toBe(3);
    expect(fourth.remaining).toBe(0);
    expect(fourth.resetAt.getTime()).toBe(first.resetAt.getTime());
  });

  it("keeps buckets isolated by scope and identifier", async () => {
    const scopeA = uniqueKey("memory-scope-a");
    const scopeB = uniqueKey("memory-scope-b");
    const identifier = "198.51.100.20";

    expect((await rateLimit(scopeA, identifier, 1, 60)).ok).toBe(true);
    expect((await rateLimit(scopeA, identifier, 1, 60)).ok).toBe(false);
    expect((await rateLimit(scopeB, identifier, 1, 60)).ok).toBe(true);
    expect((await rateLimit(scopeA, `${identifier}-other`, 1, 60)).ok).toBe(true);
  });

  it("starts a fresh window after resetAt", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const scope = uniqueKey("memory-reset");
    const identifier = "192.0.2.30";

    const first = await rateLimit(scope, identifier, 2, 60);
    expect(first.ok).toBe(true);
    expect(first.resetAt.getTime()).toBe(Date.parse("2026-01-01T00:01:00.000Z"));

    expect((await rateLimit(scope, identifier, 2, 60)).ok).toBe(true);
    const blocked = await rateLimit(scope, identifier, 2, 60);
    expect(blocked.ok).toBe(false);
    expect(blocked.remaining).toBe(0);

    vi.advanceTimersByTime(59_999);
    const stillBlocked = await rateLimit(scope, identifier, 2, 60);
    expect(stillBlocked.ok).toBe(false);
    expect(stillBlocked.resetAt.getTime()).toBe(first.resetAt.getTime());

    vi.advanceTimersByTime(1);
    const afterReset = await rateLimit(scope, identifier, 2, 60);
    expect(afterReset.ok).toBe(true);
    expect(afterReset.remaining).toBe(1);
    expect(afterReset.resetAt.getTime()).toBe(Date.parse("2026-01-01T00:02:00.000Z"));
  });

  it("checks and resets failed-attempt counters without incrementing", async () => {
    const scope = uniqueKey("memory-check");
    const identifier = "192.0.2.40";
    expect((await checkRateLimit(scope, identifier, 2, 60)).ok).toBe(true);
    expect((await rateLimit(scope, identifier, 2, 60)).ok).toBe(true);
    expect((await rateLimit(scope, identifier, 2, 60)).ok).toBe(true);
    const blocked = await checkRateLimit(scope, identifier, 2, 60);
    expect(blocked.ok).toBe(false);
    expect(blocked.remaining).toBe(0);
    await resetRateLimit(scope, identifier);
    const afterReset = await checkRateLimit(scope, identifier, 2, 60);
    expect(afterReset.ok).toBe(true);
    expect(afterReset.remaining).toBe(2);
  });

  it("treats cleanup as a no-op without a database", async () => {
    await expect(cleanupRateLimits()).resolves.toBeUndefined();
  });
});
