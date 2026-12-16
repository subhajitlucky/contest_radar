import { describe, expect, it } from "vitest";
import { resolveDatabaseSsl } from "./db";

describe("resolveDatabaseSsl", () => {
  it("verifies certificates by default", () => {
    expect(resolveDatabaseSsl({})).toEqual({ rejectUnauthorized: true });
    expect(resolveDatabaseSsl({ DATABASE_SSL: "require" })).toEqual({
      rejectUnauthorized: true,
    });
  });

  it("disables SSL only when explicitly requested", () => {
    expect(resolveDatabaseSsl({ DATABASE_SSL: "disable" })).toBe(false);
  });

  it("supports an optional CA without weakening verification", () => {
    expect(
      resolveDatabaseSsl({ DATABASE_SSL_CA: "-----BEGIN CERT-----\\nabc\\n-----END CERT-----" }),
    ).toEqual({
      rejectUnauthorized: true,
      ca: "-----BEGIN CERT-----\nabc\n-----END CERT-----",
    });
  });
});
