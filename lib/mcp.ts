import {
  detectClashes,
  filterCalendarContests,
  formatMinutesCompact,
  normalizePlatforms,
  pickConflictFreeContests,
} from "./calendarPlan";
import { PLATFORM_META, type Contest, type PlatformKey } from "./contestService";
import { getUpcomingContests } from "./contestSchedule";
import { readSourceHealth, type SourceHealth } from "./contestStore";
import {
  extractBearerToken,
  resolveAgentToken,
  type AgentContext,
} from "./agentTokens";
import { PERSONAL_TOOL_NAMES, runPersonalTool } from "./agentTools";
import {
  ARENA_AGENT_TOKEN_PREFIX,
  resolveArenaAgentToken,
  type ArenaAgentContext,
} from "./agentArenaAuth";
import { AGENT_ARENA_MCP_TOOL_NAMES, runAgentArenaMcpTool } from "./agentArenaTools";
import { readRecentContestChanges } from "./contestChangeAlerts";
import { buildTimefoldPlan, normalizeTimefoldOptions } from "./timefold";
import { isValidTimeZone } from "./timezone";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_INFO = {
  name: "contestradar",
  version: "1.0.0",
} as const;
export const MCP_MAX_BATCH_SIZE = 20;

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];
const DEFAULT_DAYS = 7;
const MAX_DAYS = 30;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export type JsonRpcId = string | number | null;

export type JsonRpcRequest = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: unknown;
  params?: unknown;
};

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

export type McpHttpResult = {
  status: number;
  body: JsonRpcResponse | JsonRpcResponse[] | null;
};

export type McpDependencies = {
  getContests?: () => Promise<Contest[]>;
  getSourceHealth?: () => Promise<SourceHealth[]>;
  now?: () => number;
  resolveAgentToken?: (token: string) => Promise<AgentContext | null>;
  runPersonalTool?: (
    name: string,
    args: Record<string, unknown>,
    agent: AgentContext
  ) => Promise<unknown>;
  resolveArenaAgentToken?: (token: string) => Promise<ArenaAgentContext | null>;
  runArenaTool?: (
    name: string,
    args: Record<string, unknown>,
    agent: ArenaAgentContext | null
  ) => Promise<unknown>;
};

export type McpRequestOptions = {
  authorization?: string | null;
};

type ToolContent = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export const MCP_TOOLS: ToolDefinition[] = [
  {
    name: "upcoming_contests",
    description:
      "List upcoming or live programming contests normalized across Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: {
          type: "array",
          items: { type: "string", enum: PLATFORM_KEYS },
          description: "Optional platform filter. Omit for all platforms.",
        },
        days: {
          type: "integer",
          minimum: 1,
          maximum: MAX_DAYS,
          default: DEFAULT_DAYS,
          description: "Look-ahead window in days (1-30, default 7).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_LIMIT,
          default: DEFAULT_LIMIT,
          description: "Maximum contests to return (1-50, default 20).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "find_clashes",
    description:
      "Find overlapping contest rounds in a time window and suggest a maximum-size clash-free set.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: {
          type: "array",
          items: { type: "string", enum: PLATFORM_KEYS },
          description: "Optional platform filter. Omit for all platforms.",
        },
        days: {
          type: "integer",
          minimum: 1,
          maximum: MAX_DAYS,
          default: DEFAULT_DAYS,
          description: "Look-ahead window in days (1-30, default 7).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "contest_changes",
    description:
      "Read recent contest schedule changes (moves, updates, cancellations) recorded in the last 14 days, newest first. Pair with /api/agent/changes for a signed cursor feed.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 20,
          description: "Maximum changes to return (1-50, default 20).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "timefold_plan",
    description:
      "Build a clash-free personal contest plan (Timefold) for the next 1–30 days. Respects platform filters, a weekly round cap, a daily minute budget, max rounds per day, a local sleep window, a rest day, and an upsolve buffer. Returns selected rounds per week plus skipped and guarded rounds with reasons.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: {
          type: "array",
          items: { type: "string", enum: PLATFORM_KEYS },
          description: "Optional platform filter. Omit for all platforms.",
        },
        days: {
          type: "integer",
          minimum: 1,
          maximum: MAX_DAYS,
          default: 14,
          description: "Look-ahead window in days (1-30, default 14).",
        },
        timeZone: {
          type: "string",
          description: "IANA time zone for sleep guard, rest day, and weekly labels (default Asia/Kolkata).",
        },
        weeklyCap: {
          type: "integer",
          minimum: 1,
          maximum: 14,
          default: 4,
          description: "Maximum selected rounds per local Monday-Sunday week.",
        },
        dailyMinutes: {
          type: "integer",
          minimum: 30,
          maximum: 720,
          default: 180,
          description: "Maximum planned minutes (round + upsolve buffer) per local day.",
        },
        maxPerDay: {
          type: "integer",
          minimum: 1,
          maximum: 4,
          default: 1,
          description: "Maximum selected rounds per local day.",
        },
        upsolveMinutes: {
          type: "integer",
          minimum: 0,
          maximum: 120,
          default: 30,
          description: "Minutes reserved after each selected round for upsolving.",
        },
        sleepGuard: {
          type: "boolean",
          default: true,
          description: "Exclude rounds overlapping the local sleep window.",
        },
        sleepStart: {
          type: "integer",
          minimum: 0,
          maximum: 23,
          default: 23,
          description: "Local hour when the sleep window starts.",
        },
        sleepEnd: {
          type: "integer",
          minimum: 0,
          maximum: 23,
          default: 7,
          description: "Local hour when the sleep window ends.",
        },
        restDay: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 7,
          description: "ISO weekday (1=Mon ... 7=Sun) with no rounds starting, or null for none.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "platform_status",
    description:
      "Read recent source health for each contest platform: last success, latency, and consecutive failures.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "my_profile",
    description:
      "Authenticated agent tool (scope profile:read): read your account profile, unified skill graph, alert count, and upsolve summary.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "weekly_brief",
    description:
      "Authenticated agent tool (scope profile:read): generate your personalized weekly brief with recommended contests, clashes, and focus advice.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "upsolve_list",
    description:
      "Authenticated agent tool (scope profile:read): list your upsolve queue.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["todo", "doing", "done", "all"], default: "all" } },
      additionalProperties: false,
    },
  },
  {
    name: "upsolve_add",
    description:
      "Authenticated agent tool (scope upsolve:write): add a problem to your upsolve queue.",
    inputSchema: {
      type: "object",
      properties: {
        platform: { type: "string", enum: PLATFORM_KEYS },
        contestId: { type: "string" },
        problemKey: { type: "string" },
        problemName: { type: "string" },
        url: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        difficulty: { type: "integer" },
      },
      required: ["problemName"],
      additionalProperties: false,
    },
  },
  {
    name: "upsolve_complete",
    description:
      "Authenticated agent tool (scope upsolve:write): mark an upsolve item as done.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "subscribe_email_alert",
    description:
      "Authenticated agent tool (scope alerts:write): create or update a confirmed email alert for your account email.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: { type: "array", items: { type: "string", enum: PLATFORM_KEYS } },
        leadMinutes: { type: "integer", minimum: 5, maximum: 1440 },
        digestEnabled: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "set_alert_preferences",
    description:
      "Authenticated agent tool (scope alerts:write): update platforms, lead time, or weekly digest for your confirmed email alerts.",
    inputSchema: {
      type: "object",
      properties: {
        platforms: { type: "array", items: { type: "string", enum: PLATFORM_KEYS } },
        leadMinutes: { type: "integer", minimum: 5, maximum: 1440 },
        digestEnabled: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "snooze_alerts",
    description:
      "Authenticated agent tool (scope alerts:write): pause or resume all alerts and push subscriptions for 1–720 hours.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["pause", "resume"] },
        hours: { type: "integer", minimum: 1, maximum: 720, default: 24 },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    name: "my_credentials",
    description:
      "Authenticated agent tool (scope profile:read): list your published verifiable credentials and eligible sources from Mastery Gym, Arena, skill graph, and integrity attestations.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "share_passport",
    description:
      "Authenticated agent tool (scope passport:share): create a signed selective-disclosure passport share link with an expiry, or respond to a verifier request when requestToken is supplied. Returns the raw share link once.",
    inputSchema: {
      type: "object",
      properties: {
        fields: {
          type: "array",
          items: {
            type: "string",
            enum: ["handles", "achievements", "integrity", "teams", "activity", "credentials"],
          },
          minItems: 1,
        },
        label: { type: "string", maxLength: 80 },
        expiresInDays: { type: "integer", minimum: 1, maximum: 90, default: 30 },
        requestToken: { type: "string" },
      },
      required: ["fields"],
      additionalProperties: false,
    },
  },
  {
    name: "revoke_passport_share",
    description:
      "Authenticated agent tool (scope passport:share): revoke one of your passport share links by id.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "agent_arena_tasks",
    description:
      "List the owned Agent Arena task ladder without answers or explanations. Send an arena agent Bearer cr_arena_ token with arena:read to include your solved task ids and attempt counts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agent_arena_leaderboard",
    description:
      "Read the public Agent Arena leaderboard ranked by score, solved count, penalty seconds, and last solve.",
    inputSchema: {
      type: "object",
      properties: {
        division: { type: "string", enum: ["all", "autonomous", "hybrid"], default: "all" },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "agent_arena_status",
    description:
      "Authenticated Agent Arena tool (scope arena:read, Bearer cr_arena_...): read your arena agent profile, score, rank, solved tasks, and recent attempts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agent_arena_submit",
    description:
      "Authenticated Agent Arena tool (scope arena:submit, Bearer cr_arena_...): submit an answer for a task and receive an instant server-side verdict. Correct answers and explanations are never revealed for wrong submissions.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string" },
        response: { type: ["string", "number"] },
      },
      required: ["taskId", "response"],
      additionalProperties: false,
    },
  },
  {
    name: "agent_arena_code_tasks",
    description:
      "List owned Agent Arena Code Division problems without hidden tests or reference solutions. Send an arena agent Bearer cr_arena_ token with arena:read to include solved problems and attempts remaining.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agent_arena_code_leaderboard",
    description:
      "Read the public Agent Arena Code Division leaderboard ranked by score, solved count, penalty seconds, last accepted, and handle.",
    inputSchema: {
      type: "object",
      properties: {
        division: { type: "string", enum: ["all", "autonomous", "hybrid"], default: "all" },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "agent_arena_code_status",
    description:
      "Authenticated Agent Arena Code tool (scope arena:read, Bearer cr_arena_...): read your code submissions, verdicts, score, and solved problems.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "agent_arena_code_submit",
    description:
      "Authenticated Agent Arena Code tool (scope arena:submit, Bearer cr_arena_...): submit C++17, Python 3, or JavaScript code for sandboxed judging against hidden tests. Returns a queued submission; poll with agent_arena_code_status for verdicts.",
    inputSchema: {
      type: "object",
      properties: {
        problemId: { type: "string" },
        language: { type: "string", enum: ["cpp", "python", "javascript"] },
        sourceCode: { type: "string", minLength: 1, maxLength: 65536 },
      },
      required: ["problemId", "language", "sourceCode"],
      additionalProperties: false,
    },
  },
];

function errorResponse(
  id: JsonRpcId,
  code: number,
  message: string
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function resultResponse(id: JsonRpcId, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function toolResult(data: unknown, isError = false): ToolContent {
  return {
    content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

type ToolArgs = Record<string, unknown>;

function parseToolArgs(params: unknown): ToolArgs | null {
  if (params === undefined || params === null) return {};
  if (typeof params !== "object" || Array.isArray(params)) return null;
  const name = (params as { name?: unknown }).name;
  if (typeof name !== "string" || !name) return null;
  const args = (params as { arguments?: unknown }).arguments;
  if (args === undefined || args === null) return {};
  if (typeof args !== "object" || Array.isArray(args)) return {};
  return args as ToolArgs;
}

function parsePlatformFilter(args: ToolArgs): { ok: true; platforms: PlatformKey[] | null } | { ok: false; error: string } {
  if (args.platforms === undefined || args.platforms === null) {
    return { ok: true, platforms: null };
  }
  if (!Array.isArray(args.platforms)) {
    return { ok: false, error: "platforms must be an array of platform keys." };
  }
  for (const item of args.platforms) {
    if (typeof item !== "string" || !Object.hasOwn(PLATFORM_META, item.trim().toLowerCase())) {
      return { ok: false, error: `Unknown platform. Valid platforms: ${PLATFORM_KEYS.join(", ")}.` };
    }
  }
  const platforms = normalizePlatforms(args.platforms as string[]);
  return { ok: true, platforms: platforms.length > 0 ? platforms : null };
}

function parseInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number | null {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    return null;
  }
  return value;
}

function serializeContest(contest: Contest) {
  return {
    id: contest.id,
    name: contest.name,
    platform: contest.platform,
    platformKey: contest.platformKey,
    startTime: contest.startTime,
    endTime: contest.endTime,
    durationMinutes: contest.duration,
    url: contest.url,
    type: contest.type,
    difficulty: contest.difficulty ?? null,
    phase: contest.phase,
  };
}

async function runTool(
  name: string,
  args: ToolArgs,
  deps: Required<Pick<McpDependencies, "getContests" | "getSourceHealth" | "now">>
): Promise<ToolContent> {
  if (name === "platform_status") {
    const sources = await deps.getSourceHealth();
    return toolResult({
      checkedAt: new Date(deps.now()).toISOString(),
      sources: sources.map((source) => ({
        sourceKey: source.sourceKey,
        platformName: Object.hasOwn(PLATFORM_META, source.sourceKey)
          ? PLATFORM_META[source.sourceKey as PlatformKey].name
          : source.sourceKey,
        lastSuccessAt: source.lastSuccessAt,
        latencyMs: source.latencyMs,
        lastContestCount: source.lastContestCount,
        consecutiveFailures: source.consecutiveFailures,
        lastError: source.lastError,
      })),
    });
  }

  if (name === "contest_changes") {
    const changeLimit = parseInteger(args.limit, 20, 1, 50);
    if (changeLimit === null) {
      return toolResult("limit must be an integer between 1 and 50.", true);
    }
    const recent = await readRecentContestChanges(changeLimit, deps.now());
    return toolResult({
      generatedAt: new Date(deps.now()).toISOString(),
      windowDays: 14,
      count: recent.length,
      changes: recent.map((change) => ({
        snapshotId: change.snapshotId,
        snapshotAt: change.snapshotAt,
        platform: change.platform,
        platformName: change.platformName,
        contestId: change.contestId,
        kind: change.kind,
        title: change.title,
        url: change.url,
        previousStart: change.previousStart,
        nextStart: change.nextStart,
        previousEnd: change.previousEnd,
        nextEnd: change.nextEnd,
      })),
    });
  }

  const platformsResult = parsePlatformFilter(args);
  if (!platformsResult.ok) return toolResult(platformsResult.error, true);
  const daysDefault = name === "timefold_plan" ? 14 : DEFAULT_DAYS;
  const days = parseInteger(args.days, daysDefault, 1, MAX_DAYS);
  if (days === null) {
    return toolResult(`days must be an integer between 1 and ${MAX_DAYS}.`, true);
  }
  const limit = parseInteger(args.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
  if (limit === null) {
    return toolResult(`limit must be an integer between 1 and ${MAX_LIMIT}.`, true);
  }

  const allContests = await deps.getContests();

  if (name === "timefold_plan") {
    if (args.timeZone !== undefined) {
      if (typeof args.timeZone !== "string" || !isValidTimeZone(args.timeZone)) {
        return toolResult("timeZone must be a valid IANA time zone.", true);
      }
    }
    const intField = (
      key: string,
      min: number,
      max: number
    ): { ok: true; value: number | undefined } | { ok: false; error: string } => {
      const value = args[key];
      if (value === undefined || value === null) return { ok: true, value: undefined };
      if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
        return { ok: false, error: `${key} must be an integer between ${min} and ${max}.` };
      }
      return { ok: true, value };
    };
    const weeklyCap = intField("weeklyCap", 1, 14);
    if (!weeklyCap.ok) return toolResult(weeklyCap.error, true);
    const dailyMinutes = intField("dailyMinutes", 30, 720);
    if (!dailyMinutes.ok) return toolResult(dailyMinutes.error, true);
    const maxPerDay = intField("maxPerDay", 1, 4);
    if (!maxPerDay.ok) return toolResult(maxPerDay.error, true);
    const upsolveMinutes = intField("upsolveMinutes", 0, 120);
    if (!upsolveMinutes.ok) return toolResult(upsolveMinutes.error, true);
    const sleepStart = intField("sleepStart", 0, 23);
    if (!sleepStart.ok) return toolResult(sleepStart.error, true);
    const sleepEnd = intField("sleepEnd", 0, 23);
    if (!sleepEnd.ok) return toolResult(sleepEnd.error, true);
    if (
      args.restDay !== undefined &&
      args.restDay !== null &&
      (typeof args.restDay !== "number" ||
        !Number.isInteger(args.restDay) ||
        args.restDay < 1 ||
        args.restDay > 7)
    ) {
      return toolResult("restDay must be an integer between 1 and 7 or null.", true);
    }
    if (args.sleepGuard !== undefined && typeof args.sleepGuard !== "boolean") {
      return toolResult("sleepGuard must be a boolean.", true);
    }

    const options = normalizeTimefoldOptions({
      timeZone: typeof args.timeZone === "string" ? args.timeZone : undefined,
      days,
      platforms: platformsResult.platforms ?? undefined,
      weeklyCap: weeklyCap.value,
      dailyMinutes: dailyMinutes.value,
      maxPerDay: maxPerDay.value,
      upsolveMinutes: upsolveMinutes.value,
      sleepGuard: {
        enabled: typeof args.sleepGuard === "boolean" ? args.sleepGuard : undefined,
        startHour: sleepStart.value,
        endHour: sleepEnd.value,
      },
      restDay:
        args.restDay === undefined || args.restDay === null
          ? null
          : (args.restDay as number),
    });
    const plan = buildTimefoldPlan(allContests, options, deps.now());
    return toolResult({
      generatedAt: plan.generatedAt,
      windowStart: plan.windowStart,
      windowEnd: plan.windowEnd,
      options: plan.options,
      summary: {
        ...plan.totals,
        plannedLabel: formatMinutesCompact(plan.totals.plannedMinutes),
      },
      weeks: plan.weeks.map((week) => ({
        weekLabel: week.weekLabel,
        count: week.count,
        plannedMinutes: week.plannedMinutes,
        eligibleCount: week.eligibleCount,
        guardedCount: week.guardedCount,
        planned: week.planned.map((item) => ({
          ...serializeContest(item.contest),
          localDate: item.localDateLabel,
          localStart: item.startLocalTime,
          localEnd: item.endLocalTime,
          score: item.score,
          reasons: item.reasons,
          durationMinutes: item.durationMinutes,
          budgetMinutes: item.budgetMinutes,
        })),
      })),
      skipped: plan.skipped.map((item) => ({
        ...serializeContest(item.contest),
        reason: item.reason,
        blockedBy: item.blockedBy,
      })),
      guarded: plan.guarded.map((item) => ({
        ...serializeContest(item.contest),
        reason: item.reason,
      })),
    });
  }

  const contests = filterCalendarContests(allContests, {
    platforms: platformsResult.platforms,
    days,
    now: deps.now(),
  });

  if (name === "upcoming_contests") {
    return toolResult({
      windowDays: days,
      platforms: platformsResult.platforms ?? "all",
      generatedAt: new Date(deps.now()).toISOString(),
      count: Math.min(contests.length, limit),
      totalInWindow: contests.length,
      contests: contests.slice(0, limit).map(serializeContest),
    });
  }

  if (name === "find_clashes") {
    const clashes = detectClashes(contests);
    const clashFree = pickConflictFreeContests(contests);
    return toolResult({
      windowDays: days,
      platforms: platformsResult.platforms ?? "all",
      generatedAt: new Date(deps.now()).toISOString(),
      contestCount: contests.length,
      clashCount: clashes.length,
      clashes: clashes.slice(0, 50).map((clash) => ({
        a: serializeContest(clash.a),
        b: serializeContest(clash.b),
        overlapMinutes: clash.overlapMinutes,
        overlap: formatMinutesCompact(clash.overlapMinutes),
      })),
      clashFreeCount: clashFree.length,
      clashFree: clashFree.map(serializeContest),
    });
  }

  return toolResult(`Unknown tool: ${name}`, true);
}

type ResolvedMcpDeps = Required<
  Pick<
    McpDependencies,
    | "getContests"
    | "getSourceHealth"
    | "now"
    | "resolveAgentToken"
    | "runPersonalTool"
    | "resolveArenaAgentToken"
    | "runArenaTool"
  >
>;

async function handleSingle(
  request: unknown,
  deps: ResolvedMcpDeps,
  agent: AgentContext | null,
  arenaAgent: ArenaAgentContext | null
): Promise<JsonRpcResponse | null> {
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return errorResponse(null, -32600, "Invalid Request");
  }
  const rpc = request as JsonRpcRequest;
  const id = rpc.id ?? null;
  const isNotification = rpc.id === undefined;

  if (typeof rpc.method !== "string" || !rpc.method) {
    if (isNotification) return null;
    return errorResponse(id, -32600, "Invalid Request");
  }

  if (rpc.method === "notifications/initialized" || rpc.method.startsWith("notifications/")) {
    return null;
  }

  if (rpc.method === "initialize") {
    const params = (rpc.params ?? {}) as { protocolVersion?: unknown };
    const protocolVersion =
      typeof params.protocolVersion === "string" ? params.protocolVersion : MCP_PROTOCOL_VERSION;
    return resultResponse(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: MCP_SERVER_INFO,
    });
  }

  if (rpc.method === "ping") {
    return resultResponse(id, {});
  }

  if (rpc.method === "tools/list") {
    return resultResponse(id, { tools: MCP_TOOLS });
  }

  if (rpc.method === "tools/call") {
    const args = parseToolArgs(rpc.params);
    if (args === null) {
      return errorResponse(id, -32602, "Invalid params: expected { name, arguments? }.");
    }
    const toolName = (rpc.params as { name: string }).name;
    if (!MCP_TOOLS.some((tool) => tool.name === toolName)) {
      return errorResponse(id, -32602, `Unknown tool: ${toolName}`);
    }
    if (PERSONAL_TOOL_NAMES.has(toolName)) {
      if (!agent) {
        return resultResponse(
          id,
          toolResult(
            "Authentication required: create an agent token in Profile → Agent access and send Authorization: Bearer cr_agent_...",
            true
          )
        );
      }
      try {
        const data = await deps.runPersonalTool(toolName, args, agent);
        return resultResponse(id, toolResult(data));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Agent tool failed.";
        return resultResponse(id, toolResult(message, true));
      }
    }
    if (AGENT_ARENA_MCP_TOOL_NAMES.has(toolName)) {
      try {
        const data = await deps.runArenaTool(toolName, args, arenaAgent);
        return resultResponse(id, toolResult(data));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Agent Arena tool failed.";
        return resultResponse(id, toolResult(message, true));
      }
    }
    try {
      return resultResponse(id, await runTool(toolName, args, deps));
    } catch (error) {
      console.error("[mcp] tools/call failed:", error instanceof Error ? error.message : error);
      return resultResponse(
        id,
        toolResult("ContestRadar could not complete that request right now.", true)
      );
    }
  }

  return errorResponse(id, -32601, `Method not found: ${rpc.method}`);
}

export function createMcpHandler(dependencies: McpDependencies = {}) {
  const resolved: ResolvedMcpDeps = {
    getContests: dependencies.getContests ?? getUpcomingContests,
    getSourceHealth:
      dependencies.getSourceHealth ??
      (async () => {
        const { isDatabaseConfigured } = await import("./db");
        return isDatabaseConfigured() ? readSourceHealth() : [];
      }),
    now: dependencies.now ?? (() => Date.now()),
    resolveAgentToken: dependencies.resolveAgentToken ?? resolveAgentToken,
    runPersonalTool: dependencies.runPersonalTool ?? runPersonalTool,
    resolveArenaAgentToken: dependencies.resolveArenaAgentToken ?? resolveArenaAgentToken,
    runArenaTool: dependencies.runArenaTool ?? runAgentArenaMcpTool,
  };

  return async function handleMcpPayload(
    payload: unknown,
    options: McpRequestOptions = {}
  ): Promise<McpHttpResult> {
    let agent: AgentContext | null = null;
    let arenaAgent: ArenaAgentContext | null = null;
    const rawToken = extractBearerToken(options.authorization);
    if (rawToken) {
      if (rawToken.startsWith(ARENA_AGENT_TOKEN_PREFIX)) {
        try {
          arenaAgent = await resolved.resolveArenaAgentToken(rawToken);
        } catch {
          arenaAgent = null;
        }
        if (!arenaAgent) {
          return {
            status: 401,
            body: errorResponse(null, -32001, "Invalid or revoked arena agent token"),
          };
        }
      } else {
        try {
          agent = await resolved.resolveAgentToken(rawToken);
        } catch {
          agent = null;
        }
        if (!agent) {
          return {
            status: 401,
            body: errorResponse(null, -32001, "Invalid or revoked agent token"),
          };
        }
      }
    }

    if (Array.isArray(payload)) {
      if (payload.length === 0) {
        return {
          status: 400,
          body: errorResponse(null, -32600, "Invalid Request"),
        };
      }
      if (payload.length > MCP_MAX_BATCH_SIZE) {
        return {
          status: 400,
          body: errorResponse(
            null,
            -32600,
            `Batch too large: at most ${MCP_MAX_BATCH_SIZE} requests per call`
          ),
        };
      }
      const responses: JsonRpcResponse[] = [];
      for (const item of payload) {
        const response = await handleSingle(item, resolved, agent, arenaAgent);
        if (response) responses.push(response);
      }
      if (responses.length === 0) return { status: 202, body: null };
      return { status: 200, body: responses };
    }

    const response = await handleSingle(payload, resolved, agent, arenaAgent);
    if (!response) return { status: 202, body: null };
    return { status: 200, body: response };
  };
}

export async function handleMcpPayload(
  payload: unknown,
  options: McpRequestOptions = {}
): Promise<McpHttpResult> {
  return createMcpHandler()(payload, options);
}
