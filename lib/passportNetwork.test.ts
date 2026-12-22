import { describe, expect, it } from "vitest";
import {
  buildVerificationBadgeSvg,
  credentialBadgeLabel,
  credentialExpiresAt,
  credentialStatusFor,
  hasOnlyRequestedFields,
  hashVerificationRequestToken,
  isUuid,
  isVerifiableCredentialType,
  validateVerificationRequestInput,
  validateVerificationResponseInput,
  verificationRequestStatus,
} from "./passportNetwork";
import {
  buildArenaResultReceipt,
  buildDailyRadarReceipt,
} from "./passportCredentials";
import {
  buildFullPassport,
  buildSelectivePassport,
  normalizePassportFields,
} from "./passport";

const NOW = Date.parse("2026-12-22T12:00:00.000Z");

describe("passport network validation", () => {
  it("validates verification request input and defaults to 30 days", () => {
    const result = validateVerificationRequestInput(
      {
        verifierName: "  Acme   Hiring  ",
        verifierType: "company",
        note: "  Final round  ",
        requestedFields: ["credentials", "handles", "bogus", "handles"],
      },
      NOW
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.verifierName).toBe("Acme Hiring");
    expect(result.value.note).toBe("Final round");
    expect(result.value.requestedFields).toEqual(["handles", "credentials"]);
    expect(result.value.expiresAt).toBe("2027-01-21T12:00:00.000Z");
    expect(validateVerificationRequestInput({ verifierName: "A", verifierType: "company", requestedFields: ["handles"] }, NOW).ok).toBe(false);
    expect(validateVerificationRequestInput({ verifierName: "Acme", verifierType: "company", requestedFields: [] }, NOW).ok).toBe(false);
    expect(validateVerificationRequestInput({ verifierName: "Acme", verifierType: "company", requestedFields: ["handles"], expiresInDays: 91 }, NOW).ok).toBe(false);
    expect(validateVerificationRequestInput({ verifierName: "Acme", verifierType: "company", requestedFields: ["handles"], expiresInDays: 0 }, NOW).ok).toBe(false);
    expect(validateVerificationRequestInput({ verifierName: "Acme", verifierType: "company", requestedFields: ["handles"], note: "x".repeat(301) }, NOW).ok).toBe(false);
  });

  it("validates verification response tokens, fields, and labels", () => {
    const token = "a".repeat(24);
    const result = validateVerificationResponseInput({
      token,
      fields: ["handles", "achievements", "handles"],
      label: "  For review  ",
    });
    expect(result).toEqual({
      ok: true,
      value: { token, fields: ["handles", "achievements"], label: "For review" },
    });
    expect(validateVerificationResponseInput({ token: "short", fields: ["handles"] }).ok).toBe(false);
    expect(validateVerificationResponseInput({ token, fields: ["bogus"] }).ok).toBe(false);
    expect(validateVerificationResponseInput({ token, fields: [] }).ok).toBe(false);
  });

  it("hashes request tokens and enforces requested-field subsets", () => {
    const hash = hashVerificationRequestToken("request-token");
    expect(hash).toHaveLength(64);
    expect(hash).not.toBe("request-token");
    expect(hashVerificationRequestToken("request-token")).toBe(hash);
    expect(hasOnlyRequestedFields(["handles"], ["handles", "credentials"])).toBe(true);
    expect(hasOnlyRequestedFields(["handles", "integrity"], ["handles"])).toBe(false);
    expect(hasOnlyRequestedFields([], ["handles"])).toBe(false);
    expect(isUuid("00000000-0000-4000-8000-000000000000")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
  });

  it("computes request and credential lifecycle status", () => {
    const active = { expiresAt: "2026-12-23T00:00:00.000Z", revokedAt: null };
    expect(verificationRequestStatus(active, NOW)).toBe("active");
    expect(verificationRequestStatus({ ...active, expiresAt: new Date(NOW).toISOString() }, NOW)).toBe("expired");
    expect(verificationRequestStatus({ ...active, revokedAt: "2026-12-22T00:00:00.000Z" }, NOW)).toBe("revoked");

    expect(credentialStatusFor({ revokedAt: "2026-12-22T00:00:00.000Z", expiresAt: "2026-12-21T00:00:00.000Z" }, false, NOW)).toBe("revoked");
    expect(credentialStatusFor({ revokedAt: null, expiresAt: "2026-12-21T00:00:00.000Z" }, false, NOW)).toBe("expired");
    expect(credentialStatusFor({ revokedAt: null, expiresAt: null }, false, NOW)).toBe("invalid");
    expect(credentialStatusFor({ revokedAt: null, expiresAt: null }, true, NOW)).toBe("valid");
  });

  it("sets 90-day expiry only for skill credentials", () => {
    expect(credentialExpiresAt("skill", NOW)).toBe("2027-03-22T12:00:00.000Z");
    expect(credentialExpiresAt("arena_result", NOW)).toBeNull();
    expect(credentialExpiresAt("daily_radar", NOW)).toBeNull();
    expect(credentialExpiresAt("integrity_attestation", NOW)).toBeNull();
    expect(isVerifiableCredentialType("skill")).toBe(true);
    expect(isVerifiableCredentialType("bogus")).toBe(false);
  });

  it("renders escaped SVG badges for each status", () => {
    const valid = buildVerificationBadgeSvg("ContestRadar Arena", "valid");
    expect(valid).toContain(">Verified<");
    expect(valid).toContain("#16a34a");
    expect(valid).toContain("ContestRadar Arena");
    const revoked = buildVerificationBadgeSvg("<Skill & Co>", "revoked");
    expect(revoked).toContain("&lt;Skill &amp; Co&gt;");
    expect(revoked).toContain("Revoked");
    expect(revoked).toContain("#dc2626");
    expect(buildVerificationBadgeSvg("x", "expired")).toContain("Expired");
    expect(buildVerificationBadgeSvg("x", "invalid")).toContain("Invalid");
    expect(buildVerificationBadgeSvg("x", "not_found")).toContain("Not found");
    expect(credentialBadgeLabel("daily_radar")).toBe("ContestRadar Daily");
    expect(credentialBadgeLabel("unknown")).toBe("ContestRadar Credential");
  });
});

describe("pure credential receipt builders", () => {
  it("builds Daily Radar receipts with hashed subject and owned exercises", () => {
    const receipt = buildDailyRadarReceipt({
      userId: "42",
      dayKey: "2026-12-22",
      issuedAt: "2026-12-22T10:00:00.000Z",
      exercises: [
        { id: "ex-1", title: "Predict", kind: "predict", difficulty: "easy", topic: "loops" },
        { id: "ex-2", title: "Debug", kind: "debug", difficulty: "easy", topic: "arrays" },
        { id: "ex-3", title: "Edge", kind: "edge", difficulty: "medium", topic: "graphs" },
      ],
    });
    expect(receipt.type).toEqual(["VerifiableCredential", "ContestRadarDailyRadarReceipt"]);
    expect(receipt.subject.userIdHash).toHaveLength(24);
    expect(JSON.stringify(receipt)).not.toContain('"userId"');
    expect(receipt.subject.dayKey).toBe("2026-12-22");
    expect(receipt.subject.correctCount).toBe(3);
    expect(receipt.subject.dailyComplete).toBe(true);
    expect(receipt.issuedAt).toBe("2026-12-22T10:00:00.000Z");
  });

  it("builds Arena result receipts with solved exercises and code problems", () => {
    const receipt = buildArenaResultReceipt({
      userId: "42",
      issuedAt: "2026-12-22T11:00:00.000Z",
      contest: {
        slug: "daily-2026-12-22",
        title: "Daily Arena Sprint",
        kind: "daily",
        policy: "human-only",
        startsAt: "2026-12-22T00:00:00.000Z",
        endsAt: "2026-12-23T00:00:00.000Z",
      },
      hostName: null,
      rank: 2,
      participantCount: 9,
      score: 320,
      penaltySeconds: 120,
      solvedExercises: [
        { id: "ex-1", title: "Debug", kind: "debug", difficulty: "easy", topic: "arrays", points: 100 },
      ],
      solvedProblems: [
        { id: "code-run-length", title: "Run Length", difficulty: "easy", topic: "strings", points: 220 },
      ],
    });
    expect(receipt.type).toEqual(["VerifiableCredential", "ContestRadarArenaResultReceipt"]);
    expect(receipt.subject.userIdHash).toHaveLength(24);
    expect(receipt.subject.solvedCount).toBe(2);
    expect(receipt.subject.contest.slug).toBe("daily-2026-12-22");
    expect(receipt.subject.solvedProblems[0].title).toBe("Run Length");
    expect(receipt.subject.rank).toBe(2);
  });

  it("discloses published credential summaries only when requested", () => {
    expect(normalizePassportFields(["credentials", "handles"])).toEqual(["handles", "credentials"]);
    const full = buildFullPassport("42", {
      handles: [],
      overallLevel: "Unrated",
      overallRank: 0,
      verifiedHandles: 0,
      contestsCount: 0,
      currentStreak: 0,
      longestStreak: 0,
      upsolveCompleted: 0,
      integrity: [],
      teams: [],
      activity: [],
      credentials: [
        {
          id: "cred-1",
          credentialType: "skill",
          title: "Skill credential",
          issuedAt: "2026-12-22T00:00:00.000Z",
          expiresAt: "2027-03-22T00:00:00.000Z",
          verifyPath: "/verify/cred-1",
        },
      ],
    });
    expect(full.subject.credentials).toHaveLength(1);
    const hidden = buildSelectivePassport(full, ["handles"]);
    expect(hidden.subject.credentials).toBeUndefined();
    const shown = buildSelectivePassport(full, ["credentials"]);
    expect(shown.subject.credentials?.[0].verifyPath).toBe("/verify/cred-1");
    expect(shown.disclosure).toEqual(["credentials"]);
  });
});
