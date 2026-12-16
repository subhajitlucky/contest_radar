import { describe, expect, it } from "vitest";
import { cleanupExpiredAuthData } from "./hygiene";

describe("cleanupExpiredAuthData", () => {
  it("is a no-op without a configured database", async () => {
    const previous = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      await expect(cleanupExpiredAuthData()).resolves.toEqual({
        sessions: 0,
        loginTokens: 0,
      });
    } finally {
      if (previous === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = previous;
      }
    }
  });
});
