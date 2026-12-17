import { describe, expect, it, vi } from "vitest";
import type { DnsLookupAll } from "./pushEndpoint";
import {
  WEBHOOK_EVENTS,
  WEBHOOK_SECRET_PREFIX,
  buildWebhookPayload,
  generateWebhookSecret,
  isWebhookEvent,
  maskWebhookSecret,
  normalizeWebhookEvents,
  sanitizeWebhookError,
  serializeWebhook,
  signWebhookPayload,
  validateWebhookDescription,
  validateWebhookUrl,
  validateWebhookUrlAsync,
  webhookEventForChangeType,
  webhookSignatureHeader,
} from "./webhooks";

describe("webhook event validation", () => {
  it("recognizes supported events", () => {
    for (const event of WEBHOOK_EVENTS) {
      expect(isWebhookEvent(event)).toBe(true);
    }
    expect(isWebhookEvent("contest.deleted")).toBe(false);
    expect(isWebhookEvent(null)).toBe(false);
    expect(isWebhookEvent(42)).toBe(false);
  });

  it("defaults omitted events to all supported events", () => {
    expect(normalizeWebhookEvents(undefined)).toEqual({
      ok: true,
      value: ["contest.added", "contest.updated", "contest.removed"],
    });
  });

  it("dedupes and orders selected events canonically", () => {
    expect(
      normalizeWebhookEvents(["contest.removed", "contest.added", "contest.removed"]),
    ).toEqual({
      ok: true,
      value: ["contest.added", "contest.removed"],
    });
    expect(normalizeWebhookEvents(["contest.updated"])).toEqual({
      ok: true,
      value: ["contest.updated"],
    });
  });

  it("rejects empty, non-array, null, and unknown event selections", () => {
    expect(normalizeWebhookEvents([])).toMatchObject({ ok: false });
    expect(normalizeWebhookEvents("contest.added")).toMatchObject({ ok: false });
    expect(normalizeWebhookEvents(null)).toMatchObject({ ok: false });
    const unknown = normalizeWebhookEvents(["contest.added", "contest.deleted"]);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error).toContain("contest.added");
    }
  });
});

describe("webhook description validation", () => {
  it("treats omitted or blank descriptions as null and trims text", () => {
    expect(validateWebhookDescription(undefined)).toEqual({ ok: true, value: null });
    expect(validateWebhookDescription(null)).toEqual({ ok: true, value: null });
    expect(validateWebhookDescription("   ")).toEqual({ ok: true, value: null });
    expect(validateWebhookDescription("  CI alerts  ")).toEqual({
      ok: true,
      value: "CI alerts",
    });
    expect(validateWebhookDescription("x".repeat(80))).toEqual({
      ok: true,
      value: "x".repeat(80),
    });
  });

  it("rejects oversized and non-string descriptions", () => {
    expect(validateWebhookDescription("x".repeat(81))).toMatchObject({ ok: false });
    expect(validateWebhookDescription(42)).toMatchObject({ ok: false });
  });
});

describe("webhook URL validation", () => {
  it("accepts HTTPS URLs on public hosts", () => {
    expect(validateWebhookUrl("https://example.com/hooks/contests")).toEqual({
      ok: true,
      value: "https://example.com/hooks/contests",
    });
    expect(
      validateWebhookUrl("  https://hooks.zapier.com/hooks/catch/123?token=abc  "),
    ).toEqual({
      ok: true,
      value: "https://hooks.zapier.com/hooks/catch/123?token=abc",
    });
    expect(validateWebhookUrl("https://93.184.216.34/hook")).toEqual({
      ok: true,
      value: "https://93.184.216.34/hook",
    });
  });

  it("rejects non-HTTPS, malformed, credentialed, and oversized URLs", () => {
    expect(validateWebhookUrl(undefined)).toMatchObject({ ok: false });
    expect(validateWebhookUrl(42)).toMatchObject({ ok: false });
    expect(validateWebhookUrl("")).toMatchObject({ ok: false });
    expect(validateWebhookUrl("   ")).toMatchObject({ ok: false });
    expect(validateWebhookUrl("not a url")).toMatchObject({ ok: false });
    expect(validateWebhookUrl("ftp://example.com/hook")).toMatchObject({ ok: false });
    const http = validateWebhookUrl("http://example.com/hook");
    expect(http).toMatchObject({ ok: false });
    if (!http.ok) expect(http.error).toContain("HTTPS");
    const credentials = validateWebhookUrl("https://user:pass@example.com/hook");
    expect(credentials).toMatchObject({ ok: false });
    if (!credentials.ok) expect(credentials.error).toContain("credentials");
    expect(
      validateWebhookUrl(`https://example.com/${"a".repeat(2048)}`),
    ).toMatchObject({ ok: false });
  });

  it("blocks localhost, single-label hosts, private IPs, and reserved hosts", () => {
    for (const blocked of [
      "https://localhost/hook",
      "https://api.localhost/hook",
      "https://internal/hook",
      "https://service.local/hook",
      "https://127.0.0.1/hook",
      "https://10.0.0.5/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://192.168.1.10/hook",
      "https://[::1]/hook",
      "https://[fc00::1]/hook",
    ]) {
      expect(validateWebhookUrl(blocked)).toMatchObject({ ok: false });
    }
  });

  it("resolves public hosts and rejects private or unresolvable answers", async () => {
    const publicLookup: DnsLookupAll = vi.fn(async () => [
      { address: "93.184.216.34", family: 4 },
    ]);
    await expect(
      validateWebhookUrlAsync("https://example.com/hook", publicLookup),
    ).resolves.toEqual({ ok: true, value: "https://example.com/hook" });
    expect(publicLookup).toHaveBeenCalledWith("example.com");

    const mixedLookup: DnsLookupAll = vi.fn(async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    const mixed = await validateWebhookUrlAsync(
      "https://example.com/hook",
      mixedLookup,
    );
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) expect(mixed.error).toContain("public address");

    const privateLookup: DnsLookupAll = vi.fn(async () => [
      { address: "127.0.0.1", family: 4 },
    ]);
    expect(
      await validateWebhookUrlAsync("https://example.com/hook", privateLookup),
    ).toMatchObject({ ok: false });

    const failingLookup: DnsLookupAll = vi.fn(async () => {
      throw new Error("ENOTFOUND");
    });
    expect(
      await validateWebhookUrlAsync("https://example.com/hook", failingLookup),
    ).toMatchObject({ ok: false });
  });

  it("rejects syntax errors and IP literals without DNS lookups", async () => {
    const lookup: DnsLookupAll = vi.fn(async () => [
      { address: "93.184.216.34", family: 4 },
    ]);

    await expect(
      validateWebhookUrlAsync("http://example.com/hook", lookup),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      validateWebhookUrlAsync("https://localhost/hook", lookup),
    ).resolves.toMatchObject({ ok: false });
    expect(lookup).not.toHaveBeenCalled();

    const publicIpLookup: DnsLookupAll = vi.fn(async () => []);
    await expect(
      validateWebhookUrlAsync("https://93.184.216.34/hook", publicIpLookup),
    ).resolves.toEqual({ ok: true, value: "https://93.184.216.34/hook" });
    expect(publicIpLookup).not.toHaveBeenCalled();
  });
});

describe("webhook secrets and signatures", () => {
  it("generates whsec_ prefixed hex secrets", () => {
    const secrets = new Set(Array.from({ length: 5 }, () => generateWebhookSecret()));
    expect(secrets.size).toBe(5);
    for (const secret of secrets) {
      expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
      expect(secret.startsWith(WEBHOOK_SECRET_PREFIX)).toBe(true);
    }
  });

  it("masks secrets to the prefix and final four characters", () => {
    const secret = generateWebhookSecret();
    const masked = maskWebhookSecret(secret);
    expect(masked).toBe(`whsec_…${secret.slice(-4)}`);
    expect(masked).not.toContain(secret.slice(6, -4));
    expect(maskWebhookSecret("not-a-secret")).toBe("whsec_…");
    expect(maskWebhookSecret("whsec_abcd")).toBe("whsec_…");
  });

  it("signs bodies with HMAC-SHA256 hex", () => {
    expect(
      signWebhookPayload("key", "The quick brown fox jumps over the lazy dog"),
    ).toBe("f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
    expect(webhookSignatureHeader("key", "The quick brown fox jumps over the lazy dog")).toBe(
      "sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
    );

    const secret = generateWebhookSecret();
    const body = '{"event":"contest.added"}';
    const signature = signWebhookPayload(secret, body);
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(signature).toBe(signWebhookPayload(secret, body));
    expect(signature).not.toBe(signWebhookPayload(secret, `${body} `));
    expect(signature).not.toBe(signWebhookPayload(generateWebhookSecret(), body));
  });
});

describe("webhook payloads", () => {
  it("maps snapshot change types to webhook events", () => {
    expect(webhookEventForChangeType("added")).toBe("contest.added");
    expect(webhookEventForChangeType("updated")).toBe("contest.updated");
    expect(webhookEventForChangeType("removed")).toBe("contest.removed");
    expect(webhookEventForChangeType("other")).toBeNull();
    expect(webhookEventForChangeType(null)).toBeNull();
  });

  it("builds the documented payload envelope", () => {
    const payload = buildWebhookPayload(
      "contest.added",
      {
        id: 42,
        platform: "codeforces",
        contestId: "2277",
        snapshotAt: "2026-01-02T03:04:05.000Z",
        previous: null,
        current: { name: "Round 1", startTime: "2026-01-03T10:00:00.000Z" },
      },
      new Date("2026-06-01T00:00:00.000Z"),
    );

    expect(payload).toEqual({
      id: "42",
      event: "contest.added",
      createdAt: "2026-01-02T03:04:05.000Z",
      data: {
        platform: "codeforces",
        contestId: "2277",
        change: {
          previous: null,
          current: { name: "Round 1", startTime: "2026-01-03T10:00:00.000Z" },
        },
      },
    });
  });

  it("falls back to now for missing dates and null for absent change sides", () => {
    const now = new Date("2026-06-01T00:00:00.000Z");
    const payload = buildWebhookPayload(
      "contest.removed",
      {
        id: "9",
        platform: "atcoder",
        contestId: "abc123",
        snapshotAt: "not-a-date",
      },
      now,
    );

    expect(payload.createdAt).toBe(now.toISOString());
    expect(payload.data.change).toEqual({ previous: null, current: null });
  });
});

describe("webhook error sanitization and serialization", () => {
  it("redacts secrets, bearer tokens, and query credentials", () => {
    const sanitized = sanitizeWebhookError(
      new Error(
        "  Delivery failed\nBearer abc123 whsec_deadbeef ?token=secret&key=value&signature=sig  ",
      ),
    );
    expect(sanitized).toBe(
      "Delivery failed Bearer [redacted] whsec_[redacted] ?token=[redacted]&key=[redacted]&signature=[redacted]",
    );
    expect(sanitized).not.toContain("abc123");
    expect(sanitized).not.toContain("deadbeef");
    expect(sanitizeWebhookError({ message: "boom" })).toBe("boom");
    expect(sanitizeWebhookError(undefined)).toBe("Webhook delivery failed");
  });

  it("bounds error messages", () => {
    const sanitized = sanitizeWebhookError("x".repeat(100), 20);
    expect(sanitized.length).toBeLessThanOrEqual(20);
    expect(sanitized.endsWith("…")).toBe(true);
  });

  it("serializes webhooks with masked secrets unless explicitly revealed", () => {
    const secret = generateWebhookSecret();
    const record = {
      id: 7,
      url: "https://example.com/hook",
      secret,
      description: null,
      events: ["contest.updated", "contest.added", "bogus"],
      active: true,
      created_at: "2026-01-02T03:04:05.000Z",
      last_triggered_at: null,
      last_error: null,
    };

    const masked = serializeWebhook(record);
    expect(masked).toEqual({
      id: "7",
      url: "https://example.com/hook",
      description: null,
      events: ["contest.added", "contest.updated"],
      active: true,
      secret_masked: `whsec_…${secret.slice(-4)}`,
      created_at: "2026-01-02T03:04:05.000Z",
      last_triggered_at: null,
      last_error: null,
    });
    expect("secret" in masked).toBe(false);
    expect(JSON.stringify(masked)).not.toContain(secret);

    const revealed = serializeWebhook(record, { includeSecret: true });
    expect(revealed.secret).toBe(secret);
  });
});
