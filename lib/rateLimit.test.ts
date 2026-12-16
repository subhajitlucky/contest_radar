import type { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { clientKey } from "./rateLimit";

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
