import { NextRequest } from "next/server";
import { getArenaJudgeStatus } from "@/lib/arenaCodeStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { arenaErrorResponse, jsonNoStore, serviceUnavailable } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limit = await rateLimit("arena-judge-status", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) return serviceUnavailable();
  try {
    const status = await getArenaJudgeStatus();
    return jsonNoStore({ ok: true, ...status, generatedAt: new Date().toISOString() });
  } catch (error) {
    return arenaErrorResponse("arena/judge-status", error);
  }
}
