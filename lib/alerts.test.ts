import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CANONICAL_SITE_URL,
  appUrl,
  buildAlertConfirmationEmail,
  isValidEmail,
  normalizeLeadMinutes,
  normalizePlatforms,
  siteUrl,
} from "./alerts";

describe("alert input normalization", () => {
  it("validates emails", () => {
    expect(isValidEmail("dev@example.com")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
  });

  it("filters unknown platforms", () => {
    expect(normalizePlatforms(["codeforces", "nope", "leetcode"])).toEqual([
      "codeforces",
      "leetcode",
    ]);
    expect(normalizePlatforms("codeforces")).toEqual([]);
  });

  it("rejects prototype-chain keys", () => {
    expect(
      normalizePlatforms([
        "constructor",
        "toString",
        "hasOwnProperty",
        "__proto__",
        "codeforces",
      ]),
    ).toEqual(["codeforces"]);
  });

  it("clamps lead time", () => {
    expect(normalizeLeadMinutes(1)).toBe(5);
    expect(normalizeLeadMinutes(60)).toBe(60);
    expect(normalizeLeadMinutes(5000)).toBe(1440);
    expect(normalizeLeadMinutes("nope")).toBe(60);
  });
});

describe("canonical site URL helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ignores the request URL and falls back to the canonical origin", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

    expect(siteUrl("https://evil.example/api/alerts/subscribe")).toBe(
      CANONICAL_SITE_URL,
    );
    expect(siteUrl("http://attacker.invalid:8080/")).toBe(CANONICAL_SITE_URL);
    expect(siteUrl()).toBe(CANONICAL_SITE_URL);
  });

  it("prefers the configured site URL and strips trailing slashes", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://alerts.example.com///");

    expect(siteUrl("https://evil.example/anything")).toBe(
      "https://alerts.example.com",
    );
  });

  it("ignores malformed configured site URLs", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a url");

    expect(siteUrl("https://evil.example")).toBe(CANONICAL_SITE_URL);
  });

  it("builds redirect URLs from the canonical origin", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

    expect(appUrl("/alerts?confirmed=1")).toBe(
      `${CANONICAL_SITE_URL}/alerts?confirmed=1`,
    );
    expect(appUrl("//evil.example/path")).toBe(
      `${CANONICAL_SITE_URL}/evil.example/path`,
    );
  });

  it("describes updated preferences in confirmation emails for confirmed rows", () => {
    const updated = buildAlertConfirmationEmail({
      confirmed: true,
      confirmUrl: `${CANONICAL_SITE_URL}/api/alerts/confirm?token=t`,
      platforms: ["codeforces", "leetcode"],
      leadMinutes: 30,
    });

    expect(updated.subject).toContain("updated");
    expect(updated.text).toContain("current alert settings stay active");
    expect(updated.text).toContain("codeforces, leetcode");
    expect(updated.text).toContain("30 minutes");

    const fresh = buildAlertConfirmationEmail({
      confirmed: false,
      confirmUrl: `${CANONICAL_SITE_URL}/api/alerts/confirm?token=t`,
      platforms: [],
      leadMinutes: 60,
    });

    expect(fresh.subject).toBe("Confirm your ContestRadar alerts");
    expect(fresh.text).toContain("all platforms");
    expect(fresh.text).not.toContain("Per-platform lead times");
    expect(fresh.text).not.toContain("Extra reminders");
    expect(fresh.text).not.toContain("Weekly email digest");
  });

  it("describes convenience preferences in confirmation emails only when configured", () => {
    const message = buildAlertConfirmationEmail({
      confirmed: true,
      confirmUrl: `${CANONICAL_SITE_URL}/api/alerts/confirm?token=t`,
      platforms: ["codeforces"],
      leadMinutes: 60,
      platformLeadMinutes: { codeforces: 120 },
      reminderOffsetsMinutes: [15, 5],
      digestEnabled: true,
    });

    expect(message.text).toContain("Per-platform lead times: Codeforces 120 minutes");
    expect(message.text).toContain("Extra reminders: 15, 5 minutes before start");
    expect(message.text).toContain("Weekly email digest: enabled");
  });
});
