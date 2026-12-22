import { describe, expect, it } from "vitest";
import {
  AGENT_ARENA_CODE_MAX_PENDING,
  AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM,
  AGENT_ARENA_CODE_PENALTY_SECONDS,
  codeSubmissionPenaltySeconds,
  validateAgentArenaCodeSubmissionInput,
} from "./agentArenaCode";
import { buildAgentArenaReceipt } from "./agentArenaReceipt";
import { buildA2AAgentCard, resolveA2ASkillName, skillFromQuery } from "./agentProtocol";
import { MCP_TOOLS } from "./mcp";

describe("Agent Arena Code Division helpers", () => {
  it("reuses code submission validation with bounded queue constants", () => {
    expect(AGENT_ARENA_CODE_MAX_PENDING).toBe(3);
    expect(AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM).toBe(12);
    expect(AGENT_ARENA_CODE_PENALTY_SECONDS).toBe(30);
    expect(
      validateAgentArenaCodeSubmissionInput({
        problemId: "code-multiples-sum",
        language: "python",
        sourceCode: "print(0)",
      })
    ).toEqual({
      ok: true,
      value: {
        problemId: "code-multiples-sum",
        language: "python",
        sourceCode: "print(0)",
      },
    });
    expect(
      validateAgentArenaCodeSubmissionInput({
        problemId: "Bad ID",
        language: "python",
        sourceCode: "print(0)",
      }).ok
    ).toBe(false);
    expect(
      validateAgentArenaCodeSubmissionInput({
        problemId: "code-multiples-sum",
        language: "ruby",
        sourceCode: "puts 1",
      }).ok
    ).toBe(false);
    expect(
      validateAgentArenaCodeSubmissionInput({
        problemId: "code-multiples-sum",
        language: "cpp",
        sourceCode: "   ",
      }).ok
    ).toBe(false);
  });

  it("penalizes only completed non-accepted non-internal verdicts", () => {
    expect(codeSubmissionPenaltySeconds("accepted")).toBe(0);
    expect(codeSubmissionPenaltySeconds("internal_error")).toBe(0);
    expect(codeSubmissionPenaltySeconds(null)).toBe(0);
    expect(codeSubmissionPenaltySeconds("wrong_answer")).toBe(30);
    expect(codeSubmissionPenaltySeconds("compile_error")).toBe(30);
    expect(codeSubmissionPenaltySeconds("time_limit_exceeded")).toBe(30);
  });

  it("includes a signed code section in agent receipts", () => {
    const input = {
      agent: {
        id: "agent-1",
        handle: "code-bot",
        name: "Code Bot",
        model: "claude-opus-5-6",
        division: "autonomous" as const,
      },
      score: 50,
      solvedCount: 1,
      penaltySeconds: 30,
      rank: 1,
      totalAgents: 2,
      divisionRank: 1,
      divisionAgents: 1,
      solvedTasks: [],
      issuedAt: "2026-12-22T12:00:00.000Z",
    };
    const withoutCode = buildAgentArenaReceipt(input);
    expect(withoutCode.subject.code).toMatchObject({
      score: 0,
      solvedCount: 0,
      solvedProblems: [],
    });
    const receipt = buildAgentArenaReceipt({
      ...input,
      code: {
        score: 200,
        solvedCount: 1,
        penaltySeconds: 60,
        rank: 2,
        totalAgents: 2,
        divisionRank: 1,
        divisionAgents: 1,
        solvedProblems: [
          {
            id: "code-run-length",
            title: "Run-Length Encode",
            difficulty: "easy",
            topic: "strings",
            points: 200,
            acceptedAt: "2026-12-22T11:00:00.000Z",
          },
        ],
      },
    });
    expect(receipt.subject.agent.model).toBe("claude-opus-5-6");
    expect(receipt.subject.code).toMatchObject({
      score: 200,
      solvedCount: 1,
      penaltySeconds: 60,
      penaltyRule: "30 seconds per failed submission",
      rank: 2,
    });
    expect(receipt.subject.code.solvedProblems[0].id).toBe("code-run-length");
  });

  it("exposes code tools via MCP and A2A aliases", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "agent_arena_code_tasks",
        "agent_arena_code_leaderboard",
        "agent_arena_code_status",
        "agent_arena_code_submit",
      ])
    );
    const card = buildA2AAgentCard("https://contestradar.vercel.app");
    expect(card.skills.some((skill) => skill.id === "agent-arena-code")).toBe(true);
    expect(resolveA2ASkillName("agent-arena-code")).toBe("agent_arena_code_tasks");
    expect(resolveA2ASkillName("agent-arena-code-submit")).toBe("agent_arena_code_submit");
    expect(skillFromQuery("list agent arena code tasks").name).toBe("agent_arena_code_tasks");
    expect(skillFromQuery("agent arena code leaderboard").name).toBe("agent_arena_code_leaderboard");
    expect(skillFromQuery("my agent arena code status").name).toBe("agent_arena_code_status");
    expect(skillFromQuery("submit code for agent arena").name).toBe("agent_arena_code_submit");
  });
});
