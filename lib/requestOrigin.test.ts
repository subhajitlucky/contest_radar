import { describe, expect, it } from "vitest";
import { isSameOrigin, resolveRequestOrigin } from "./requestOrigin";

describe("isSameOrigin", () => {
  const url = "https://contestradar.vercel.app/api/auth/request";

  it("accepts a same-origin browser request", () => {
    expect(isSameOrigin(url, "https://contestradar.vercel.app", "same-origin")).toBe(true);
  });

  it("accepts non-browser clients without origin headers", () => {
    expect(isSameOrigin(url, null, null)).toBe(true);
  });

  it("rejects a cross-origin request", () => {
    expect(isSameOrigin(url, "https://evil.example", "cross-site")).toBe(false);
  });

  it("rejects a cross-site fetch even without an origin header", () => {
    expect(isSameOrigin(url, null, "cross-site")).toBe(false);
  });

  it("accepts direct navigation form posts", () => {
    expect(isSameOrigin(url, null, "none")).toBe(true);
  });

  it("accepts the host-header origin when request.url is normalized to localhost", () => {
    expect(
      isSameOrigin(
        "http://localhost:3100/api/auth/logout",
        "http://127.0.0.1:3100",
        "same-origin",
        "http://127.0.0.1:3100",
      ),
    ).toBe(true);
    expect(
      isSameOrigin(
        "http://localhost:3100/api/auth/logout",
        "http://evil.example",
        "same-origin",
        "http://127.0.0.1:3100",
      ),
    ).toBe(false);
  });
});

describe("resolveRequestOrigin", () => {
  it("prefers forwarded host and proto headers", () => {
    expect(
      resolveRequestOrigin({
        requestUrl: "http://localhost:3000/api/auth/logout",
        host: "internal:3000",
        forwardedHost: "contestradar.vercel.app, proxy.internal",
        forwardedProto: "https,http",
      }),
    ).toBe("https://contestradar.vercel.app");
  });

  it("uses the host header and falls back to the request URL protocol", () => {
    expect(
      resolveRequestOrigin({
        requestUrl: "http://localhost:3100/api/auth/logout",
        host: "127.0.0.1:3100",
      }),
    ).toBe("http://127.0.0.1:3100");
    expect(
      resolveRequestOrigin({
        requestUrl: "https://contestradar.vercel.app/",
        host: "contestradar.vercel.app",
      }),
    ).toBe("https://contestradar.vercel.app");
  });

  it("falls back to the request URL when host headers are missing or malformed", () => {
    expect(
      resolveRequestOrigin({ requestUrl: "https://contestradar.vercel.app/api/x" }),
    ).toBe("https://contestradar.vercel.app");
    expect(
      resolveRequestOrigin({
        requestUrl: "https://contestradar.vercel.app/api/x",
        host: "not a host",
      }),
    ).toBe("https://contestradar.vercel.app");
  });
});
