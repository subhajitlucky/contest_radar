import { describe, expect, it } from "vitest";
import { createMcpHandler, MCP_PROTOCOL_VERSION, MCP_TOOLS } from "./mcp";
import type { Contest } from "./contestService";

function contest(overrides: Partial<Contest> = {}): Contest {
  return {
    id: "cf-1",
    name: "Codeforces Round 1",
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime: "2026-12-20T14:00:00.000Z",
    endTime: "2026-12-20T16:00:00.000Z",
    duration: 120,
    type: "Div. 2",
    url: "https://codeforces.com/contest/1",
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...overrides,
  };
}

const now = Date.parse("2026-12-18T12:00:00.000Z");
const contests: Contest[] = [
  contest(),
  contest({
    id: "lc-1",
    name: "Weekly Contest 1",
    platform: "LeetCode",
    platformKey: "leetcode",
    startTime: "2026-12-20T15:00:00.000Z",
    endTime: "2026-12-20T16:30:00.000Z",
    duration: 90,
    url: "https://leetcode.com/contest/weekly-contest-1",
  }),
  contest({
    id: "ac-1",
    name: "AtCoder Beginner Contest 1",
    platform: "AtCoder",
    platformKey: "atcoder",
    startTime: "2026-12-25T12:00:00.000Z",
    endTime: "2026-12-25T13:40:00.000Z",
    duration: 100,
    url: "https://atcoder.jp/contests/abc001",
  }),
  contest({
    id: "out-1",
    name: "Too far away",
    platform: "CodeChef",
    platformKey: "codechef",
    startTime: "2027-01-20T12:00:00.000Z",
    endTime: "2027-01-20T14:00:00.000Z",
    duration: 120,
    url: "https://www.codechef.com/contests",
  }),
];

function handler() {
  return createMcpHandler({
    getContests: async () => contests,
    getSourceHealth: async () => [],
    now: () => now,
  });
}

describe("MCP endpoint handler", () => {
  it("rejects oversized JSON-RPC batches", async () => {
    const handle = handler();
    const batch = Array.from({ length: 21 }, (_, index) => ({
      jsonrpc: "2.0",
      id: index + 1,
      method: "ping",
    }));
    const response = await handle(batch);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: { code: -32600, message: expect.stringContaining("Batch too large") },
    });
  });

  it("handles initialize, ping, and notifications", async () => {
    const handle = handler();
    const init = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(init.status).toBe(200);
    expect(init.body).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: { protocolVersion: MCP_PROTOCOL_VERSION, serverInfo: { name: "contestradar" } },
    });
    const notification = await handle({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notification).toEqual({ status: 202, body: null });
    const ping = await handle({ jsonrpc: "2.0", id: 2, method: "ping" });
    expect(ping.body).toMatchObject({ id: 2, result: {} });
  });

  it("lists the built-in tools", async () => {
    const response = await handler()({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const result = (response.body as { result: { tools: Array<{ name: string }> } }).result;
    expect(result.tools.map((tool) => tool.name)).toEqual(MCP_TOOLS.map((tool) => tool.name));
  });

  it("calls upcoming_contests with platform, days, and limit filters", async () => {
    const response = await handler()({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "upcoming_contests",
        arguments: { platforms: ["codeforces", "leetcode", "atcoder"], days: 7, limit: 2 },
      },
    });
    const content = (response.body as { result: { content: Array<{ text: string }> } }).result.content[0].text;
    const parsed = JSON.parse(content);
    expect(parsed.windowDays).toBe(7);
    expect(parsed.totalInWindow).toBe(3);
    expect(parsed.count).toBe(2);
    expect(parsed.contests.map((item: { id: string }) => item.id)).toEqual(["cf-1", "lc-1"]);
  });

  it("finds clashes and suggests a clash-free set", async () => {
    const response = await handler()({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "find_clashes", arguments: { days: 7 } },
    });
    const content = (response.body as { result: { content: Array<{ text: string }> } }).result.content[0].text;
    const parsed = JSON.parse(content);
    expect(parsed.contestCount).toBe(3);
    expect(parsed.clashCount).toBe(1);
    expect(parsed.clashes[0].overlapMinutes).toBe(60);
    expect(parsed.clashFreeCount).toBe(2);
  });

  it("builds a clash-free Timefold plan with guardrails", async () => {
    const response = await handler()({
      jsonrpc: "2.0",
      id: 51,
      method: "tools/call",
      params: {
        name: "timefold_plan",
        arguments: {
          timeZone: "UTC",
          days: 14,
          platforms: ["codeforces", "leetcode", "atcoder"],
          weeklyCap: 2,
          dailyMinutes: 180,
          maxPerDay: 1,
          upsolveMinutes: 30,
          sleepGuard: false,
        },
      },
    });
    const content = (response.body as { result: { content: Array<{ text: string }>; isError?: boolean } }).result;
    expect(content.isError).toBeFalsy();
    const parsed = JSON.parse(content.content[0].text);
    expect(parsed.options.timeZone).toBe("UTC");
    expect(parsed.options.platforms).toEqual(["codeforces", "leetcode", "atcoder"]);
    expect(parsed.summary.selectedCount).toBeGreaterThanOrEqual(1);
    expect(parsed.summary.clashesDodged).toBeGreaterThanOrEqual(1);
    expect(parsed.summary.plannedLabel).toMatch(/\d/);
    expect(Array.isArray(parsed.weeks)).toBe(true);
    const planned = parsed.weeks.flatMap((week: { planned: unknown[] }) => week.planned);
    expect(planned).toHaveLength(parsed.summary.selectedCount);
    expect(parsed.skipped.some((item: { reason: string }) => item.reason === "overlap")).toBe(true);
  });

  it("rejects an invalid Timefold timezone", async () => {
    const response = await handler()({
      jsonrpc: "2.0",
      id: 52,
      method: "tools/call",
      params: {
        name: "timefold_plan",
        arguments: { timeZone: "Not/AZone" },
      },
    });
    const result = (response.body as { result: { isError: boolean; content: Array<{ text: string }> } }).result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("timeZone");
  });

  it("returns tool-level validation errors for bad arguments", async () => {
    const badPlatform = await handler()({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "upcoming_contests", arguments: { platforms: ["no-such"] } },
    });
    expect((badPlatform.body as { result: { isError: boolean } }).result.isError).toBe(true);
    const badDays = await handler()({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "upcoming_contests", arguments: { days: 99 } },
    });
    expect((badDays.body as { result: { isError: boolean } }).result.isError).toBe(true);
  });

  it("rejects unknown tools and methods with JSON-RPC errors", async () => {
    const unknownTool = await handler()({
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "nope" },
    });
    expect(unknownTool.body).toMatchObject({ error: { code: -32602 } });
    const unknownMethod = await handler()({ jsonrpc: "2.0", id: 9, method: "nope" });
    expect(unknownMethod.body).toMatchObject({ error: { code: -32601 } });
  });
});

describe("MCP authenticated personal tools", () => {
  const agent = {
    tokenId: "token-1",
    userId: "user-1",
    email: "user@example.com",
    name: "Test agent",
    scopes: ["profile:read" as const, "upsolve:write" as const],
  };

  it("requires a token for personal tools", async () => {
    const response = await handler()({
      jsonrpc: "2.0",
      id: 20,
      method: "tools/call",
      params: { name: "weekly_brief", arguments: {} },
    });
    const result = (response.body as { result: { isError: boolean; content: Array<{ text: string }> } }).result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Authentication required");
  });

  it("rejects invalid bearer tokens with 401", async () => {
    const handle = createMcpHandler({
      getContests: async () => contests,
      getSourceHealth: async () => [],
      now: () => now,
      resolveAgentToken: async () => null,
    });
    const response = await handle(
      { jsonrpc: "2.0", id: 21, method: "tools/list" },
      { authorization: "Bearer cr_agent_invalidtoken" },
    );
    expect(response.status).toBe(401);
  });

  it("runs personal tools with a resolved agent token", async () => {
    let receivedAgent: unknown = null;
    let receivedName = "";
    const handle = createMcpHandler({
      getContests: async () => contests,
      getSourceHealth: async () => [],
      now: () => now,
      resolveAgentToken: async (token) => (token === "cr_agent_validtoken" ? agent : null),
      runPersonalTool: async (name, args, context) => {
        receivedName = name;
        receivedAgent = { context, args };
        return { ok: true, items: [] };
      },
    });
    const response = await handle(
      {
        jsonrpc: "2.0",
        id: 22,
        method: "tools/call",
        params: { name: "upsolve_list", arguments: { status: "todo" } },
      },
      { authorization: "Bearer cr_agent_validtoken" },
    );
    expect(response.status).toBe(200);
    const result = (response.body as { result: { isError: boolean; content: Array<{ text: string }> } }).result;
    expect(result.isError).toBeFalsy();
    expect(receivedName).toBe("upsolve_list");
    expect(receivedAgent).toEqual({ context: agent, args: { status: "todo" } });
  });
});
