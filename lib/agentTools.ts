import { randomBytes } from "node:crypto";
import { getPool, isDatabaseConfigured } from "./db";
import { hasAgentScope, logAgentAction, type AgentContext, type AgentScope } from "./agentTokens";
import { normalizePlatforms } from "./alerts";
import { getWeeklyBriefForUser } from "./agentBrief";
import { getSkillGraphForUser } from "./skillGraph";
import {
  validateUpsolveInput,
  normalizeUpsolveStatus,
  type UpsolveStatus,
} from "./upsolve";
import {
  addUpsolveItem,
  listUpsolveItems,
  setUpsolveItemStatus,
  upsolveCounts,
} from "./upsolveStore";
import { isPerformancePlatform } from "./performance";

export const PERSONAL_TOOL_NAMES = new Set([
  "my_profile",
  "weekly_brief",
  "upsolve_list",
  "upsolve_add",
  "upsolve_complete",
  "set_alert_preferences",
  "subscribe_email_alert",
  "snooze_alerts",
]);

const TOOL_SCOPES: Record<string, AgentScope> = {
  my_profile: "profile:read",
  weekly_brief: "profile:read",
  upsolve_list: "profile:read",
  upsolve_add: "upsolve:write",
  upsolve_complete: "upsolve:write",
  set_alert_preferences: "alerts:write",
  subscribe_email_alert: "alerts:write",
  snooze_alerts: "alerts:write",
};

export class AgentToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentToolError";
  }
}

function parseLeadMinutes(value: unknown, fallback?: number): number {
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback;
    throw new AgentToolError("leadMinutes is required.");
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 5 || value > 1440) {
    throw new AgentToolError("leadMinutes must be an integer between 5 and 1440.");
  }
  return value;
}

function parseBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw new AgentToolError("Expected a boolean value.");
  return value;
}

function parsePlatforms(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new AgentToolError("platforms must be an array of platform keys.");
  }
  const raw = value.map((item) => (item as string).trim().toLowerCase());
  for (const item of raw) {
    if (!isPerformancePlatform(item)) {
      throw new AgentToolError("Unknown platform in platforms.");
    }
  }
  return normalizePlatforms(raw);
}

async function executeTool(name: string, args: Record<string, unknown>, agent: AgentContext): Promise<unknown> {
  if (!isDatabaseConfigured()) throw new AgentToolError("Account storage is not configured.");
  const pool = getPool();

  if (name === "my_profile") {
    const [userResult, graph, counts, alertResult] = await Promise.all([
      pool.query<{ email: string; cf_handle: string | null; cf_rating: number | null }>(
        "SELECT email, cf_handle, cf_rating FROM users WHERE id = $1",
        [agent.userId]
      ),
      getSkillGraphForUser(agent.userId),
      upsolveCounts(agent.userId),
      pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM alert_subscriptions WHERE user_id = $1 AND confirmed = TRUE",
        [agent.userId]
      ),
    ]);
    return {
      email: userResult.rows[0]?.email ?? agent.email,
      codeforcesHandle: userResult.rows[0]?.cf_handle ?? null,
      rating: userResult.rows[0]?.cf_rating ?? null,
      skillGraph: graph,
      activeAlerts: Number(alertResult.rows[0]?.count ?? 0),
      upsolve: counts,
    };
  }

  if (name === "weekly_brief") {
    return getWeeklyBriefForUser(agent.userId);
  }

  if (name === "upsolve_list") {
    const statusRaw = args.status;
    let status: UpsolveStatus | "all" = "all";
    if (statusRaw !== undefined && statusRaw !== null && statusRaw !== "all") {
      if (statusRaw !== "todo" && statusRaw !== "doing" && statusRaw !== "done") {
        throw new AgentToolError("status must be todo, doing, done, or all.");
      }
      status = normalizeUpsolveStatus(statusRaw);
    }
    const items = await listUpsolveItems(agent.userId, status);
    return { status, count: items.length, items };
  }

  if (name === "upsolve_add") {
    const validation = validateUpsolveInput(args);
    if (!validation.ok) throw new AgentToolError(validation.error);
    const item = await addUpsolveItem(agent.userId, validation.value, { source: "agent" });
    return { item };
  }

  if (name === "upsolve_complete") {
    const id = typeof args.id === "string" || typeof args.id === "number" ? String(args.id) : "";
    if (!/^\d+$/.test(id)) throw new AgentToolError("id must be a numeric upsolve item id.");
    const item = await setUpsolveItemStatus(agent.userId, id, "done");
    if (!item) throw new AgentToolError("Upsolve item not found.");
    return { item };
  }

  if (name === "subscribe_email_alert") {
    const platforms = parsePlatforms(args.platforms) ?? [];
    const leadMinutes = parseLeadMinutes(args.leadMinutes, 60);
    const digestEnabled = parseBoolean(args.digestEnabled) ?? false;
    const token = randomBytes(18).toString("hex");
    const result = await pool.query<{
      id: string;
      destination: string;
      platforms: string[] | null;
      lead_minutes: number;
      digest_enabled: boolean;
    }>(
      `INSERT INTO alert_subscriptions
         (channel, destination, platforms, lead_minutes, confirmed, unsubscribe_token, user_id, digest_enabled)
       VALUES ('email', $1, $2, $3, TRUE, $4, $5, $6)
       ON CONFLICT (channel, destination) DO UPDATE SET
         platforms = EXCLUDED.platforms,
         lead_minutes = EXCLUDED.lead_minutes,
         confirmed = TRUE,
         digest_enabled = EXCLUDED.digest_enabled,
         user_id = EXCLUDED.user_id,
         confirm_token = NULL,
         pending_confirm_token = NULL
       RETURNING id, destination, platforms, lead_minutes, digest_enabled`,
      [agent.email, platforms, leadMinutes, token, agent.userId, digestEnabled]
    );
    const row = result.rows[0];
    return {
      subscription: {
        id: String(row.id),
        channel: "email",
        destination: row.destination,
        platforms: row.platforms ?? [],
        leadMinutes: row.lead_minutes,
        digestEnabled: row.digest_enabled,
      },
      note: "Email alerts use Resend; delivery to external providers requires a verified sender domain.",
    };
  }

  if (name === "set_alert_preferences") {
    const digest = parseBoolean(args.digestEnabled);
    const platforms = parsePlatforms(args.platforms);
    const leadMinutes =
      args.leadMinutes === undefined ? undefined : parseLeadMinutes(args.leadMinutes);
    if (digest === undefined && platforms === undefined && leadMinutes === undefined) {
      throw new AgentToolError("Provide digestEnabled, platforms, or leadMinutes.");
    }
    const result = await pool.query<{
      id: string;
      destination: string;
      platforms: string[] | null;
      lead_minutes: number;
      digest_enabled: boolean;
    }>(
      `UPDATE alert_subscriptions
          SET digest_enabled = COALESCE($2, digest_enabled),
              platforms = COALESCE($3, platforms),
              lead_minutes = COALESCE($4, lead_minutes)
        WHERE user_id = $1 AND confirmed = TRUE AND channel = 'email'
        RETURNING id, destination, platforms, lead_minutes, digest_enabled`,
      [agent.userId, digest ?? null, platforms ?? null, leadMinutes ?? null]
    );
    if (result.rows.length === 0) {
      throw new AgentToolError("No confirmed email alert subscription found. Call subscribe_email_alert first.");
    }
    return {
      updated: result.rows.map((row) => ({
        id: String(row.id),
        destination: row.destination,
        platforms: row.platforms ?? [],
        leadMinutes: row.lead_minutes,
        digestEnabled: row.digest_enabled,
      })),
    };
  }

  if (name === "snooze_alerts") {
    const action = args.action === "resume" ? "resume" : args.action === "pause" ? "pause" : null;
    if (!action) throw new AgentToolError("action must be pause or resume.");
    let hours = 24;
    if (action === "pause") {
      if (args.hours !== undefined && args.hours !== null) {
        if (
          typeof args.hours !== "number" ||
          !Number.isInteger(args.hours) ||
          args.hours < 1 ||
          args.hours > 720
        ) {
          throw new AgentToolError("hours must be an integer between 1 and 720.");
        }
        hours = args.hours;
      }
    }
    const until = action === "pause" ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString() : null;
    const [alertsResult, pushResult] = await Promise.all([
      pool.query(
        "UPDATE alert_subscriptions SET paused_until = $2::timestamptz WHERE user_id = $1 AND confirmed = TRUE",
        [agent.userId, until]
      ),
      pool.query("UPDATE push_subscriptions SET paused_until = $2::timestamptz WHERE user_id = $1", [
        agent.userId,
        until,
      ]),
    ]);
    return {
      action,
      pausedUntil: until,
      alertsUpdated: alertsResult.rowCount ?? 0,
      pushUpdated: pushResult.rowCount ?? 0,
    };
  }

  throw new AgentToolError(`Unknown personal tool: ${name}`);
}

export async function runPersonalTool(
  name: string,
  args: Record<string, unknown>,
  agent: AgentContext
): Promise<unknown> {
  const requiredScope = TOOL_SCOPES[name];
  if (!requiredScope) throw new AgentToolError("Unknown tool.");
  if (!hasAgentScope(agent, requiredScope)) {
    const error = `Missing scope: ${requiredScope}.`;
    await logAgentAction({
      userId: agent.userId,
      tokenId: agent.tokenId,
      tool: name,
      args,
      status: "error",
      error,
    });
    throw new AgentToolError(error);
  }
  try {
    const result = await executeTool(name, args, agent);
    await logAgentAction({
      userId: agent.userId,
      tokenId: agent.tokenId,
      tool: name,
      args,
      status: "ok",
    });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool failed.";
    await logAgentAction({
      userId: agent.userId,
      tokenId: agent.tokenId,
      tool: name,
      args,
      status: "error",
      error: message,
    });
    throw error instanceof AgentToolError ? error : new AgentToolError(message);
  }
}
