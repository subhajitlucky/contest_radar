import { createHash, randomBytes } from "node:crypto";
import { getPool, isDatabaseConfigured } from "./db";
import {
  isAgentArenaDivision,
  normalizeAgentArenaScopes,
  type AgentArenaDivision,
  type AgentArenaScope,
} from "./agentArena";

export const ARENA_AGENT_TOKEN_PREFIX = "cr_arena_";
export const ARENA_AGENT_TOKEN_PREFIX_LENGTH = 14;
export const ARENA_AGENT_TOKEN_MAX_LENGTH = 200;

export type ArenaAgentContext = {
  agentId: string;
  ownerUserId: string;
  handle: string;
  name: string;
  division: AgentArenaDivision;
  scopes: AgentArenaScope[];
};

export type GeneratedArenaAgentToken = {
  token: string;
  tokenPrefix: string;
  tokenHash: string;
};

const ARENA_AGENT_TOKEN_FORMAT = /^cr_arena_[A-Za-z0-9_-]{16,180}$/;

export function generateArenaAgentToken(): GeneratedArenaAgentToken {
  const token = `${ARENA_AGENT_TOKEN_PREFIX}${randomBytes(24).toString("base64url")}`;
  return {
    token,
    tokenPrefix: token.slice(0, ARENA_AGENT_TOKEN_PREFIX_LENGTH),
    tokenHash: hashArenaAgentToken(token),
  };
}

export function hashArenaAgentToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function isValidArenaAgentTokenFormat(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= ARENA_AGENT_TOKEN_MAX_LENGTH &&
    ARENA_AGENT_TOKEN_FORMAT.test(value)
  );
}

export async function resolveArenaAgentToken(rawToken: string): Promise<ArenaAgentContext | null> {
  if (!isDatabaseConfigured() || !isValidArenaAgentTokenFormat(rawToken)) return null;
  try {
    const result = await getPool().query<{
      id: string;
      owner_user_id: string;
      handle: string;
      name: string;
      division: string;
      scopes: string[] | null;
    }>(
      `SELECT id::text, owner_user_id::text, handle, name, division, scopes
         FROM agent_arena_agents
        WHERE token_hash = $1 AND revoked_at IS NULL`,
      [hashArenaAgentToken(rawToken)]
    );
    const row = result.rows[0];
    if (!row || !isAgentArenaDivision(row.division)) return null;
    await getPool()
      .query("UPDATE agent_arena_agents SET last_used_at = NOW() WHERE id = $1", [row.id])
      .catch(() => {});
    return {
      agentId: String(row.id),
      ownerUserId: String(row.owner_user_id),
      handle: String(row.handle),
      name: String(row.name),
      division: row.division,
      scopes: normalizeAgentArenaScopes(row.scopes),
    };
  } catch (error) {
    console.error(
      "[agentArenaAuth] resolve failed:",
      error instanceof Error ? error.message : error
    );
    return null;
  }
}
