import { NextRequest } from "next/server";
import { loadAgentArenaMe } from "@/lib/agentArenaStore";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  arenaErrorResponse,
  authenticateArenaAgentRequest,
  jsonNoStore,
  requireArenaScope,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateArenaAgentRequest(request);
  if (!auth.ok) return auth.response;
  const scopeError = requireArenaScope(auth.agent, "arena:read");
  if (scopeError) return scopeError;
  const limit = await rateLimit("agent-arena-me", auth.agent.agentId, 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  try {
    const me = await loadAgentArenaMe(auth.agent.agentId);
    if (!me) return jsonNoStore({ ok: false, error: "Arena agent not found." }, 404);
    return jsonNoStore({ ok: true, agent: me });
  } catch (error) {
    return arenaErrorResponse("agent-arena/me", error);
  }
}
