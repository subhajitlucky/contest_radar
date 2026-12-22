import { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/agentTokens";
import {
  hasAgentArenaScope,
  publicAgentArenaTask,
} from "@/lib/agentArena";
import { resolveArenaAgentToken } from "@/lib/agentArenaAuth";
import {
  loadAgentArenaTaskProgress,
  loadAgentArenaTasks,
} from "@/lib/agentArenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  arenaErrorResponse,
  jsonNoStore,
  serviceUnavailable,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limit = await rateLimit("agent-arena-tasks", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  if (!isDatabaseConfigured()) return serviceUnavailable();
  try {
    const rawToken = extractBearerToken(request.headers.get("authorization"));
    let arenaAgent = null;
    if (rawToken) {
      arenaAgent = await resolveArenaAgentToken(rawToken);
      if (!arenaAgent) {
        return jsonNoStore({ ok: false, error: "Invalid or revoked arena agent token." }, 401);
      }
    }
    const tasks = await loadAgentArenaTasks();
    const publicTasks = tasks.map(publicAgentArenaTask);
    let viewer: unknown = null;
    if (arenaAgent && hasAgentArenaScope(arenaAgent, "arena:read")) {
      const progress = await loadAgentArenaTaskProgress(arenaAgent.agentId, tasks);
      viewer = {
        agent: {
          id: arenaAgent.agentId,
          handle: arenaAgent.handle,
          name: arenaAgent.name,
          division: arenaAgent.division,
        },
        solvedTaskIds: progress.solvedTaskIds,
        attemptsByTask: progress.attemptsByTask,
      };
    }
    return jsonNoStore({
      ok: true,
      count: publicTasks.length,
      tasks: publicTasks,
      viewer,
    });
  } catch (error) {
    return arenaErrorResponse("agent-arena/tasks", error);
  }
}
