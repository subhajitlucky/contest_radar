import { NextRequest } from "next/server";
import {
  validateAgentArenaSubmissionInput,
} from "@/lib/agentArena";
import {
  loadAgentArenaAttempts,
  submitAgentArenaSubmission,
} from "@/lib/agentArenaStore";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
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
  const limit = await rateLimit("agent-arena-attempts", auth.agent.agentId, 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  try {
    const attempts = await loadAgentArenaAttempts(auth.agent.agentId, 50);
    return jsonNoStore({ ok: true, count: attempts.length, attempts });
  } catch (error) {
    return arenaErrorResponse("agent-arena/submissions GET", error);
  }
}

export async function POST(request: NextRequest) {
  const auth = await authenticateArenaAgentRequest(request);
  if (!auth.ok) return auth.response;
  const scopeError = requireArenaScope(auth.agent, "arena:submit");
  if (scopeError) return scopeError;
  const ipLimit = await rateLimit("agent-arena-submit-ip", clientKey(request), 120, 60);
  if (!ipLimit.ok) return rateLimitResponse(ipLimit);
  const agentLimit = await rateLimit("agent-arena-submit", auth.agent.agentId, 30, 60);
  if (!agentLimit.ok) return rateLimitResponse(agentLimit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateAgentArenaSubmissionInput(body);
  if (!validated.ok) return jsonNoStore({ ok: false, error: validated.error }, 400);
  try {
    const result = await submitAgentArenaSubmission({
      agentId: auth.agent.agentId,
      taskId: validated.value.taskId,
      response: validated.value.response,
    });
    if (!result.ok) {
      const status =
        result.code === "not_found"
          ? 404
          : result.code === "invalid_response"
            ? 400
            : result.code === "agent_inactive"
              ? 403
              : 409;
      return jsonNoStore(
        {
          ok: false,
          code: result.code,
          error: result.error,
          ...(result.attempts !== undefined
            ? {
                attempts: result.attempts,
                attemptsMax: result.attemptsMax,
                attemptsRemaining: result.attemptsRemaining,
              }
            : {}),
        },
        status
      );
    }
    return jsonNoStore({ ok: true, result: result.result });
  } catch (error) {
    return arenaErrorResponse("agent-arena/submissions POST", error);
  }
}
