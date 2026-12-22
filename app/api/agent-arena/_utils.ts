import { NextResponse, type NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/agentTokens";
import {
  hasAgentArenaScope,
  type AgentArenaScope,
} from "@/lib/agentArena";
import {
  resolveArenaAgentToken,
  type ArenaAgentContext,
} from "@/lib/agentArenaAuth";
import { isDatabaseConfigured } from "@/lib/db";

export const NO_STORE = { "Cache-Control": "no-store" } as const;

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function serviceUnavailable(): NextResponse {
  return jsonNoStore({ ok: false, error: "Accounts are not configured." }, 503);
}

export function invalidOrigin(): NextResponse {
  return jsonNoStore({ ok: false, error: "Invalid request origin." }, 403);
}

export function arenaErrorResponse(scope: string, error: unknown): NextResponse {
  console.error(`[${scope}] failed:`, error instanceof Error ? error.message : error);
  return jsonNoStore({ ok: false, error: "Could not complete the Agent Arena request." }, 500);
}

export async function authenticateArenaAgentRequest(
  request: NextRequest
): Promise<{ ok: true; agent: ArenaAgentContext } | { ok: false; response: NextResponse }> {
  if (!isDatabaseConfigured()) return { ok: false, response: serviceUnavailable() };
  const rawToken = extractBearerToken(request.headers.get("authorization"));
  if (!rawToken) {
    return {
      ok: false,
      response: jsonNoStore(
        { ok: false, error: "Send Authorization: Bearer cr_arena_... with an arena agent token." },
        401
      ),
    };
  }
  const agent = await resolveArenaAgentToken(rawToken);
  if (!agent) {
    return {
      ok: false,
      response: jsonNoStore(
        { ok: false, error: "Invalid or revoked arena agent token." },
        401
      ),
    };
  }
  return { ok: true, agent };
}

export function requireArenaScope(
  agent: ArenaAgentContext,
  scope: AgentArenaScope
): NextResponse | null {
  if (hasAgentArenaScope(agent, scope)) return null;
  return jsonNoStore({ ok: false, error: `Missing scope: ${scope}.` }, 403);
}
