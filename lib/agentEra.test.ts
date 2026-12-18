import { describe, expect, it } from "vitest";
import {
  AGENT_SCOPES,
  extractBearerToken,
  generateAgentToken,
  hasAgentScope,
  isValidAgentTokenFormat,
  normalizeAgentScopes,
  validateAgentTokenName,
} from "./agentTokens";
import { buildWeeklyBrief } from "./agentBrief";
import {
  buildSkillGraph,
  skillTierFor,
} from "./skillGraph";
import {
  extractUnsolvedFromCodeforcesStatus,
  generateHandleVerificationCode,
  matchesHandleVerificationCode,
  normalizeUpsolveStatus,
  normalizeUpsolveTags,
  validateUpsolveInput,
} from "./upsolve";
import {
  computeCommonAvailability,
  suggestedContestsOnDates,
  upcomingDateKeys,
  validateAvailabilityDates,
} from "./teamAvailability";
import {
  AI_POLICIES,
  effectiveAiPolicy,
  normalizeAiPolicy,
  validateAiPolicyUpsert,
} from "./aiPolicy";
import {
  canonicalJson,
  generateSigningKeyPair,
  keyIdForPublicKey,
  publicKeyBase64,
  signJson,
  verifyJsonSignature,
} from "./signing";
import { buildSkillCredential, hashUserId } from "./credentials";
import type { Contest } from "./contestService";

function contest(overrides: Partial<Contest> = {}): Contest {
  return {
    id: "cf-1",
    name: "Codeforces Round 1000 (Div. 2)",
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime: "2026-12-20T14:00:00.000Z",
    endTime: "2026-12-20T16:00:00.000Z",
    duration: 120,
    type: "Div. 2",
    url: "https://codeforces.com/contest/1000",
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...overrides,
  };
}

const now = Date.parse("2026-12-18T12:00:00.000Z");

describe("agent tokens", () => {
  it("generates scoped cr_agent tokens and hashes them", () => {
    const generated = generateAgentToken();
    expect(generated.token.startsWith("cr_agent_")).toBe(true);
    expect(isValidAgentTokenFormat(generated.token)).toBe(true);
    expect(generated.tokenPrefix).toBe(generated.token.slice(0, 12));
    expect(generated.tokenHash).toHaveLength(64);
    expect(isValidAgentTokenFormat("cr_live_abc")).toBe(false);
    expect(isValidAgentTokenFormat("cr_agent_short")).toBe(false);
  });

  it("normalizes scopes and checks permissions", () => {
    expect(normalizeAgentScopes(["upsolve:write", "bogus", "profile:read", "upsolve:write"])).toEqual([
      "profile:read",
      "upsolve:write",
    ]);
    expect(normalizeAgentScopes(undefined)).toEqual([]);
    expect(AGENT_SCOPES).toContain("alerts:write");
    expect(hasAgentScope({ scopes: ["profile:read"] }, "profile:read")).toBe(true);
    expect(hasAgentScope({ scopes: ["profile:read"] }, "alerts:write")).toBe(false);
  });

  it("validates token names and parses Authorization headers", () => {
    expect(validateAgentTokenName("  My agent  ")).toEqual({ ok: true, value: "My agent" });
    expect(validateAgentTokenName("").ok).toBe(false);
    expect(validateAgentTokenName("x".repeat(65)).ok).toBe(false);
    expect(extractBearerToken("Bearer cr_agent_abc123")).toBe("cr_agent_abc123");
    expect(extractBearerToken("bearer   token")).toBe("token");
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken(null)).toBeNull();
  });
});

describe("weekly agent brief", () => {
  it("recommends rating-matched contests and reports clashes", () => {
    const contests = [
      contest(),
      contest({
        id: "lc-1",
        name: "LeetCode Weekly Contest 500",
        platform: "LeetCode",
        platformKey: "leetcode",
        startTime: "2026-12-20T15:00:00.000Z",
        endTime: "2026-12-20T16:30:00.000Z",
        duration: 90,
        url: "https://leetcode.com/contest/weekly-contest-500",
      }),
      contest({
        id: "cf-div4",
        name: "Codeforces Round 1001 (Div. 4)",
        platformKey: "codeforces",
        startTime: "2026-12-22T14:00:00.000Z",
        endTime: "2026-12-22T16:00:00.000Z",
        url: "https://codeforces.com/contest/1001",
      }),
    ];
    const brief = buildWeeklyBrief({
      contests,
      now,
      rating: 1500,
      linkedHandles: 2,
      verifiedHandles: 1,
      digestEnabled: true,
      upsolveTodo: 3,
      upsolveTags: ["dp", "dp", "graphs"],
    });
    expect(brief.weekStart).toBe("2026-12-14");
    expect(brief.clashCount).toBe(1);
    expect(brief.clashes[0].overlapMinutes).toBe(60);
    expect(brief.recommendedContests.length).toBe(3);
    expect(brief.recommendedContests[0].name).toContain("Div. 2");
    expect(brief.focusTag).toBe("dp");
    expect(brief.advice).toContain("overlapping");
    expect(brief.generatedAt).toBe(new Date(now).toISOString());
  });

  it("guides unlinked and unverified users", () => {
    const unlinked = buildWeeklyBrief({ contests: [contest()], now, linkedHandles: 0 });
    expect(unlinked.advice).toContain("Link a platform handle");
    const unverified = buildWeeklyBrief({
      contests: [contest()],
      now,
      linkedHandles: 1,
      verifiedHandles: 0,
    });
    expect(unverified.advice).toContain("Verify your Codeforces handle");
  });
});

describe("unified skill graph", () => {
  it("maps platform tiers and builds overall graph", () => {
    expect(skillTierFor("codeforces", 1500)).toEqual({ label: "Specialist", level: 3 });
    expect(skillTierFor("codeforces", null).label).toBe("Unrated");
    expect(skillTierFor("atcoder", 850).label).toBe("Green");
    expect(skillTierFor("codechef", 1850).label).toBe("4★");
    const graph = buildSkillGraph([
      {
        platform: "codeforces",
        handle: "alice",
        rating: 1900,
        maxRating: 1950,
        contestsCount: 20,
        verified: true,
      },
      {
        platform: "leetcode",
        handle: "alice-lc",
        rating: 1700,
        maxRating: null,
        contestsCount: 5,
        verified: false,
      },
    ]);
    expect(graph.linkedCount).toBe(2);
    expect(graph.verifiedCount).toBe(1);
    expect(graph.ratedCount).toBe(2);
    expect(graph.overall.level).toBeGreaterThanOrEqual(1);
    expect(graph.strongestPlatform).toBe("Codeforces");
    expect(graph.platforms[0].profileUrl).toContain("codeforces.com/profile/alice");
  });
});

describe("upsolve autopilot helpers", () => {
  it("validates manual problem input", () => {
    const valid = validateUpsolveInput({
      problemName: "C. Hard Problem",
      contestId: "2000",
      problemKey: "C",
      url: "https://codeforces.com/contest/2000/problem/C",
      difficulty: "1600",
      tags: "dp, graphs, DP",
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.difficulty).toBe(1600);
      expect(valid.value.tags).toEqual(["dp", "graphs"]);
    }
    expect(validateUpsolveInput({ problemName: "" }).ok).toBe(false);
    expect(validateUpsolveInput({ problemName: "X", url: "javascript:alert(1)" }).ok).toBe(false);
    expect(validateUpsolveInput({ problemName: "X", difficulty: 9001 }).ok).toBe(false);
    expect(validateUpsolveInput({ problemName: "X", platform: "unknown" }).ok).toBe(false);
  });

  it("extracts unsolved Codeforces submissions", () => {
    const drafts = extractUnsolvedFromCodeforcesStatus([
      {
        contestId: 2000,
        problem: { index: "B", name: "Wrong Answer", tags: ["dp"], rating: 1200 },
        verdict: "WRONG_ANSWER",
        creationTimeSeconds: 100,
      },
      {
        contestId: 2000,
        problem: { index: "A", name: "Solved", tags: ["math"], rating: 800 },
        verdict: "OK",
        creationTimeSeconds: 90,
      },
      {
        contestId: 2000,
        problem: { index: "B", name: "Wrong Answer", tags: ["dp"], rating: 1200 },
        verdict: "OK",
        creationTimeSeconds: 200,
      },
    ]);
    expect(drafts).toEqual([]);
    const unsolved = extractUnsolvedFromCodeforcesStatus([
      {
        contestId: 2001,
        problem: { index: "C", name: "Unsolved", tags: ["graphs"], rating: 1700 },
        verdict: "TIME_LIMIT_EXCEEDED",
        creationTimeSeconds: 150,
      },
    ]);
    expect(unsolved).toHaveLength(1);
    expect(unsolved[0].problemName).toBe("C. Unsolved");
    expect(unsolved[0].url).toBe("https://codeforces.com/contest/2001/problem/C");
  });

  it("normalizes tags and statuses and verifies codes", () => {
    expect(normalizeUpsolveTags("DP, graphs, dp")).toEqual(["dp", "graphs"]);
    expect(normalizeUpsolveStatus("doing")).toBe("doing");
    expect(normalizeUpsolveStatus("weird")).toBe("todo");
    expect(generateHandleVerificationCode()).toMatch(/^CR-[0-9A-F]{6}$/);
    expect(matchesHandleVerificationCode({ firstName: "CR-ABC123" }, "cr-abc123")).toBe(true);
    expect(matchesHandleVerificationCode({ city: "Kolkata" }, "CR-ABC123")).toBe(false);
  });
});

describe("team availability", () => {
  it("builds upcoming UTC date keys and validates window", () => {
    const days = upcomingDateKeys(Date.parse("2026-12-18T23:00:00.000Z"), 7);
    expect(days[0]).toBe("2026-12-18");
    expect(days).toHaveLength(7);
    const valid = validateAvailabilityDates(["2026-12-20", "2026-12-19"], now);
    expect(valid).toEqual({ ok: true, dates: ["2026-12-19", "2026-12-20"] });
    expect(validateAvailabilityDates(["2027-02-01"], now).ok).toBe(false);
    expect(validateAvailabilityDates("2026-12-20", now).ok).toBe(false);
  });

  it("computes common dates and suggests contests in that window", () => {
    const result = computeCommonAvailability([
      { userId: "1", displayName: "A", dates: ["2026-12-19", "2026-12-20"] },
      { userId: "2", displayName: "B", dates: ["2026-12-20", "2026-12-21"] },
    ]);
    expect(result).toEqual({ commonDates: ["2026-12-20"], memberCount: 2 });
    const suggested = suggestedContestsOnDates(
      [{ startTime: "2026-12-20T14:00:00.000Z", id: "a" }, { startTime: "2026-12-21T14:00:00.000Z", id: "b" }],
      result.commonDates,
    );
    expect(suggested.map((item) => item.id)).toEqual(["a"]);
  });
});

describe("AI policy registry", () => {
  it("validates and resolves contest-specific and platform-default policies", () => {
    expect(AI_POLICIES).toContain("human-only");
    expect(AI_POLICIES).toContain("limited-ai");
    expect(normalizeAiPolicy("human-only")).toBe("human-only");
    expect(normalizeAiPolicy("limited-ai")).toBe("limited-ai");
    expect(normalizeAiPolicy("cheat")).toBeNull();
    const validation = validateAiPolicyUpsert({
      platform: "Codeforces",
      contestId: "2000",
      policy: "human-only",
      sourceUrl: "https://codeforces.com/blog/entry/1",
      notes: "Rules apply during contest.",
    });
    expect(validation.ok).toBe(true);
    const rows = [
      {
        platform: "codeforces",
        contestId: "*",
        policy: "unknown" as const,
        sourceUrl: null,
        notes: null,
        updatedAt: null,
      },
      {
        platform: "codeforces",
        contestId: "2000",
        policy: "human-only" as const,
        sourceUrl: null,
        notes: null,
        updatedAt: null,
      },
    ];
    expect(effectiveAiPolicy(rows, "codeforces", 2000).policy).toBe("human-only");
    expect(effectiveAiPolicy(rows, "codeforces", 9999).policy).toBe("unknown");
    expect(effectiveAiPolicy(rows, "leetcode", 1).policy).toBe("unknown");
    expect(validateAiPolicyUpsert({ platform: "codeforces", policy: "bad" }).ok).toBe(false);
    expect(validateAiPolicyUpsert({ platform: "codeforces", policy: "human-only", sourceUrl: "ftp://x" }).ok).toBe(false);
  });
});

describe("Ed25519 signing and credentials", () => {
  it("signs and verifies canonical JSON", () => {
    const keys = generateSigningKeyPair();
    const payload = { b: 1, a: { z: true, y: [1, 2] } };
    expect(canonicalJson(payload)).toBe('{"a":{"y":[1,2],"z":true},"b":1}');
    const signed = signJson(payload, keys.privateKeyBase64);
    expect(signed).not.toBeNull();
    if (!signed) return;
    expect(signed.algorithm).toBe("Ed25519");
    expect(signed.keyId).toBe(keyIdForPublicKey(keys.publicKeyBase64));
    expect(verifyJsonSignature(payload, signed.signature, keys.publicKeyBase64)).toBe(true);
    expect(verifyJsonSignature(payload, signed.signature, "not-a-key")).toBe(false);
    expect(verifyJsonSignature({ ...payload, b: 2 }, signed.signature, keys.publicKeyBase64)).toBe(false);
  });

  it("returns null signing when no key is configured", () => {
    const previous = process.env.SIGNING_PRIVATE_KEY;
    delete process.env.SIGNING_PRIVATE_KEY;
    try {
      expect(publicKeyBase64()).toBeNull();
      expect(signJson({ a: 1 })).toBeNull();
    } finally {
      if (previous !== undefined) process.env.SIGNING_PRIVATE_KEY = previous;
    }
  });

  it("builds a portable skill credential with hashed subject id", () => {
    const graph = buildSkillGraph([
      {
        platform: "codeforces",
        handle: "alice",
        rating: 1500,
        maxRating: 1600,
        contestsCount: 12,
        verified: true,
      },
    ]);
    const credential = buildSkillCredential("user-42", graph, now);
    expect(credential.type).toEqual(["VerifiableCredential", "ContestRadarSkillCredential"]);
    expect(credential.subject.userIdHash).toBe(hashUserId("user-42"));
    expect(credential.subject.verifiedHandles).toBe(1);
    expect(credential.subject.handles[0]).toMatchObject({
      platform: "codeforces",
      handle: "alice",
      tier: "Specialist",
      verified: true,
    });
    expect(credential.issuedAt).toBe(new Date(now).toISOString());
  });
});
