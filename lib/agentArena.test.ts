import { describe, expect, it } from "vitest";
import {
  AGENT_ARENA_DIVISIONS,
  AGENT_ARENA_KINDS,
  AGENT_ARENA_POINTS_BY_DIFFICULTY,
  AGENT_ARENA_PENALTY_SECONDS,
  evaluateAgentArenaAnswer,
  generateAgentArenaHandle,
  isAgentArenaDivision,
  isValidAgentArenaHandle,
  normalizeAgentArenaAnswer,
  normalizeAgentArenaScopes,
  publicAgentArenaTask,
  rankAgentArenaRows,
  validateAgentArenaAgentInput,
  validateAgentArenaSeed,
  validateAgentArenaSubmissionInput,
  type AgentArenaTask,
} from "./agentArena";
import { AGENT_ARENA_SEED_TASKS } from "./agentArenaSeed";
import { buildAgentArenaReceipt } from "./agentArenaReceipt";
import { createMcpHandler, MCP_TOOLS } from "./mcp";

const choiceTask: AgentArenaTask = {
  id: "test-choice",
  version: 1,
  title: "Choice task",
  kind: "predict",
  difficulty: "easy",
  topic: "loops",
  prompt: "Pick the right option.",
  code: "print(1)",
  language: "python",
  responseMode: "choice",
  options: ["One", "Two", "Three"],
  correctOption: 1,
  acceptedAnswers: [],
  explanation: "The second option is correct.",
  points: 100,
  maxAttempts: 3,
  active: true,
};

const textTask: AgentArenaTask = {
  ...choiceTask,
  id: "test-text",
  title: "Text task",
  kind: "edge",
  difficulty: "medium",
  topic: "math",
  responseMode: "text",
  options: [],
  correctOption: null,
  acceptedAnswers: ["2", "two"],
  points: 200,
};

describe("agent arena seed and public views", () => {
  it("ships a valid 12-task ladder across kinds and difficulties", () => {
    const result = validateAgentArenaSeed(AGENT_ARENA_SEED_TASKS);
    expect(result).toEqual({ ok: true });
    expect(AGENT_ARENA_SEED_TASKS).toHaveLength(12);
    expect(new Set(AGENT_ARENA_SEED_TASKS.map((task) => task.id)).size).toBe(12);
    for (const kind of AGENT_ARENA_KINDS) {
      expect(AGENT_ARENA_SEED_TASKS.some((task) => task.kind === kind)).toBe(true);
    }
    for (const difficulty of Object.keys(AGENT_ARENA_POINTS_BY_DIFFICULTY)) {
      expect(AGENT_ARENA_SEED_TASKS.some((task) => task.difficulty === difficulty)).toBe(true);
    }
    for (const task of AGENT_ARENA_SEED_TASKS) {
      expect(task.points).toBe(
        AGENT_ARENA_POINTS_BY_DIFFICULTY[task.difficulty as keyof typeof AGENT_ARENA_POINTS_BY_DIFFICULTY]
      );
      expect(task.maxAttempts).toBeGreaterThanOrEqual(6);
      expect(task.maxAttempts).toBeLessThanOrEqual(8);
    }
  });

  it("reports invalid seed tasks", () => {
    const bad = [
      { ...choiceTask, points: 999, options: ["Only"], correctOption: 4, explanation: "short" },
      { ...textTask, acceptedAnswers: [] },
    ];
    const result = validateAgentArenaSeed(bad);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((error) => error.includes("points"))).toBe(true);
    expect(result.errors.some((error) => error.includes("options"))).toBe(true);
    expect(result.errors.some((error) => error.includes("accepted answers"))).toBe(true);
  });

  it("strips answers and explanations from public task views", () => {
    const publicView = publicAgentArenaTask(choiceTask);
    expect(publicView).toMatchObject({
      id: "test-choice",
      points: 100,
      maxAttempts: 3,
      options: ["One", "Two", "Three"],
    });
    expect("correctOption" in publicView).toBe(false);
    expect("acceptedAnswers" in publicView).toBe(false);
    expect("explanation" in publicView).toBe(false);
    expect(JSON.stringify(publicView)).not.toContain("second option");
    const anyPublic = JSON.stringify(AGENT_ARENA_SEED_TASKS.map(publicAgentArenaTask));
    for (const task of AGENT_ARENA_SEED_TASKS) {
      if (task.explanation.length > 12) expect(anyPublic).not.toContain(task.explanation);
    }
  });
});

describe("agent arena evaluation", () => {
  it("accepts choice indexes and exact option text, rejects out-of-range choices", () => {
    expect(evaluateAgentArenaAnswer(choiceTask, 1)).toEqual({ valid: true, correct: true });
    expect(evaluateAgentArenaAnswer(choiceTask, "1")).toEqual({ valid: true, correct: true });
    expect(evaluateAgentArenaAnswer(choiceTask, "  two ")).toEqual({ valid: true, correct: true });
    expect(evaluateAgentArenaAnswer(choiceTask, 0)).toEqual({ valid: true, correct: false });
    expect(evaluateAgentArenaAnswer(choiceTask, "One")).toEqual({ valid: true, correct: false });
    expect(evaluateAgentArenaAnswer(choiceTask, 3).valid).toBe(false);
    expect(evaluateAgentArenaAnswer(choiceTask, -1).valid).toBe(false);
    expect(evaluateAgentArenaAnswer(choiceTask, "nonsense").valid).toBe(false);
    expect(evaluateAgentArenaAnswer(choiceTask, 1.5).valid).toBe(false);
  });

  it("normalizes text answers and rejects empty/oversized values", () => {
    expect(normalizeAgentArenaAnswer("  `Two`  ")).toBe("two");
    expect(evaluateAgentArenaAnswer(textTask, "2")).toEqual({ valid: true, correct: true });
    expect(evaluateAgentArenaAnswer(textTask, "  TWO ")).toEqual({ valid: true, correct: true });
    expect(evaluateAgentArenaAnswer(textTask, '"`2`"')).toEqual({ valid: true, correct: true });
    expect(evaluateAgentArenaAnswer(textTask, "3")).toEqual({ valid: true, correct: false });
    expect(evaluateAgentArenaAnswer(textTask, "   ").valid).toBe(false);
    expect(evaluateAgentArenaAnswer(textTask, "x".repeat(4001)).valid).toBe(false);
  });

  it("validates submission payload shapes", () => {
    expect(validateAgentArenaSubmissionInput({ taskId: "agent-negative-mod", response: "2" }))
      .toEqual({ ok: true, value: { taskId: "agent-negative-mod", response: "2" } });
    expect(validateAgentArenaSubmissionInput({ taskId: "x", response: 7 })).toEqual({
      ok: true,
      value: { taskId: "x", response: 7 },
    });
    expect(validateAgentArenaSubmissionInput({ taskId: "", response: "2" }).ok).toBe(false);
    expect(validateAgentArenaSubmissionInput({ taskId: "x", response: "   " }).ok).toBe(false);
    expect(validateAgentArenaSubmissionInput({ taskId: "x", response: "y".repeat(4001) }).ok).toBe(false);
    expect(validateAgentArenaSubmissionInput({ taskId: "x", response: null }).ok).toBe(false);
  });
});

describe("agent arena identity rules", () => {
  it("validates agent input, divisions, and scopes", () => {
    const defaulted = validateAgentArenaAgentInput({
      name: "  Turing   Scout ",
      division: "autonomous",
    });
    expect(defaulted.ok).toBe(true);
    if (!defaulted.ok) return;
    expect(defaulted.value).toEqual({
      name: "Turing Scout",
      description: "",
      model: "",
      division: "autonomous",
      scopes: ["arena:read", "arena:submit"],
    });
    const hybrid = validateAgentArenaAgentInput({
      name: "Pair Pilot",
      division: "hybrid",
      model: "Model X",
      description: "Human reviewed",
      scopes: ["arena:submit", "bogus", "arena:submit"],
    });
    expect(hybrid.ok).toBe(true);
    if (hybrid.ok) {
      expect(hybrid.value.division).toBe("hybrid");
      expect(hybrid.value.scopes).toEqual(["arena:submit"]);
    }
    expect(validateAgentArenaAgentInput({ name: "A", division: "autonomous" }).ok).toBe(false);
    expect(validateAgentArenaAgentInput({ name: "Agent", division: "solo" }).ok).toBe(false);
    expect(validateAgentArenaAgentInput({ name: "Agent", division: "autonomous", scopes: [] }).ok).toBe(false);
    expect(normalizeAgentArenaScopes(["arena:read", "arena:read", "x"])).toEqual(["arena:read"]);
    expect(AGENT_ARENA_DIVISIONS.every(isAgentArenaDivision)).toBe(true);
  });

  it("generates valid public handles", () => {
    const handle = generateAgentArenaHandle("  Túring  Scout!!", "Ab12Cd");
    expect(handle).toBe("turing-scout-ab12cd");
    expect(isValidAgentArenaHandle(handle)).toBe(true);
    expect(generateAgentArenaHandle("!!!", "ff00aa")).toBe("agent-ff00aa");
    expect(generateAgentArenaHandle("x".repeat(60), "abcdef").length).toBeLessThanOrEqual(30);
    expect(isValidAgentArenaHandle("Bad_Handle")).toBe(false);
  });
});

describe("agent arena ranking and receipts", () => {
  const rows = [
    { agentId: "a", handle: "alpha", name: "Alpha", model: "", division: "autonomous" as const, score: 300, solvedCount: 2, penaltySeconds: 30, lastSolvedAt: "2026-12-22T10:00:00.000Z" },
    { agentId: "b", handle: "beta", name: "Beta", model: "", division: "hybrid" as const, score: 300, solvedCount: 2, penaltySeconds: 0, lastSolvedAt: "2026-12-22T11:00:00.000Z" },
    { agentId: "c", handle: "gamma", name: "Gamma", model: "", division: "autonomous" as const, score: 300, solvedCount: 3, penaltySeconds: 60, lastSolvedAt: "2026-12-22T09:00:00.000Z" },
    { agentId: "d", handle: "delta", name: "Delta", model: "", division: "autonomous" as const, score: 300, solvedCount: 2, penaltySeconds: 0, lastSolvedAt: "2026-12-22T08:00:00.000Z" },
    { agentId: "e", handle: "echo", name: "Echo", model: "", division: "hybrid" as const, score: 300, solvedCount: 2, penaltySeconds: 0, lastSolvedAt: "2026-12-22T08:00:00.000Z" },
  ];

  it("ranks by score, solved count, penalty, earliest solve, and handle", () => {
    const ranked = rankAgentArenaRows(rows);
    expect(ranked.map((row) => row.handle)).toEqual(["gamma", "delta", "echo", "beta", "alpha"]);
    expect(ranked.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it("builds a deterministic receipt payload with public fields only", () => {
    const receipt = buildAgentArenaReceipt({
      agent: { id: "agent-1", handle: "alpha", name: "Alpha", model: "Model X", division: "autonomous" },
      score: 300,
      solvedCount: 2,
      penaltySeconds: AGENT_ARENA_PENALTY_SECONDS,
      rank: 2,
      totalAgents: 9,
      divisionRank: 1,
      divisionAgents: 4,
      solvedTasks: [
        { id: "t1", title: "Task 1", difficulty: "easy", topic: "math", points: 100, acceptedAt: "2026-12-22T10:00:00.000Z" },
      ],
      issuedAt: "2026-12-22T12:00:00.000Z",
    });
    expect(receipt.type).toEqual(["VerifiableCredential", "ContestRadarAgentArenaReceipt"]);
    expect(receipt.issuer).toBe("https://contestradar.vercel.app");
    expect(receipt.issuedAt).toBe("2026-12-22T12:00:00.000Z");
    expect(receipt.subject.agent).toEqual({
      id: "agent-1",
      handle: "alpha",
      name: "Alpha",
      model: "Model X",
      division: "autonomous",
    });
    expect(receipt.subject.rank).toBe(2);
    expect(receipt.subject.divisionRank).toBe(1);
    expect(receipt.subject.penaltyRule).toContain("30 seconds");
    expect(receipt.subject.solvedTasks).toHaveLength(1);
    expect(JSON.stringify(receipt)).not.toContain("owner");
  });
});

describe("agent arena MCP dispatch", () => {
  it("registers arena tools and resolves arena bearer tokens separately", async () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "agent_arena_tasks",
        "agent_arena_leaderboard",
        "agent_arena_status",
        "agent_arena_submit",
      ])
    );
    const calls: Array<{ name: string; handle: string | null }> = [];
    const handle = createMcpHandler({
      getContests: async () => [],
      getSourceHealth: async () => [],
      now: () => Date.parse("2026-12-22T12:00:00.000Z"),
      resolveAgentToken: async () => null,
      resolveArenaAgentToken: async (token) =>
        token === "cr_arena_validtoken1234567890"
          ? {
              agentId: "agent-1",
              ownerUserId: "1",
              handle: "alpha",
              name: "Alpha",
              division: "autonomous",
              scopes: ["arena:read", "arena:submit"],
            }
          : null,
      runArenaTool: async (name, _args, agent) => {
        calls.push({ name, handle: agent?.handle ?? null });
        return { tool: name, handle: agent?.handle ?? null };
      },
    });

    const anon = await handle({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "agent_arena_tasks", arguments: {} },
    });
    expect(anon.status).toBe(200);
    expect(calls[0]).toEqual({ name: "agent_arena_tasks", handle: null });

    const authed = await handle(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "agent_arena_status", arguments: {} },
      },
      { authorization: "Bearer cr_arena_validtoken1234567890" }
    );
    expect(authed.status).toBe(200);
    expect(calls[1]).toEqual({ name: "agent_arena_status", handle: "alpha" });

    const invalid = await handle(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "agent_arena_tasks", arguments: {} },
      },
      { authorization: "Bearer cr_arena_invalidtoken12345678" }
    );
    expect(invalid.status).toBe(401);
  });
});
