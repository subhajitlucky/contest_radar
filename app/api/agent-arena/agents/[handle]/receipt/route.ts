import { NextRequest } from "next/server";
import { isValidAgentArenaHandle } from "@/lib/agentArena";
import { buildAgentArenaReceipt } from "@/lib/agentArenaReceipt";
import { loadAgentArenaAgentProfile } from "@/lib/agentArenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { signJson, verifyJsonSignature } from "@/lib/signing";
import {
  arenaErrorResponse,
  jsonNoStore,
  serviceUnavailable,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ handle: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const limit = await rateLimit("agent-arena-receipt", clientKey(request), 60, 60);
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
    const receipt = buildAgentArenaReceipt({
      agent: {
        id: agent.id,
        handle: agent.handle,
        name: agent.name,
        model: agent.model,
        division: agent.division,
      },
      score: agent.score,
      solvedCount: agent.solvedCount,
      penaltySeconds: agent.penaltySeconds,
      rank: agent.rank,
      totalAgents: agent.totalAgents,
      divisionRank: agent.divisionRank,
      divisionAgents: agent.divisionAgents,
      solvedTasks: agent.solvedTasks,
      code: agent.code,
    });
    const signed = signJson(receipt);
    if (!signed) {
      return jsonNoStore(
        { ok: false, error: "Receipt signing is not configured on this server." },
        503
      );
    }
    return jsonNoStore({
      ok: true,
      receipt,
      signed: {
        ...signed,
        valid: verifyJsonSignature(receipt, signed.signature, signed.publicKey),
      },
    });
  } catch (error) {
    return arenaErrorResponse("agent-arena/agents/[handle]/receipt", error);
  }
}
