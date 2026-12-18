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

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_INFO = {
  name: "contestradar",
  version: "1.0.0",
} as const;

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
    name: "platform_status",
    description:
      "Read recent source health for each contest platform: last success, latency, and consecutive failures.",
    inputSchema: {
      type: "object",
      properties: {},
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

  const platformsResult = parsePlatformFilter(args);
  if (!platformsResult.ok) return toolResult(platformsResult.error, true);
  const days = parseInteger(args.days, DEFAULT_DAYS, 1, MAX_DAYS);
  if (days === null) {
    return toolResult(`days must be an integer between 1 and ${MAX_DAYS}.`, true);
  }
  const limit = parseInteger(args.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
  if (limit === null) {
    return toolResult(`limit must be an integer between 1 and ${MAX_LIMIT}.`, true);
  }

  const allContests = await deps.getContests();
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

async function handleSingle(
  request: unknown,
  deps: Required<Pick<McpDependencies, "getContests" | "getSourceHealth" | "now">>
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
  const resolved = {
    getContests: dependencies.getContests ?? getUpcomingContests,
    getSourceHealth: dependencies.getSourceHealth ?? (async () => (await import("./db")).isDatabaseConfigured() ? readSourceHealth() : []),
    now: dependencies.now ?? (() => Date.now()),
  } satisfies Required<Pick<McpDependencies, "getContests" | "getSourceHealth" | "now">>;

  return async function handleMcpPayload(payload: unknown): Promise<McpHttpResult> {
    if (Array.isArray(payload)) {
      if (payload.length === 0) {
        return {
          status: 400,
          body: errorResponse(null, -32600, "Invalid Request"),
        };
      }
      const responses: JsonRpcResponse[] = [];
      for (const item of payload) {
        const response = await handleSingle(item, resolved);
        if (response) responses.push(response);
      }
      if (responses.length === 0) return { status: 202, body: null };
      return { status: 200, body: responses };
    }

    const response = await handleSingle(payload, resolved);
    if (!response) return { status: 202, body: null };
    return { status: 200, body: response };
  };
}

export async function handleMcpPayload(payload: unknown): Promise<McpHttpResult> {
  return createMcpHandler()(payload);
}
