import { describe, expect, it } from "vitest";
import {
  PAUSE_MAX_MS,
  PAUSE_MIN_MS,
  maskAlertDestination,
  maskPushEndpoint,
  normalizePauseUntil,
  sanitizeDeliveryError,
} from "./alerts";

describe("delivery event helpers", () => {
  it("sanitizes and redacts secrets from error messages", () => {
    const sanitized = sanitizeDeliveryError(
      new Error(
        "  Resend   failed\nbot123456:ABC_def-ghi /api/webhooks/987/secret_token Bearer secret123 ?token=abc&key=def "
      )
    );

    expect(sanitized).toBe(
      "Resend failed bot[redacted] /api/webhooks/[redacted] Bearer [redacted] ?token=[redacted]&key=[redacted]"
    );
    expect(sanitized).not.toContain("ABC_def-ghi");
    expect(sanitized).not.toContain("secret_token");
    expect(sanitized).not.toContain("secret123");
    expect(sanitized).not.toContain("abc");
  });

  it("bounds error message length", () => {
    const sanitized = sanitizeDeliveryError("x".repeat(100), 20);
    expect(sanitized.length).toBeLessThanOrEqual(20);
    expect(sanitized.endsWith("…")).toBe(true);
  });

  it("falls back for missing errors and accepts message objects", () => {
    expect(sanitizeDeliveryError(undefined)).toBe("Delivery failed");
    expect(sanitizeDeliveryError({ message: "provider down" })).toBe("provider down");
  });

  it("masks alert destinations without exposing raw addresses or webhooks", () => {
    expect(maskAlertDestination("email", "alice@example.com")).toBe(
      "al***@example.com"
    );
    expect(maskAlertDestination("email", "not-an-email")).toBe("Saved destination");
    expect(
      maskAlertDestination("discord", "https://discord.com/api/webhooks/1/token")
    ).toBe("Discord webhook");
    expect(maskAlertDestination("telegram", "123456")).toBe("Telegram chat");
  });

  it("masks push endpoints to the hostname only", () => {
    const masked = maskPushEndpoint(
      "https://fcm.googleapis.com/fcm/send/secret-endpoint-token"
    );
    expect(masked).toBe("Browser push (fcm.googleapis.com)");
    expect(masked).not.toContain("secret-endpoint-token");
    expect(maskPushEndpoint("not a url")).toBe("Browser push");
    expect(maskPushEndpoint("http://fcm.googleapis.com/fcm/send/x")).toBe(
      "Browser push"
    );
  });
});

describe("pause window validation", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");

  it("treats null or undefined as resume", () => {
    expect(normalizePauseUntil(null, now)).toEqual({
      ok: true,
      pausedUntil: null,
    });
    expect(normalizePauseUntil(undefined, now)).toEqual({
      ok: true,
      pausedUntil: null,
    });
  });

  it("rejects invalid and out-of-range pause times", () => {
    expect(normalizePauseUntil("not-a-date", now).ok).toBe(false);
    expect(normalizePauseUntil("", now).ok).toBe(false);
    expect(normalizePauseUntil(new Date(now + PAUSE_MIN_MS - 1).toISOString(), now).ok).toBe(
      false
    );
    expect(normalizePauseUntil(new Date(now + PAUSE_MAX_MS + 1).toISOString(), now).ok).toBe(
      false
    );
  });

  it("accepts pauses between 1 hour and 30 days", () => {
    const minimum = normalizePauseUntil(
      new Date(now + PAUSE_MIN_MS).toISOString(),
      now
    );
    expect(minimum.ok).toBe(true);
    if (minimum.ok) {
      expect(minimum.pausedUntil?.toISOString()).toBe(
        new Date(now + PAUSE_MIN_MS).toISOString()
      );
    }

    const maximum = normalizePauseUntil(
      new Date(now + PAUSE_MAX_MS).toISOString(),
      now
    );
    expect(maximum.ok).toBe(true);
    if (maximum.ok) {
      expect(maximum.pausedUntil?.toISOString()).toBe(
        new Date(now + PAUSE_MAX_MS).toISOString()
      );
    }

    const day = normalizePauseUntil(
      new Date(now + 24 * 60 * 60 * 1000).toISOString(),
      now
    );
    expect(day.ok).toBe(true);
    if (day.ok) {
      expect(day.pausedUntil?.toISOString()).toBe(
        new Date(now + 24 * 60 * 60 * 1000).toISOString()
      );
    }
  });
});
