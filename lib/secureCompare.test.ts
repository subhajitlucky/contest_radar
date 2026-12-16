import { describe, expect, it } from "vitest";
import { hasValidBearerToken, secureEquals } from "./secureCompare";

describe("secureEquals", () => {
  it("matches identical strings", () => {
    expect(secureEquals("secret-token", "secret-token")).toBe(true);
  });

  it("rejects different strings of the same length", () => {
    expect(secureEquals("secret-token", "secret-tokeN")).toBe(false);
  });

  it("rejects different lengths without throwing", () => {
    expect(secureEquals("short", "much-longer-secret")).toBe(false);
  });
});

describe("hasValidBearerToken", () => {
  it("requires an exact Bearer token", () => {
    expect(hasValidBearerToken("Bearer abc123", "abc123")).toBe(true);
    expect(hasValidBearerToken("Bearer abc124", "abc123")).toBe(false);
    expect(hasValidBearerToken("abc123", "abc123")).toBe(false);
    expect(hasValidBearerToken(null, "abc123")).toBe(false);
  });

  it("rejects when no secret is configured", () => {
    expect(hasValidBearerToken("Bearer ", "")).toBe(false);
  });
});
