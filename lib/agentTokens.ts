import { createHash, randomBytes } from "node:crypto";
import { getPool, isDatabaseConfigured } from "./db";

export const AGENT_TOKEN_PREFIX = "cr_agent_";
export const AGENT_TOKEN_PREFIX_LENGTH = 12;
export const AGENT_TOKEN_MAX_LENGTH = 200;
export const AGENT_TOKEN_MAX_ACTIVE_PER_USER = 10;

export const AGENT_SCOPES = [
  "profile:read",
  "alerts:write",
  "upsolve:write",
  "passport:share",
] as const;

export type AgentScope = (typeof AGENT_SCOPES)[number];

export const AGENT_SCOPE_LABELS: Record<AgentScope, string> = {
  "profile:read": "Read profile, rating, and weekly brief",
  "alerts:write": "Manage email alerts, digest, and snoozes",
  "upsolve:write": "Add and complete upsolve queue items",
  "passport:share": "Create and revoke selective-disclosure passport share links",
};

export type AgentContext = {
  tokenId: string;
  userId: string;
  email: string;
  name: string;
  scopes: AgentScope[];
};

export type GeneratedAgentToken = {
  token: string;
  tokenPrefix: string;
  tokenHash: string;
};

const AGENT_TOKEN_FORMAT = /^cr_agent_[A-Za-z0-9_-]{8,180}$/;

export function generateAgentToken(): GeneratedAgentToken {
  const token = `${AGENT_TOKEN_PREFIX}${randomBytes(24).toString("base64url")}`;
  return {
    token,
    tokenPrefix: token.slice(0, AGENT_TOKEN_PREFIX_LENGTH),
    tokenHash: hashAgentToken(token),
  };
}

export function hashAgentToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function isValidAgentTokenFormat(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= AGENT_TOKEN_MAX_LENGTH &&
    AGENT_TOKEN_FORMAT.test(value)
  );
}

export function extractBearerToken(authorization: string | null | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer[ \t]+(\S+)$/i.exec(authorization.trim());
  return match?.[1] ?? null;
}

export function validateAgentTokenName(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "Name is required." };
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 64) {
    return { ok: false, error: "Name must be between 1 and 64 characters." };
  }
  return { ok: true, value: trimmed };
}

export function normalizeAgentScopes(value: unknown): AgentScope[] {
  if (!Array.isArray(value)) return [];
  const selected = new Set<AgentScope>();
  for (const item of value) {
    if (typeof item === "string" && (AGENT_SCOPES as readonly string[]).includes(item)) {
      selected.add(item as AgentScope);
    }
  }
  return AGENT_SCOPES.filter((scope) => selected.has(scope));
}

export function hasAgentScope(context: Pick<AgentContext, "scopes">, scope: AgentScope): boolean {
  return context.scopes.includes(scope);
}

export async function resolveAgentToken(rawToken: string): Promise<AgentContext | null> {
  if (!isDatabaseConfigured() || !isValidAgentTokenFormat(rawToken)) return null;
  try {
    const result = await getPool().query<{
      id: string;
      user_id: string;
      email: string;
      name: string;
      scopes: string[] | null;
    }>(
      `SELECT t.id, t.user_id, t.name, t.scopes, u.email
         FROM agent_tokens t
         JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = $1 AND t.revoked_at IS NULL`,
      [hashAgentToken(rawToken)]
    );
    const row = result.rows[0];
    if (!row) return null;
    await getPool()
      .query("UPDATE agent_tokens SET last_used_at = NOW() WHERE id = $1", [row.id])
      .catch(() => {});
    return {
      tokenId: String(row.id),
      userId: String(row.user_id),
      email: row.email,
      name: row.name,
      scopes: normalizeAgentScopes(row.scopes),
    };
  } catch (error) {
    console.error("[agentTokens] resolve failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function logAgentAction(input: {
  userId: string;
  tokenId: string;
  tool: string;
  args: unknown;
  status: "ok" | "error";
  error?: string | null;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await getPool().query(
      `INSERT INTO agent_action_log (user_id, token_id, tool, arguments, status, error)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [
        input.userId,
        input.tokenId,
        input.tool,
        JSON.stringify(input.args ?? {}),
        input.status,
        input.error ? input.error.slice(0, 500) : null,
      ]
    );
  } catch (error) {
    console.error("[agentTokens] action log failed:", error instanceof Error ? error.message : error);
  }
}

export async function listAgentActionsForUser(userId: string, limit = 10): Promise<
  Array<{
    id: string;
    tool: string;
    arguments: unknown;
    status: "ok" | "error";
    error: string | null;
    createdAt: Date | string;
  }>
> {
  if (!isDatabaseConfigured()) return [];
  try {
    const result = await getPool().query<{
      id: string;
      tool: string;
      arguments: unknown;
      status: "ok" | "error";
      error: string | null;
      created_at: Date | string;
    }>(
      `SELECT id, tool, arguments, status, error, created_at
         FROM agent_action_log
        WHERE user_id = $1
        ORDER BY created_at DESC, id DESC
        LIMIT $2`,
      [userId, Math.max(1, Math.min(50, limit))]
    );
    return result.rows.map((row) => ({
      id: String(row.id),
      tool: row.tool,
      arguments: row.arguments,
      status: row.status,
      error: row.error,
      createdAt: row.created_at,
    }));
  } catch {
    return [];
  }
}
