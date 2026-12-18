import { describe, expect, it } from "vitest";
import {
  hashPassword,
  normalizeAuthEmail,
  validateNewPassword,
  verifyPassword,
} from "./passwordAuth";

describe("password auth helpers", () => {
  it("normalizes and validates email addresses", () => {
    expect(normalizeAuthEmail("  Alice@Example.COM ")).toEqual({
      ok: true,
      value: "alice@example.com",
    });
    expect(normalizeAuthEmail("not-an-email").ok).toBe(false);
    expect(normalizeAuthEmail("").ok).toBe(false);
    expect(normalizeAuthEmail(undefined).ok).toBe(false);
    expect(normalizeAuthEmail(`${"a".repeat(250)}@example.com`).ok).toBe(false);
  });

  it("validates new passwords", () => {
    expect(validateNewPassword("correct horse battery")).toEqual({
      ok: true,
      value: "correct horse battery",
    });
    expect(validateNewPassword("short").ok).toBe(false);
    expect(validateNewPassword("        ").ok).toBe(false);
    expect(validateNewPassword("x".repeat(201)).ok).toBe(false);
    expect(validateNewPassword(null).ok).toBe(false);
  });

  it("hashes and verifies passwords with scrypt", async () => {
    const first = await hashPassword("s3cret-passphrase");
    const second = await hashPassword("s3cret-passphrase");
    expect(first).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(second).not.toBe(first);
    await expect(verifyPassword("s3cret-passphrase", first)).resolves.toBe(true);
    await expect(verifyPassword("s3cret-passphrase", second)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", first)).resolves.toBe(false);
  });

  it("rejects missing, malformed, or out-of-range hashes", async () => {
    await expect(verifyPassword("anything", null)).resolves.toBe(false);
    await expect(verifyPassword("anything", "plain-text")).resolves.toBe(false);
    await expect(verifyPassword("anything", "scrypt$16384$8$1$bad")).resolves.toBe(false);
    await expect(
      verifyPassword("anything", "scrypt$99999999$8$1$c2FsdA$aGFzaA"),
    ).resolves.toBe(false);
  });
});
