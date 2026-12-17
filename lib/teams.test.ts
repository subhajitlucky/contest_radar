import { describe, expect, it } from "vitest";
import {
  MAX_JOINED_TEAMS,
  MAX_OWNED_TEAMS,
  TEAM_DESCRIPTION_MAX_LENGTH,
  TEAM_NAME_MAX_LENGTH,
  canDeleteTeam,
  canLeaveTeam,
  canManageTeam,
  generateInviteCode,
  isRatedMember,
  isTeamRole,
  isUuid,
  isValidInviteCode,
  memberDisplayName,
  memberFallbackAlias,
  normalizeInviteCode,
  sortTeamLeaderboard,
  teamJoinPath,
  validateTeamDescription,
  validateTeamName,
} from "./teams";

describe("team constants", () => {
  it("defines the documented limits", () => {
    expect(TEAM_NAME_MAX_LENGTH).toBe(60);
    expect(MAX_OWNED_TEAMS).toBe(10);
    expect(MAX_JOINED_TEAMS).toBe(20);
  });
});

describe("validateTeamName", () => {
  it("trims and accepts names between 1 and 60 characters", () => {
    expect(validateTeamName("  Codeforces Crew  ")).toEqual({
      ok: true,
      value: "Codeforces Crew",
    });
    expect(validateTeamName("A")).toEqual({ ok: true, value: "A" });
    expect(validateTeamName("x".repeat(60))).toEqual({
      ok: true,
      value: "x".repeat(60),
    });
  });

  it("rejects missing, blank, oversized, and non-string names", () => {
    expect(validateTeamName("")).toMatchObject({ ok: false });
    expect(validateTeamName("   ")).toMatchObject({ ok: false });
    expect(validateTeamName("x".repeat(61))).toMatchObject({ ok: false });
    expect(validateTeamName(undefined)).toMatchObject({ ok: false });
    expect(validateTeamName(null)).toMatchObject({ ok: false });
    expect(validateTeamName(42)).toMatchObject({ ok: false });
    expect(validateTeamName({ name: "Team" })).toMatchObject({ ok: false });
  });

  it("rejects control characters even when surrounding whitespace would be trimmed", () => {
    expect(validateTeamName("Line\nBreak")).toMatchObject({ ok: false });
    expect(validateTeamName("\tTeam")).toMatchObject({ ok: false });
    expect(validateTeamName("Null\u0000Byte")).toMatchObject({ ok: false });
  });

  it("counts length after trimming", () => {
    const padded = `  ${"x".repeat(60)}  `;
    expect(validateTeamName(padded)).toEqual({
      ok: true,
      value: "x".repeat(60),
    });
  });
});

describe("validateTeamDescription", () => {
  it("treats missing or blank descriptions as null", () => {
    expect(validateTeamDescription(undefined)).toEqual({ ok: true, value: null });
    expect(validateTeamDescription(null)).toEqual({ ok: true, value: null });
    expect(validateTeamDescription("   ")).toEqual({ ok: true, value: null });
    expect(validateTeamDescription("\n\t")).toEqual({ ok: true, value: null });
  });

  it("trims and bounds descriptions to 280 characters", () => {
    expect(validateTeamDescription("  Practice squad  ")).toEqual({
      ok: true,
      value: "Practice squad",
    });
    expect(validateTeamDescription("d".repeat(TEAM_DESCRIPTION_MAX_LENGTH))).toEqual({
      ok: true,
      value: "d".repeat(TEAM_DESCRIPTION_MAX_LENGTH),
    });
    expect(
      validateTeamDescription("d".repeat(TEAM_DESCRIPTION_MAX_LENGTH + 1)),
    ).toMatchObject({ ok: false });
  });

  it("allows newlines and rejects non-text or disallowed control characters", () => {
    expect(validateTeamDescription("Line one\nLine two")).toEqual({
      ok: true,
      value: "Line one\nLine two",
    });
    expect(validateTeamDescription(123)).toMatchObject({ ok: false });
    expect(validateTeamDescription(["team"])).toMatchObject({ ok: false });
    expect(validateTeamDescription("Bad\u0000Nul")).toMatchObject({ ok: false });
    expect(validateTeamDescription("Bad\u001bEscape")).toMatchObject({ ok: false });
  });
});

describe("invite codes", () => {
  it("generates unique URL-safe codes within the accepted format", () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateInviteCode()));
    expect(codes.size).toBe(50);

    for (const code of codes) {
      expect(code).toMatch(/^[0-9a-f]{24}$/);
      expect(isValidInviteCode(code)).toBe(true);
      expect(encodeURIComponent(code)).toBe(code);
    }
  });

  it("accepts 8-32 URL-safe characters and rejects malformed values", () => {
    expect(isValidInviteCode("abcdefgh")).toBe(true);
    expect(isValidInviteCode("A_b-C123")).toBe(true);
    expect(isValidInviteCode("a".repeat(32))).toBe(true);

    expect(isValidInviteCode("abc1234")).toBe(false);
    expect(isValidInviteCode("a".repeat(33))).toBe(false);
    expect(isValidInviteCode("has space")).toBe(false);
    expect(isValidInviteCode("code/with/slash")).toBe(false);
    expect(isValidInviteCode("code?query=1")).toBe(false);
    expect(isValidInviteCode("")).toBe(false);
    expect(isValidInviteCode(null)).toBe(false);
    expect(isValidInviteCode(12345678)).toBe(false);
  });

  it("normalizes by trimming and returns null for invalid input", () => {
    expect(normalizeInviteCode("  abcdefgh  ")).toBe("abcdefgh");
    expect(normalizeInviteCode("AbC_1234-x")).toBe("AbC_1234-x");
    expect(normalizeInviteCode(" short ")).toBeNull();
    expect(normalizeInviteCode("bad code")).toBeNull();
    expect(normalizeInviteCode(undefined)).toBeNull();
    expect(normalizeInviteCode(42)).toBeNull();
  });

  it("builds encoded join paths", () => {
    expect(teamJoinPath("abc_DEF-123")).toBe("/teams/join/abc_DEF-123");
    expect(teamJoinPath("a/b")).toBe("/teams/join/a%2Fb");
  });
});

describe("uuid validation", () => {
  it("accepts canonical UUIDs and rejects malformed ids", () => {
    expect(isUuid("3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b")).toBe(true);
    expect(isUuid("3F1C2A4B-5D6E-4F70-8A9B-0C1D2E3F4A5B")).toBe(true);
    expect(isUuid("join")).toBe(false);
    expect(isUuid("3f1c2a4b5d6e4f708a9b0c1d2e3f4a5b")).toBe(false);
    expect(isUuid("3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5g")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});

describe("team permissions", () => {
  it("recognizes valid roles", () => {
    expect(isTeamRole("owner")).toBe(true);
    expect(isTeamRole("admin")).toBe(true);
    expect(isTeamRole("member")).toBe(true);
    expect(isTeamRole("superadmin")).toBe(false);
    expect(isTeamRole("OWNER")).toBe(false);
    expect(isTeamRole(null)).toBe(false);
  });

  it("allows owners and admins to manage a team", () => {
    expect(canManageTeam("owner")).toBe(true);
    expect(canManageTeam("admin")).toBe(true);
    expect(canManageTeam("member")).toBe(false);
    expect(canManageTeam(null)).toBe(false);
    expect(canManageTeam(undefined)).toBe(false);
  });

  it("restricts deletion to the owner", () => {
    expect(canDeleteTeam("owner")).toBe(true);
    expect(canDeleteTeam("admin")).toBe(false);
    expect(canDeleteTeam("member")).toBe(false);
  });

  it("only lets non-owners leave", () => {
    expect(canLeaveTeam("admin")).toBe(true);
    expect(canLeaveTeam("member")).toBe(true);
    expect(canLeaveTeam("owner")).toBe(false);
    expect(canLeaveTeam(null)).toBe(false);
  });
});

describe("member display naming", () => {
  it("uses the linked Codeforces handle when present", () => {
    expect(memberDisplayName({ userId: "42", cfHandle: "  tourist  " })).toBe(
      "tourist",
    );
    expect(memberDisplayName({ userId: "42", cfHandle: "petr" })).toBe("petr");
  });

  it("falls back to a deterministic Member-<4 hex> alias without a handle", () => {
    const alias = memberDisplayName({ userId: "42", cfHandle: null });
    expect(alias).toMatch(/^Member-[0-9a-f]{4}$/);
    expect(alias).toBe(memberFallbackAlias("42"));
    expect(memberDisplayName({ userId: 42, cfHandle: null })).toBe(alias);
    expect(memberDisplayName({ userId: "42", cfHandle: "   " })).toBe(alias);
    expect(memberDisplayName({ userId: "42" })).toBe(alias);
    expect(memberDisplayName({ userId: "43", cfHandle: null })).not.toBe(alias);
  });

  it("never derives the alias from an email or exposes an @ address", () => {
    const alias = memberDisplayName({
      userId: "123456789",
      cfHandle: null,
    });
    expect(alias).toMatch(/^Member-[0-9a-f]{4}$/);
    expect(alias).not.toContain("@");
    expect(alias).not.toContain("123456789");
  });
});

describe("team leaderboard sorting", () => {
  const baseMembers = [
    {
      userId: "u-alice",
      displayName: "Alice",
      cfHandle: "Alice",
      cfRating: 1500,
      contests: 10,
      streak: 2,
      role: "member",
    },
    {
      userId: "u-bob",
      displayName: "bob",
      cfHandle: "bob",
      cfRating: 1900,
      contests: 20,
      streak: 1,
      role: "admin",
    },
    {
      userId: "u-carol",
      displayName: "carol",
      cfHandle: "carol",
      cfRating: 1900,
      contests: 20,
      streak: 4,
      role: "owner",
    },
    {
      userId: "u-dave",
      displayName: "Member-dave",
      cfHandle: null,
      cfRating: 2400,
      contests: 99,
      streak: 9,
      role: "member",
    },
    {
      userId: "u-erin",
      displayName: "Member-erin",
      cfHandle: "erin",
      cfRating: null,
      contests: 50,
      streak: 8,
      role: "member",
    },
    {
      userId: "u-frank",
      displayName: "frank",
      cfHandle: "frank",
      cfRating: 0,
      contests: 1,
      streak: 0,
      role: "member",
    },
  ];

  it("orders rated members by rating desc and unrated members last", () => {
    const sorted = sortTeamLeaderboard(baseMembers);
    expect(sorted.map((member) => member.userId)).toEqual([
      "u-carol",
      "u-bob",
      "u-alice",
      "u-frank",
      "u-dave",
      "u-erin",
    ]);
  });

  it("does not mutate the input array and preserves extra fields", () => {
    const originalOrder = baseMembers.map((member) => member.userId);
    const sorted = sortTeamLeaderboard(baseMembers);

    expect(baseMembers.map((member) => member.userId)).toEqual(originalOrder);
    expect(sorted).not.toBe(baseMembers);
    expect(sorted.find((member) => member.userId === "u-carol")?.role).toBe(
      "owner",
    );
  });

  it("treats members without a handle, or with non-finite ratings, as unrated", () => {
    expect(
      isRatedMember({ cfHandle: null, cfRating: 3000 }),
    ).toBe(false);
    expect(isRatedMember({ cfHandle: "  ", cfRating: 3000 })).toBe(false);
    expect(isRatedMember({ cfHandle: "ok", cfRating: Number.NaN })).toBe(false);
    expect(isRatedMember({ cfHandle: "ok", cfRating: 0 })).toBe(true);

    const sorted = sortTeamLeaderboard([
      {
        userId: "rated",
        displayName: "Rated",
        cfHandle: "rated",
        cfRating: 1200,
        contests: 0,
        streak: 0,
      },
      {
        userId: "no-handle",
        displayName: "NoHandle",
        cfHandle: null,
        cfRating: 4000,
        contests: 100,
        streak: 10,
      },
      {
        userId: "nan-rating",
        displayName: "NaN",
        cfHandle: "nan",
        cfRating: Number.NaN,
        contests: 50,
        streak: 7,
      },
    ]);
    expect(sorted[sorted.length - 1]?.userId).toBe("nan-rating");
    expect(sorted[0]?.userId).toBe("rated");
  });

  it("breaks ties by streak, contests, display name, then user id", () => {
    const sameRating = 1800;
    const sorted = sortTeamLeaderboard([
      {
        userId: "u2",
        displayName: "Zed",
        cfHandle: "Zed",
        cfRating: sameRating,
        contests: 5,
        streak: 3,
      },
      {
        userId: "u1",
        displayName: "Amy",
        cfHandle: "Amy",
        cfRating: sameRating,
        contests: 5,
        streak: 3,
      },
      {
        userId: "u3",
        displayName: "Amy",
        cfHandle: "Amy",
        cfRating: sameRating,
        contests: 5,
        streak: 3,
      },
      {
        userId: "u4",
        displayName: "HighStreak",
        cfHandle: "HighStreak",
        cfRating: sameRating,
        contests: 1,
        streak: 5,
      },
      {
        userId: "u5",
        displayName: "HighContests",
        cfHandle: "HighContests",
        cfRating: sameRating,
        contests: 8,
        streak: 3,
      },
    ]);

    expect(sorted.map((member) => member.userId)).toEqual([
      "u4",
      "u5",
      "u1",
      "u3",
      "u2",
    ]);
  });

  it("handles an empty roster", () => {
    expect(sortTeamLeaderboard([])).toEqual([]);
  });
});
