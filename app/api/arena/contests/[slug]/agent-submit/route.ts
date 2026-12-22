import { NextRequest } from "next/server";
import { triggerJudgeWorkerRun } from "@/lib/judgeTrigger";
import { validateCodeSubmissionInput } from "@/lib/arenaCode";
import { submitArenaCode } from "@/lib/arenaCodeStore";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  authenticateArenaAgentRequest,
  requireArenaScope,
} from "@/app/api/agent-arena/_utils";
import {
  arenaErrorResponse,
  isValidArenaSlug,
  jsonNoStore,
} from "../../../_utils";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ slug: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await authenticateArenaAgentRequest(request);
  if (!auth.ok) return auth.response;
  const scopeError = requireArenaScope(auth.agent, "arena:submit");
  if (scopeError) return scopeError;
  const ipLimit = await rateLimit("arena-agent-submit-ip", clientKey(request), 120, 60);
  if (!ipLimit.ok) return rateLimitResponse(ipLimit);
  const agentLimit = await rateLimit("arena-agent-submit", auth.agent.agentId, 30, 60);
  if (!agentLimit.ok) return rateLimitResponse(agentLimit);
  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateCodeSubmissionInput(body);
  if (!validated.ok) return jsonNoStore({ ok: false, error: validated.error }, 400);
  try {
    const result = await submitArenaCode({
      slug,
      userId: auth.agent.ownerUserId,
      problemId: validated.value.problemId,
      language: validated.value.language,
      sourceCode: validated.value.sourceCode,
      agentId: auth.agent.agentId,
    });
    if (!result.ok) {
      const status =
        result.code === "not_found" || result.code === "invalid_problem"
          ? 404
          : result.code === "queue_full"
            ? 429
            : result.code === "not_joined" || result.code === "policy_forbidden" || result.code === "agent_invalid"
              ? 403
              : 409;
      return jsonNoStore({ ok: false, code: result.code, error: result.error }, status);
    }
    triggerJudgeWorkerRun();
    return jsonNoStore(
      {
        ok: true,
        submission: result.submission,
        agent: { handle: auth.agent.handle, name: auth.agent.name },
      },
      201
    );
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/agent-submit", error);
  }
}
