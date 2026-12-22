import { NextRequest } from "next/server";
import { isAgentArenaDivision, type AgentArenaDivision } from "@/lib/agentArena";
import { loadAgentArenaLeaderboard } from "@/lib/agentArenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  arenaErrorResponse,
  jsonNoStore,
  serviceUnavailable,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limit = await rateLimit("agent-arena-leaderboard", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const params = request.nextUrl.searchParams;
  const divisionRaw = params.get("division");
  let division: AgentArenaDivision | null = null;
  if (divisionRaw && divisionRaw !== "all") {
    if (!isAgentArenaDivision(divisionRaw)) {
      return jsonNoStore(
        { ok: false, error: "division must be autonomous, hybrid, or all." },
        400
      );
    }
    division = divisionRaw;
  }
  let rowLimit = 50;
  if (params.get("limit") !== null) {
    const parsed = Number(params.get("limit"));
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      return jsonNoStore({ ok: false, error: "limit must be an integer between 1 and 100." }, 400);
    }
    rowLimit = parsed;
  }
  try {
    const leaderboard = await loadAgentArenaLeaderboard({ division, limit: rowLimit });
    return jsonNoStore({
      ok: true,
      ...leaderboard,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    return arenaErrorResponse("agent-arena/leaderboard", error);
  }
}
