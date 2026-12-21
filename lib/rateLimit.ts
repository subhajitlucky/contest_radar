import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "./db";

export type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
};

const MEMORY_MAX_KEYS = 10_000;
const MEMORY_SWEEP_INTERVAL_MS = 60_000;

type MemoryRateLimitEntry = {
  count: number;
  resetAt: number;
};

const memoryLimits = new Map<string, MemoryRateLimitEntry>();
let lastMemorySweep = 0;

function pruneMemoryLimits(now: number, force = false): void {
  if (!force && now - lastMemorySweep < MEMORY_SWEEP_INTERVAL_MS) return;
  lastMemorySweep = now;

  for (const [key, entry] of memoryLimits) {
    if (entry.resetAt <= now) memoryLimits.delete(key);
  }
}

function memoryRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
): RateLimitResult {
  const now = Date.now();
  const key = `${scope}:${identifier}`;

  pruneMemoryLimits(now);
  let entry = memoryLimits.get(key);

  if (!entry || entry.resetAt <= now) {
    const isNewKey = !memoryLimits.has(key);
    if (isNewKey && memoryLimits.size >= MEMORY_MAX_KEYS) {
      pruneMemoryLimits(now, true);
      while (memoryLimits.size >= MEMORY_MAX_KEYS) {
        const oldestKey = memoryLimits.keys().next().value;
        if (oldestKey === undefined) break;
        memoryLimits.delete(oldestKey);
      }
    }

    if (!isNewKey) memoryLimits.delete(key);
    entry = {
      count: 1,
      resetAt: now + Math.max(1, Math.floor(windowSeconds * 1000)),
    };
    memoryLimits.set(key, entry);
  } else {
    entry.count += 1;
  }

  return {
    ok: entry.count <= limit,
    limit,
    remaining: Math.max(0, limit - entry.count),
    resetAt: new Date(entry.resetAt),
  };
}

function normalizeIp(raw: string | null): string | null {
  if (!raw) return null;

  let value = raw.trim();
  if (!value) return null;
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end === -1) return null;
    const host = value.slice(1, end);
    const rest = value.slice(end + 1);
    if (rest && !/^:\d{1,5}$/.test(rest)) return null;
    value = host;
  } else if (value.split(":").length === 2) {
    const [host, port] = value.split(":");
    if (host && port && /^\d{1,5}$/.test(port) && isIP(host) === 4) {
      value = host;
    }
  }

  if (isIP(value) === 0) return null;
  return value.toLowerCase();
}

function forwardedClientIp(header: string | null): string | null {
  if (!header) return null;

  // Trust only the right-most X-Forwarded-For entry: the trusted edge proxy
  // appends the address it observed. Left-hand entries are client-controlled.
  const entries = header.split(",");
  return normalizeIp(entries[entries.length - 1] ?? "");
}

function fallbackFingerprint(headers: Headers): string | null {
  const parts = [
    headers.get("user-agent"),
    headers.get("accept-language"),
    headers.get("accept-encoding"),
    headers.get("accept"),
    headers.get("sec-ch-ua"),
    headers.get("sec-ch-ua-platform"),
  ].map((value) => value?.trim() ?? "");

  if (parts.every((value) => !value)) return null;

  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 24);
}

export function clientKey(request: NextRequest): string {
  // Prefer the platform-trusted single-client header. Only fall back to the
  // right-most X-Forwarded-For entry when x-real-ip is missing or malformed.
  const realIp = normalizeIp(request.headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwardedIp = forwardedClientIp(request.headers.get("x-forwarded-for"));
  if (forwardedIp) return forwardedIp;

  // Without IP headers, use a deterministic request-header fingerprint instead
  // of pooling every client into one shared bucket.
  const fingerprint = fallbackFingerprint(request.headers);
  if (fingerprint) return `fingerprint:${fingerprint}`;

  return "unknown";
}

function memoryRateLimitStatus(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
): RateLimitResult {
  const now = Date.now();
  const key = `${scope}:${identifier}`;

  pruneMemoryLimits(now);
  const entry = memoryLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    return {
      ok: true,
      limit,
      remaining: limit,
      resetAt: new Date(now + Math.max(1, Math.floor(windowSeconds * 1000))),
    };
  }

  return {
    ok: entry.count < limit,
    limit,
    remaining: Math.max(0, limit - entry.count),
    resetAt: new Date(entry.resetAt),
  };
}

export async function checkRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  if (!isDatabaseConfigured()) {
    return memoryRateLimitStatus(scope, identifier, limit, windowSeconds);
  }

  const key = `${scope}:${identifier}`;
  const result = await getPool().query<{ count: number; reset_at: Date }>(
    "SELECT count, reset_at FROM rate_limits WHERE key = $1",
    [key],
  );
  const row = result.rows[0];
  const now = Date.now();
  if (!row || new Date(row.reset_at).getTime() <= now) {
    return {
      ok: true,
      limit,
      remaining: limit,
      resetAt: new Date(now + Math.max(1, Math.floor(windowSeconds * 1000))),
    };
  }

  const count = Number(row.count) || 0;
  return {
    ok: count < limit,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt: new Date(row.reset_at),
  };
}

export async function resetRateLimit(
  scope: string,
  identifier: string,
): Promise<void> {
  const key = `${scope}:${identifier}`;
  memoryLimits.delete(key);
  if (!isDatabaseConfigured()) return;
  await getPool().query("DELETE FROM rate_limits WHERE key = $1", [key]);
}

export async function rateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  if (!isDatabaseConfigured()) {
    return memoryRateLimit(scope, identifier, limit, windowSeconds);
  }

  const key = `${scope}:${identifier}`;
  const result = await getPool().query<{ count: number; reset_at: Date }>(
    `INSERT INTO rate_limits (key, count, reset_at, updated_at)
     VALUES ($1, 1, NOW() + make_interval(secs => $2::int), NOW())
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.reset_at <= NOW() THEN 1 ELSE rate_limits.count + 1 END,
       reset_at = CASE
         WHEN rate_limits.reset_at <= NOW() THEN NOW() + make_interval(secs => $2::int)
         ELSE rate_limits.reset_at
       END,
       updated_at = NOW()
     RETURNING count, reset_at`,
    [key, windowSeconds],
  );

  const row = result.rows[0];
  return {
    ok: row.count <= limit,
    limit,
    remaining: Math.max(0, limit - row.count),
    resetAt: new Date(row.reset_at),
  };
}

export function rateLimitResponse(result: RateLimitResult) {
  const retryAfter = Math.max(
    1,
    Math.ceil((result.resetAt.getTime() - Date.now()) / 1000),
  );

  return NextResponse.json(
    { ok: false, error: "Too many requests. Try again later." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfter),
      },
    },
  );
}

export async function cleanupRateLimits(): Promise<void> {
  // In-memory entries are swept opportunistically by memoryRateLimit.
  if (!isDatabaseConfigured()) return;
  await getPool().query(
    "DELETE FROM rate_limits WHERE reset_at < NOW() - INTERVAL '1 day'",
  );
}
