import { describe, expect, it } from "vitest";
import type { Contest } from "./contestService";
import {
  DEFAULT_AGENT_PROFILE,
  agentProfileFromRow,
  buildAgentPlan,
  validateAgentProfileInput,
} from "./agentCore";
import { buildCalendarAutopilotPlan, buildAutopilotIcs } from "./autopilot";
import {
  buildAmbientBrief,
  evaluateCopilotAction,
  guardrailsForContest,
  resolveCopilotGuardrails,
} from "./copilotPolicy";
import { buildCurriculumPlan } from "./curriculumPlan";
import { recommendPracticeSet, buildReadinessScore, ratingBandFor } from "./curriculum";
import { buildGhostReplay } from "./ghostCoach";
import {
  attestationFromRow,
  buildIntegrityCredential,
  checkPolicyCompatibility,
  validateAttestationInput,
} from "./integrity";
import {
  buildA2AAgentCard,
  buildWebMcpTools,
  skillFromQuery,
} from "./agentProtocol";
import { buildContestAnalytics } from "./postmortem";
import {
  buildFullPassport,
  buildSelectivePassport,
  hashPassportShareToken,
  normalizePassportFields,
} from "./passport";
import {
  buildRegistrationChecklist,
  evaluateMandateCoverage,
  validateMandateInput,
  validateRegistrationInput,
} from "./registrations";
import { generateSigningKeyPair, signJson, verifyJsonSignature } from "./signing";
import { buildTeamAgentSummary } from "./teamAgent";
import { PRACTICE_PROGRESS_STORAGE_KEY, parsePracticeProgress } from "./practiceSets";
import { effectiveAiPolicy } from "./aiPolicy";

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

describe("agent core", () => {
  it("validates profile input and bounds numeric fields", () => {
    const result = validateAgentProfileInput(
      {
        goals: "Reach Expert, reach expert,  upsolve daily",
        dailyMinutes: 9999,
        weeklyCap: 0,
        maxPerDay: 9,
        restDay: 7,
        sleepGuard: false,
      },
      DEFAULT_AGENT_PROFILE
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.goals).toEqual(["Reach Expert", "upsolve daily"]);
    expect(result.value.dailyMinutes).toBe(720);
    expect(result.value.weeklyCap).toBe(1);
    expect(result.value.maxPerDay).toBe(4);
    expect(result.value.restDay).toBe(7);
    expect(result.value.sleepGuard).toBe(false);
    expect(validateAgentProfileInput({ restDay: 9 }, DEFAULT_AGENT_PROFILE).ok).toBe(false);
  });

  it("hydrates a profile row and builds a 7-day plan within guardrails", () => {
    const profile = agentProfileFromRow({
      goals: ["Reach Expert"],
      timezone: "Asia/Kolkata",
      daily_minutes: 180,
      weekly_cap: 2,
      max_per_day: 1,
      upsolve_minutes: 30,
      sleep_guard: true,
      sleep_start: 23,
      sleep_end: 7,
      rest_day: null,
      auto_plan: true,
    });
    expect(profile.goals).toEqual(["Reach Expert"]);
    expect(profile.weeklyCap).toBe(2);
    const plan = buildAgentPlan({
      contests: [
        contest(),
        contest({
          id: "cf-overlap",
          name: "Codeforces Round 1001 (Div. 2)",
          startTime: "2026-12-20T15:00:00.000Z",
          endTime: "2026-12-20T17:00:00.000Z",
        }),
        contest({
          id: "lc-2",
          name: "LeetCode Weekly Contest 500",
          platform: "LeetCode",
          platformKey: "leetcode",
          startTime: "2026-12-21T02:30:00.000Z",
          endTime: "2026-12-21T04:00:00.000Z",
          url: "https://leetcode.com/contest/weekly-contest-500",
        }),
      ],
      profile: { ...profile, weeklyCap: 4 },
      now,
      focusTags: ["dp", "dp", "graphs"],
      recommendedPracticeSetId: "dp-1d-knapsack",
    });
    expect(plan.favoriteKeys.length).toBe(plan.selected.length);
    expect(plan.selected.length).toBeGreaterThan(0);
    expect(plan.focusTag).toBe("dp");
    expect(plan.recommendedPracticeSetId).toBe("dp-1d-knapsack");
    expect(plan.steps.length).toBe(3);
    expect(plan.memorySummary.length).toBe(4);
  });
});

describe("integrity & AI-use passport", () => {
  it("checks AI-use compatibility against contest policies", () => {
    expect(checkPolicyCompatibility("human-only", "none").ok).toBe(true);
    expect(checkPolicyCompatibility("human-only", "assisted").ok).toBe(false);
    expect(checkPolicyCompatibility("limited-ai", "limited").ok).toBe(true);
    expect(checkPolicyCompatibility("limited-ai", "assisted").ok).toBe(false);
    expect(checkPolicyCompatibility("ai-allowed", "assisted").ok).toBe(true);
    expect(checkPolicyCompatibility("ai-assisted-disclosure", "assisted").ok).toBe(true);
    expect(checkPolicyCompatibility("unknown", "none").ok).toBe(true);
    expect(checkPolicyCompatibility("unknown", "assisted").ok).toBe(false);
  });

  it("validates attestation input and produces a verifiable credential", () => {
    const validated = validateAttestationInput({
      platform: "codeforces",
      contestId: 2047,
      contestName: "Codeforces Round 1000",
      aiUse: "limited",
      toolsUsed: "spellcheck, contestradar copilot, Spellcheck",
      declaration: "I used AI only for syntax help.",
    });
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.value.toolsUsed).toEqual(["spellcheck", "contestradar copilot"]);
    expect(
      validateAttestationInput({
        platform: "codeforces",
        contestId: "1",
        contestName: "Round",
        aiUse: "assisted",
        toolsUsed: "",
      }).ok
    ).toBe(false);

    const attestation = attestationFromRow({
      id: "11111111-1111-4111-8111-111111111111",
      platform: "codeforces",
      contest_id: "2047",
      contest_name: "Codeforces Round 1000",
      ai_use: "limited",
      tools_used: ["spellcheck"],
      policy: "limited-ai",
      policy_source_url: "https://codeforces.com/ai-rules",
      declaration: "I used AI only for syntax help.",
      created_at: "2026-12-18T12:00:00.000Z",
      revoked_at: null,
    });
    const credential = buildIntegrityCredential("42", attestation, now);
    expect(credential.type).toContain("ContestRadarIntegrityAttestation");
    expect(credential.subject.aiUse).toBe("limited");
    const keys = generateSigningKeyPair();
    const signed = signJson(credential, keys.privateKeyBase64);
    expect(signed).not.toBeNull();
    if (signed) {
      expect(verifyJsonSignature(credential, signed.signature, signed.publicKey)).toBe(true);
    }
  });
});

describe("copilot policy guardrails", () => {
  it("blocks solution help for human-only and unknown policies", () => {
    const human = resolveCopilotGuardrails("human-only");
    expect(human.canUseAi).toBe(false);
    expect(human.allowedActions).toContain("time_check");
    expect(human.allowedActions).not.toContain("solution_help");
    expect(evaluateCopilotAction(human, "solution_help").allowed).toBe(false);
    expect(evaluateCopilotAction(human, "checklist").allowed).toBe(true);

    const limited = resolveCopilotGuardrails("limited-ai");
    expect(limited.allowedActions).toContain("edge_cases");
    expect(limited.allowedActions).not.toContain("solution_help");
    expect(limited.disclosureRequired).toBe(true);

    const allowed = resolveCopilotGuardrails("ai-allowed");
    expect(evaluateCopilotAction(allowed, "solution_help").allowed).toBe(true);

    const unknown = resolveCopilotGuardrails("unknown");
    expect(evaluateCopilotAction(unknown, "stress_test").allowed).toBe(false);
  });

  it("resolves exact, platform default, and fallback policies", () => {
    const rows = [
      {
        platform: "codeforces",
        contestId: "*",
        policy: "limited-ai" as const,
        sourceUrl: null,
        notes: null,
        updatedAt: null,
      },
      {
        platform: "codeforces",
        contestId: "2047",
        policy: "ai-allowed" as const,
        sourceUrl: "https://codeforces.com/rules",
        notes: null,
        updatedAt: null,
      },
    ];
    expect(guardrailsForContest(rows, "codeforces", "2047").policy).toBe("ai-allowed");
    expect(guardrailsForContest(rows, "codeforces", "9999").policy).toBe("limited-ai");
    expect(guardrailsForContest(rows, "leetcode", 1).policy).toBe("unknown");
    expect(effectiveAiPolicy(rows, "codeforces", 2047).policy).toBe("ai-allowed");
  });

  it("builds a no-spoiler ambient brief", () => {
    const guardrails = resolveCopilotGuardrails("human-only");
    const brief = buildAmbientBrief({
      contest: contest(),
      guardrails,
      now: Date.parse("2026-12-20T13:15:00.000Z"),
    });
    expect(brief.noSpoilers).toBe(true);
    expect(brief.text).toContain("starts in 45m");
    expect(brief.text).toContain("Human-only");
    expect(brief.text.toLowerCase()).not.toContain("solution:");
  });
});

describe("calendar negotiation autopilot", () => {
  it("builds non-overlapping blocks, team-fit flags, and notices", () => {
    const plan = buildCalendarAutopilotPlan({
      contests: [
        contest(),
        contest({
          id: "cf-overlap",
          name: "Overlapping Round",
          startTime: "2026-12-20T14:30:00.000Z",
          endTime: "2026-12-20T16:30:00.000Z",
        }),
      ],
      options: { days: 7, weeklyCap: 4, dailyMinutes: 240, upsolveMinutes: 30, timeZone: "UTC" },
      now,
      teamCommonDates: ["2026-12-20"],
      recentChanges: [{ kind: "moved", title: "Some Round", platform: "codeforces" }],
    });
    expect(plan.blocks.some((block) => block.kind === "contest")).toBe(true);
    expect(plan.blocks.some((block) => block.kind === "prep")).toBe(true);
    expect(plan.blocks.some((block) => block.kind === "upsolve")).toBe(true);
    const sorted = [...plan.blocks].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
    for (let index = 1; index < sorted.length; index += 1) {
      expect(Date.parse(sorted[index - 1].endTime)).toBeLessThanOrEqual(
        Date.parse(sorted[index].startTime)
      );
    }
    expect(plan.notices.some((notice) => notice.kind === "warning")).toBe(true);
    expect(plan.notices.some((notice) => notice.message.includes("team-common"))).toBe(true);
    const ics = buildAutopilotIcs(plan);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics.trim().split("\r\n").filter((line) => line === "BEGIN:VEVENT").length).toBe(
      plan.blocks.length
    );
  });
});

describe("adaptive curriculum", () => {
  it("maps ratings and recommends focus-matched sets", () => {
    expect(ratingBandFor(2050).band).toBe("elite");
    expect(ratingBandFor(1250).suggestedTier).toBe("core");
    const recommendation = recommendPracticeSet({
      rating: 1500,
      focusTags: ["dp"],
      completedProblemIds: new Set<string>(),
    });
    expect(recommendation).not.toBeNull();
    expect(recommendation?.nextProblems.length).toBeGreaterThan(0);
    const readiness = buildReadinessScore({
      rating: 1800,
      linkedHandles: 2,
      verifiedHandles: 1,
      contestsCount: 10,
      practiceSolved: 20,
      upsolveDone: 5,
      integrityAttestations: 2,
    });
    expect(readiness.score).toBeGreaterThan(40);
    expect(["Contest-ready", "Advanced"]).toContain(readiness.label);
  });

  it("builds a 7-day plan that respects local completed checkpoints", () => {
    const plan = buildCurriculumPlan({
      rating: 1300,
      linkedHandles: 1,
      verifiedHandles: 1,
      contestsCount: 4,
      focusTags: ["dp"],
      completedProblemIds: new Set(["cses-1633"]),
      nextContests: [
        {
          key: "codeforces:1",
          name: "Codeforces Round 1000",
          platform: "Codeforces",
          startTime: "2026-12-20T14:00:00.000Z",
          url: "https://codeforces.com/contest/1000",
        },
      ],
      dailyMinutes: 90,
      now,
    });
    expect(plan.days).toHaveLength(7);
    expect(plan.focusTag).toBe("dp");
    expect(plan.days[5].tasks[0].kind).toBe("contest");
    expect(plan.rationale.length).toBeGreaterThan(0);
    expect(JSON.stringify(plan.days)).not.toContain('"id":"cses-1633"');
    expect(PRACTICE_PROGRESS_STORAGE_KEY).toBeTruthy();
    expect(parsePracticeProgress(JSON.stringify(["cses-1633", "bogus"]))).toEqual(["cses-1633"]);
  });
});

describe("ghost coach replay", () => {
  it("orders replay events, surfaces time sinks, and builds drills", () => {
    const analytics = buildContestAnalytics({
      contest: {
        contestId: 1000,
        contestName: "Codeforces Round 1000",
        rank: 1200,
        oldRating: 1400,
        newRating: 1430,
        startTimeSeconds: 1000,
        durationSeconds: 7200,
      },
      submissions: [
        {
          id: 1,
          contestId: 1000,
          index: "A",
          name: "First",
          verdict: "OK",
          creationTimeSeconds: 1000 + 600,
          rating: 800,
          tags: ["implementation"],
          programmingLanguage: "C++",
        },
        {
          id: 2,
          contestId: 1000,
          index: "B",
          name: "Second",
          verdict: "WRONG_ANSWER",
          creationTimeSeconds: 1000 + 1200,
          rating: 1200,
          tags: ["dp"],
          programmingLanguage: "C++",
        },
        {
          id: 3,
          contestId: 1000,
          index: "C",
          name: "Third",
          verdict: "WRONG_ANSWER",
          creationTimeSeconds: 1000 + 2400,
          rating: 1600,
          tags: ["graphs"],
          programmingLanguage: "C++",
        },
      ],
    });
    const replay = buildGhostReplay(analytics, now);
    expect(replay.events.length).toBeGreaterThan(0);
    expect(replay.events[0].atSeconds).toBe(600);
    expect(replay.timeSinks.length).toBeGreaterThan(0);
    expect(replay.counterfactuals.length).toBeGreaterThan(0);
    expect(replay.drills.length).toBeGreaterThan(0);
    expect(replay.ghostScore.actualSolved).toBe(1);
  });
});

describe("agent protocol surfaces", () => {
  it("builds an A2A agent card and cargo-cult free skill inference", () => {
    const card = buildA2AAgentCard("https://example.test/");
    expect(card.url).toBe("https://example.test");
    expect(card.endpoints.a2a).toBe("https://example.test/api/a2a");
    expect(card.skills.some((skill) => skill.id === "contest-changes")).toBe(true);
    expect(skillFromQuery("any changes?").name).toBe("contest_changes");
    expect(skillFromQuery("find clashes").name).toBe("find_clashes");
  });

  it("builds WebMCP tools that call same-origin APIs", async () => {
    const calls: string[] = [];
    const fakeFetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (String(input).startsWith("/api/source-health")) {
        return new Response(JSON.stringify({ ok: true, data: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          data: [
            {
              id: "cf-1",
              name: "Round",
              platformKey: "codeforces",
              startTime: "2026-12-20T14:00:00.000Z",
              endTime: "2026-12-20T16:00:00.000Z",
            },
          ],
          plan: {},
        }),
        { status: 200 }
      );
    }) as typeof fetch;
    const tools = buildWebMcpTools(fakeFetch);
    expect(tools).toHaveLength(4);
    const upcoming = await tools[0].execute({ days: 7 });
    expect(upcoming.ok).toBe(true);
    const status = await tools[3].execute({});
    expect(status.ok).toBe(true);
    expect(calls.some((url) => url.startsWith("/api/source-health"))).toBe(true);
  });
});

describe("team agent room summary", () => {
  it("suggests roles, scrims, and coverage gaps", () => {
    const summary = buildTeamAgentSummary({
      members: [
        {
          userId: "1",
          displayName: "Asha",
          cfHandle: "asha",
          cfRating: 1900,
          role: "owner",
          contests: 20,
          streak: 3,
          platforms: ["codeforces"],
        },
        {
          userId: "2",
          displayName: "Ben",
          cfHandle: null,
          cfRating: null,
          role: "member",
          contests: 0,
          streak: 0,
          platforms: ["leetcode"],
        },
      ],
      commonDates: ["2026-12-20"],
      contests: [contest()],
    });
    expect(summary.rosterCount).toBe(2);
    expect(summary.platformsCovered).toEqual(["codeforces", "leetcode"]);
    expect(summary.suggestedRoles[0].member).toBe("Asha");
    expect(summary.scrimSuggestions).toHaveLength(1);
    expect(summary.coachingNotes.some((note) => note.includes("Codeforces rating"))).toBe(true);
  });
});

describe("registration mandates", () => {
  it("validates mandates and registration payloads", () => {
    const mandate = validateMandateInput(
      {
        name: "Monthly fees",
        maxAmount: 500,
        currency: "INR",
        allowedPlatforms: ["codeforces"],
        expiresAt: "2027-01-20T00:00:00.000Z",
      },
      now
    );
    expect(mandate.ok).toBe(true);
    if (mandate.ok) {
      expect(mandate.value.maxAmountCents).toBe(50000);
      expect(mandate.value.allowedPlatforms).toEqual(["codeforces"]);
    }
    expect(
      validateMandateInput(
        { name: "x", maxAmount: 10, expiresAt: "2026-01-01T00:00:00.000Z" },
        now
      ).ok
    ).toBe(false);

    const registration = validateRegistrationInput({
      platform: "codeforces",
      contestId: 2047,
      contestName: "Round 1000",
      contestUrl: "https://codeforces.com/contests",
      feeAmount: 20,
      currency: "USD",
    });
    expect(registration.ok).toBe(true);
    if (registration.ok) {
      expect(registration.value.feeCents).toBe(2000);
    }
    expect(buildRegistrationChecklist({ feeCents: 0, startsAt: null, platform: "codeforces" })).toContain(
      "Free entry — no payment needed"
    );
  });

  it("evaluates mandate coverage by fee, currency, platform, and expiry", () => {
    const mandates = [
      {
        id: "m-1",
        maxAmountCents: 1000,
        currency: "INR",
        allowedPlatforms: ["codeforces"],
        expiresAt: "2027-01-01T00:00:00.000Z",
        active: true,
        revokedAt: null,
      },
      {
        id: "m-2",
        maxAmountCents: 5000,
        currency: "USD",
        allowedPlatforms: [],
        expiresAt: "2027-01-01T00:00:00.000Z",
        active: true,
        revokedAt: null,
      },
    ];
    expect(
      evaluateMandateCoverage({
        feeCents: 0,
        currency: "INR",
        platform: "codeforces",
        mandates,
        now,
      }).covered
    ).toBe(true);
    const covered = evaluateMandateCoverage({
      feeCents: 900,
      currency: "INR",
      platform: "codeforces",
      mandates,
      now,
    });
    expect(covered.covered).toBe(true);
    expect(covered.mandateId).toBe("m-1");
    expect(
      evaluateMandateCoverage({
        feeCents: 2000,
        currency: "INR",
        platform: "codeforces",
        mandates,
        now,
      }).covered
    ).toBe(false);
    expect(
      evaluateMandateCoverage({
        feeCents: 900,
        currency: "INR",
        platform: "leetcode",
        mandates,
        now,
      }).covered
    ).toBe(false);
  });
});

describe("portable reputation passport", () => {
  it("normalizes disclosure fields and hides non-disclosed subject data", () => {
    expect(normalizePassportFields(["integrity", "bogus", "handles", "integrity"])).toEqual([
      "handles",
      "integrity",
    ]);
    const full = buildFullPassport("42", {
      handles: [
        {
          platform: "codeforces",
          handle: "tourist",
          rating: 3500,
          maxRating: 3600,
          tier: "Legendary Grandmaster",
          verified: true,
        },
      ],
      overallLevel: "Grandmaster",
      overallRank: 5,
      verifiedHandles: 1,
      contestsCount: 10,
      currentStreak: 2,
      longestStreak: 4,
      upsolveCompleted: 3,
      integrity: [
        {
          id: "a1",
          platform: "codeforces",
          contestId: "1",
          contestName: "Round",
          aiUse: "none",
          policy: "human-only",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      teams: [],
      activity: [],
    });
    const selective = buildSelectivePassport(full, ["handles", "integrity"]);
    expect(selective.disclosure).toEqual(["handles", "integrity"]);
    expect(selective.subject.handles).toHaveLength(1);
    expect(selective.subject.achievements).toBeUndefined();
    expect(selective.subject.integrity).toHaveLength(1);
    expect(selective.subject.userIdHash).toHaveLength(24);
    expect(hashPassportShareToken("token")).toHaveLength(64);
    expect(hashPassportShareToken("token")).not.toBe("token");
  });
});

