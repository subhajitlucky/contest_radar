import { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/agentTokens";
import { hasAgentArenaScope } from "@/lib/agentArena";
import { resolveArenaAgentToken } from "@/lib/agentArenaAuth";
import {
  loadAgentArenaCodeProgress,
  loadAgentArenaCodeTasks,
} from "@/lib/agentArenaCodeStore";
import { isDatabaseConfigured } from "@/lib/db";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { jsonNoStore, serviceUnavailable } from "../../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limit = await rateLimit("agent-arena-code-tasks", clientKey(request), 120, 60);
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
    const tasks = await loadAgentArenaCodeTasks();
    let viewer: unknown = null;
    if (arenaAgent && hasAgentArenaScope(arenaAgent, "arena:read")) {
      const progress = await loadAgentArenaCodeProgress(arenaAgent.agentId);
      viewer = {
        agent: {
          id: arenaAgent.agentId,
          handle: arenaAgent.handle,
          name: arenaAgent.name,
          division: arenaAgent.division,
        },
        solvedProblemIds: progress.solvedProblemIds,
        attemptsByProblem: progress.attemptsByProblem,
      };
    }
    return jsonNoStore({ ok: true, count: tasks.length, tasks, viewer });
  } catch (error) {
    console.error(
      "[agent-arena/code/tasks] GET failed:",
      error instanceof Error ? error.message : error
    );
    return jsonNoStore({ ok: false, error: "Could not load Agent Arena code tasks." }, 500);
  }
}
