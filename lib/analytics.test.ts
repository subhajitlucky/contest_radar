import { describe, expect, it } from "vitest";
import {
  deviceClassFromUserAgent,
  normalizeAnalyticsSessionId,
  normalizeCountryHeader,
  parseReferrerHost,
  sanitizeAnalyticsPath,
  validateAnalyticsCollectInput,
} from "./analytics";

describe("privacy-friendly analytics helpers", () => {
  it("sanitizes sensitive dynamic path segments into patterns", () => {
    expect(sanitizeAnalyticsPath("/passport/super-secret-token?x=1")).toBe("/passport/[token]");
    expect(sanitizeAnalyticsPath("/verify/request/abcdefghijklmnop1234")).toBe(
      "/verify/request/[token]"
    );
    expect(sanitizeAnalyticsPath("/verify/00000000-0000-4000-8000-000000000000#top")).toBe(
      "/verify/[id]"
    );
    expect(sanitizeAnalyticsPath("/agent-arena/agents/my-bot-a1b2c3")).toBe(
      "/agent-arena/agents/[handle]"
    );
    expect(sanitizeAnalyticsPath("/arena/daily-2026-12-22")).toBe("/arena/[slug]");
    expect(sanitizeAnalyticsPath("/arena/problems/code-two-sum")).toBe(
      "/arena/problems/[id]"
    );
    expect(sanitizeAnalyticsPath("/contests/codeforces/1234?tab=1")).toBe(
      "/contests/[platform]/[id]"
    );
    expect(sanitizeAnalyticsPath("/guide")).toBe("/guide");
    expect(sanitizeAnalyticsPath("/")).toBe("/");
    expect(sanitizeAnalyticsPath("https://evil.test/verify/token")).toBeNull();
    expect(sanitizeAnalyticsPath("//evil.test/x")).toBe("/evil.test/x");
    expect(sanitizeAnalyticsPath("/x".repeat(300))).toBeNull();
    expect(sanitizeAnalyticsPath("/bad\\path")).toBeNull();
  });

  it("extracts safe referrer hosts and ignores self/local hosts", () => {
    expect(parseReferrerHost("https://news.ycombinator.com/item?id=1")).toBe(
      "news.ycombinator.com"
    );
    expect(parseReferrerHost("http://example.com/path")).toBe("example.com");
    expect(parseReferrerHost("https://contestradar.vercel.app/arena")).toBeNull();
    expect(parseReferrerHost("http://localhost:3000/")).toBeNull();
    expect(parseReferrerHost("javascript:alert(1)")).toBeNull();
    expect(parseReferrerHost("not a url")).toBeNull();
    expect(parseReferrerHost(null)).toBeNull();
  });

  it("classifies devices and bots without storing raw user agents", () => {
    expect(deviceClassFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile")).toBe("mobile");
    expect(deviceClassFromUserAgent("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("tablet");
    expect(deviceClassFromUserAgent("Mozilla/5.0 (X11; Linux x86_64) Chrome/120")).toBe("desktop");
    expect(deviceClassFromUserAgent("Googlebot/2.1 (+http://www.google.com/bot.html)")).toBe("bot");
    expect(deviceClassFromUserAgent(undefined)).toBe("unknown");
  });

  it("validates collect payloads, session ids, and country headers", () => {
    const result = validateAnalyticsCollectInput({
      path: "/verify/request/secret-token-123456",
      sessionId: "session_1234567890",
      referrer: "https://example.com/post",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        eventType: "page_view",
        path: "/verify/request/[token]",
        sessionId: "session_1234567890",
        referrer: "https://example.com/post",
      },
    });
    expect(validateAnalyticsCollectInput({ path: "relative" }).ok).toBe(false);
    expect(validateAnalyticsCollectInput({ path: "/x", eventType: "click" }).ok).toBe(false);
    expect(normalizeAnalyticsSessionId("short")).toBeNull();
    expect(normalizeAnalyticsSessionId("valid_session_1234")).toBe("valid_session_1234");
    expect(normalizeCountryHeader("in")).toBe("IN");
    expect(normalizeCountryHeader("IND")).toBeNull();
    expect(normalizeCountryHeader(null)).toBeNull();
  });
});
