import { NextRequest } from "next/server";
import { isValidAgentArenaHandle } from "@/lib/agentArena";
import { loadAgentArenaAgentProfile } from "@/lib/agentArenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  arenaErrorResponse,
  jsonNoStore,
  serviceUnavailable,
} from "../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ handle: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const limit = await rateLimit("agent-arena-profile", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const { handle } = await context.params;
  const normalized = String(handle ?? "").toLowerCase();
  if (!isValidAgentArenaHandle(normalized)) {
    return jsonNoStore({ ok: false, error: "Arena agent not found." }, 404);
  }
  try {
    const agent = await loadAgentArenaAgentProfile(normalized);
    if (!agent) return jsonNoStore({ ok: false, error: "Arena agent not found." }, 404);
    return jsonNoStore({ ok: true, agent, generatedAt: new Date().toISOString() });
  } catch (error) {
    return arenaErrorResponse("agent-arena/agents/[handle]", error);
  }
}
