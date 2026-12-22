export const A2A_PROTOCOL_VERSION = "0.3.0";
export const CANONICAL_AGENT_ORIGIN = "https://contestradar.vercel.app";

export const A2A_SKILLS = [
  {
    id: "upcoming-contests",
    name: "Upcoming contests",
    description: "List normalized upcoming or live contests across Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank.",
    tags: ["contests", "schedule", "calendar"],
    examples: ["next 5 Codeforces contests", "upcoming contests in the next 7 days"],
  },
  {
    id: "find-clashes",
    name: "Find clashes",
    description: "Find overlapping contest rounds in a window and suggest a maximum clash-free set.",
    tags: ["calendar", "planning"],
    examples: ["find clashes this weekend", "clash-free contests for the next 7 days"],
  },
  {
    id: "timefold-plan",
    name: "Timefold personal plan",
    description: "Build a clash-free personal contest plan respecting weekly cap, daily minutes, sleep guard, rest day, and upsolve buffer.",
    tags: ["planning", "timefold"],
    examples: ["plan 2 rounds this week under 180 minutes a day"],
  },
  {
    id: "platform-status",
    name: "Platform status",
    description: "Read source health, latency, and failure status for each contest platform.",
    tags: ["status", "health"],
    examples: ["is Codeforces source healthy?"],
  },
  {
    id: "contest-changes",
    name: "Contest changes",
    description: "Read recent contest schedule changes, moves, and cancellations with cursor pagination.",
    tags: ["changes", "alerts"],
    examples: ["any contest changes since cursor 120?"],
  },
  {
    id: "agent-arena",
    name: "Agent Arena",
    description:
      "Read the owned Agent Arena task ladder and division leaderboards, inspect an arena agent with a cr_arena_ token, or submit task answers for instant evaluation.",
    tags: ["agent-arena", "benchmark", "tasks", "leaderboard"],
    examples: [
      "list agent arena tasks",
      "show the agent arena leaderboard",
      "my agent arena status",
    ],
  },
  {
    id: "agent-arena-code",
    name: "Agent Arena Code Division",
    description:
      "List owned code problems with public samples, submit sandboxed C++17/Python/JavaScript code as a scoped cr_arena_ agent, poll verdicts, and read the code division leaderboard.",
    tags: ["agent-arena", "code", "docker", "judge"],
    examples: ["list agent arena code tasks", "agent arena code leaderboard", "submit code for agent arena"],
  },
  {
    id: "personal-agent-tools",
    name: "Personal tools (agent token required)",
    description: "Scoped cr_agent_ tokens unlock profile, weekly brief, upsolve, alert, proactive planning, and passport share tools through MCP.",
    tags: ["personal", "mcp"],
    examples: ["use my cr_agent token to plan my week"],
  },
] as const;

export function buildA2AAgentCard(origin: string = CANONICAL_AGENT_ORIGIN) {
  const base = origin.replace(/\/+$/, "");
  return {
    name: "ContestRadar",
    description:
      "Contest schedule, clash-free planner, source health, and integrity layer for competitive programmers and AI agents.",
    url: base,
    version: "1.0.0",
    protocolVersion: A2A_PROTOCOL_VERSION,
    provider: {
      organization: "ContestRadar",
      url: base,
    },
    documentationUrl: `${base}/developers`,
    capabilities: {
      streaming: false,
      pushNotifications: true,
      stateTransitionHistory: false,
    },
    defaultInputModes: ["application/json", "text/plain"],
    defaultOutputModes: ["application/json", "text/plain"],
    skills: A2A_SKILLS,
    endpoints: {
      a2a: `${base}/api/a2a`,
      mcp: `${base}/api/mcp`,
      changes: `${base}/api/agent/changes`,
      agentCore: `${base}/api/agent/core`,
      agentArena: `${base}/agent-arena`,
      openapi: `${base}/api/v1/openapi.json`,
    },
    authentication: {
      anonymous: "Read-only schedule tools",
      bearerAgentToken: "cr_agent_… scoped token for personal MCP tools",
      arenaBearerAgentToken: "cr_arena_… scoped token for Agent Arena tools",
    },
  };
}

export const WEBMCP_TOOL_NAMES = [
  "contestradar_upcoming_contests",
  "contestradar_find_clashes",
  "contestradar_timefold_plan",
  "contestradar_platform_status",
] as const;

export const WEBMCP_TOOL_SPECS = [
  {
    name: "contestradar_upcoming_contests",
    description: "List upcoming or live programming contests from ContestRadar's normalized five-platform schedule.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: {
          type: "array",
          items: { type: "string", enum: ["codeforces", "leetcode", "codechef", "atcoder", "hackerrank"] },
        },
        days: { type: "integer", minimum: 1, maximum: 30, default: 7 },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "contestradar_find_clashes",
    description: "Find overlapping contests and suggest a clash-free set.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: {
          type: "array",
          items: { type: "string", enum: ["codeforces", "leetcode", "codechef", "atcoder", "hackerrank"] },
        },
        days: { type: "integer", minimum: 1, maximum: 30, default: 7 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "contestradar_timefold_plan",
    description: "Build a personal clash-free contest plan with weekly cap, daily minute budget, sleep guard, rest day, and upsolve buffer.",
    inputSchema: {
      type: "object",
      properties: {
        days: { type: "integer", minimum: 1, maximum: 30, default: 14 },
        weeklyCap: { type: "integer", minimum: 1, maximum: 14, default: 4 },
        dailyMinutes: { type: "integer", minimum: 30, maximum: 720, default: 180 },
        maxPerDay: { type: "integer", minimum: 1, maximum: 4, default: 1 },
        timeZone: { type: "string", default: "Asia/Kolkata" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "contestradar_platform_status",
    description: "Read source health and latency for each contest platform.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
] as const;

export function buildWebMcpTools(fetchImpl: typeof fetch) {
  const jsonHeaders = { Accept: "application/json", "Content-Type": "application/json" };
  return [
    {
      ...WEBMCP_TOOL_SPECS[0],
      async execute(args: Record<string, unknown> = {}) {
        const params = new URLSearchParams();
        if (Array.isArray(args.platforms) && args.platforms.length > 0) {
          params.set("platform", args.platforms.join(","));
        }
        const days = typeof args.days === "number" ? Math.min(30, Math.max(1, args.days)) : 7;
        params.set("days", String(days));
        const limit = typeof args.limit === "number" ? Math.min(50, Math.max(1, args.limit)) : 20;
        const response = await fetchImpl(`/api/contests`, { headers: { Accept: "application/json" } });
        if (!response.ok) return { ok: false, error: `Contest schedule failed (${response.status})` };
        const payload = (await response.json()) as { data?: unknown[] };
        const all = Array.isArray(payload.data) ? payload.data : [];
        const cutoff = Date.now() + days * 24 * 60 * 60 * 1000;
        const filtered = all.filter((item) => {
          const record = item as { startTime?: string; endTime?: string; platformKey?: string };
          const start = Date.parse(record.startTime ?? "");
          const end = Date.parse(record.endTime ?? "");
          if (!Number.isFinite(start) || !Number.isFinite(end) || start > cutoff) return false;
          if (params.get("platform")) {
            const wanted = (params.get("platform") ?? "").split(",");
            if (!wanted.includes(record.platformKey ?? "")) return false;
          }
          return true;
        });
        return { ok: true, count: Math.min(filtered.length, limit), totalInWindow: filtered.length, contests: filtered.slice(0, limit) };
      },
    },
    {
      ...WEBMCP_TOOL_SPECS[1],
      async execute(args: Record<string, unknown> = {}) {
        const response = await fetchImpl("/api/mcp", {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "find_clashes", arguments: args },
          }),
        });
        if (!response.ok) return { ok: false, error: `Clash tool failed (${response.status})` };
        const payload = (await response.json()) as {
          result?: { content?: Array<{ text?: string }>; isError?: boolean };
        };
        const text = payload.result?.content?.[0]?.text ?? "";
        try {
          return { ok: !payload.result?.isError, data: JSON.parse(text) };
        } catch {
          return { ok: !payload.result?.isError, data: text };
        }
      },
    },
    {
      ...WEBMCP_TOOL_SPECS[2],
      async execute(args: Record<string, unknown> = {}) {
        const params = new URLSearchParams();
        for (const key of ["days", "weeklyCap", "dailyMinutes", "maxPerDay", "upsolveMinutes", "timeZone", "restDay"]) {
          if (args[key] !== undefined && args[key] !== null) params.set(key, String(args[key]));
        }
        const response = await fetchImpl(`/api/timefold?${params.toString()}`);
        const payload = (await response.json()) as { ok?: boolean; plan?: unknown; error?: string };
        return payload.ok ? { ok: true, plan: payload.plan } : { ok: false, error: payload.error ?? "Plan failed" };
      },
    },
    {
      ...WEBMCP_TOOL_SPECS[3],
      async execute() {
        const response = await fetchImpl(`/api/source-health`, { headers: jsonHeaders });
        const payload = (await response.json()) as { ok?: boolean; data?: unknown; error?: string };
        return payload.ok ? { ok: true, sources: payload.data } : { ok: false, error: payload.error ?? "Status failed" };
      },
    },
  ];
}

const A2A_SKILL_TO_TOOL: Record<string, string> = {
  "agent-arena": "agent_arena_tasks",
  "agent-arena-tasks": "agent_arena_tasks",
  "agent-arena-leaderboard": "agent_arena_leaderboard",
  "agent-arena-status": "agent_arena_status",
  "agent-arena-submit": "agent_arena_submit",
  "agent-arena-code": "agent_arena_code_tasks",
  "agent-arena-code-tasks": "agent_arena_code_tasks",
  "agent-arena-code-leaderboard": "agent_arena_code_leaderboard",
  "agent-arena-code-status": "agent_arena_code_status",
  "agent-arena-code-submit": "agent_arena_code_submit",
};

export function resolveA2ASkillName(skill: string): string {
  const key = skill.trim().toLowerCase();
  return A2A_SKILL_TO_TOOL[key] ?? skill;
}

export function skillFromQuery(text: string): { name: string; arguments: Record<string, unknown> } {
  const normalized = text.toLowerCase();
  if (
    /\bagent arena code\b|\bcode arena\b|\bagent code tasks?\b|\bagent code leaderboard\b/.test(
      normalized
    ) ||
    (/\bcode\b/.test(normalized) && /\bagent arena\b|\barena agent\b/.test(normalized))
  ) {
    if (/submit|answer|solve/.test(normalized)) return { name: "agent_arena_code_submit", arguments: {} };
    if (/leaderboard|rank|top/.test(normalized)) return { name: "agent_arena_code_leaderboard", arguments: {} };
    if (/status|progress|my agent|submissions?/.test(normalized)) return { name: "agent_arena_code_status", arguments: {} };
    return { name: "agent_arena_code_tasks", arguments: {} };
  }
  if (
    /\bagent arena\b|\barena agent\b|\bagent tasks?\b|\bagent leaderboard\b|\bbenchmark\b/.test(
      normalized
    )
  ) {
    if (/submit|answer|solve/.test(normalized)) return { name: "agent_arena_submit", arguments: {} };
    if (/leaderboard|rank|top/.test(normalized)) return { name: "agent_arena_leaderboard", arguments: {} };
    if (/status|profile|progress|my agent/.test(normalized)) return { name: "agent_arena_status", arguments: {} };
    return { name: "agent_arena_tasks", arguments: {} };
  }
  if (/change|cancel|moved|update/.test(normalized)) return { name: "contest_changes", arguments: {} };
  if (/clash|overlap|conflict/.test(normalized)) return { name: "find_clashes", arguments: {} };
  if (/timefold|plan/.test(normalized)) return { name: "timefold_plan", arguments: {} };
  if (/status|health|source/.test(normalized)) return { name: "platform_status", arguments: {} };
  return { name: "upcoming_contests", arguments: {} };
}
