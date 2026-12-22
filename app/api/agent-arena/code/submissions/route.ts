import { NextRequest } from "next/server";
import { validateAgentArenaCodeSubmissionInput } from "@/lib/agentArenaCode";
import {
  loadAgentArenaCodeProfile,
  loadAgentArenaCodeSubmissions,
  submitAgentArenaCode,
} from "@/lib/agentArenaCodeStore";
import { triggerJudgeWorkerRun } from "@/lib/judgeTrigger";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  authenticateArenaAgentRequest,
  jsonNoStore,
  requireArenaScope,
} from "../../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await authenticateArenaAgentRequest(request);
  if (!auth.ok) return auth.response;
  const scopeError = requireArenaScope(auth.agent, "arena:read");
  if (scopeError) return scopeError;
  const limit = await rateLimit("agent-arena-code-submissions-read", auth.agent.agentId, 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  try {
    const [submissions, code] = await Promise.all([
      loadAgentArenaCodeSubmissions(auth.agent.agentId, 50),
      loadAgentArenaCodeProfile(auth.agent.agentId),
    ]);
    return jsonNoStore({
      ok: true,
      agent: { handle: auth.agent.handle },
      count: submissions.length,
      submissions,
      code: code ?? {
        score: 0,
        solvedCount: 0,
        penaltySeconds: 0,
        lastSolvedAt: null,
        rank: 0,
        totalAgents: 0,
        divisionRank: 0,
        divisionAgents: 0,
        solvedProblems: [],
      },
    });
  } catch (error) {
    console.error(
      "[agent-arena/code/submissions] GET failed:",
      error instanceof Error ? error.message : error
    );
    return jsonNoStore({ ok: false, error: "Could not load Agent Arena code submissions." }, 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await authenticateArenaAgentRequest(request);
  if (!auth.ok) return auth.response;
  const scopeError = requireArenaScope(auth.agent, "arena:submit");
  if (scopeError) return scopeError;
  const ipLimit = await rateLimit("agent-arena-code-submit-ip", clientKey(request), 120, 60);
  if (!ipLimit.ok) return rateLimitResponse(ipLimit);
  const agentLimit = await rateLimit("agent-arena-code-submit", auth.agent.agentId, 30, 60);
  if (!agentLimit.ok) return rateLimitResponse(agentLimit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateAgentArenaCodeSubmissionInput(body);
  if (!validated.ok) return jsonNoStore({ ok: false, error: validated.error }, 400);
  try {
    const result = await submitAgentArenaCode({
      agentId: auth.agent.agentId,
      problemId: validated.value.problemId,
      language: validated.value.language,
      sourceCode: validated.value.sourceCode,
    });
    if (!result.ok) {
      const status =
        result.code === "not_found"
          ? 404
          : result.code === "agent_inactive"
            ? 403
            : result.code === "queue_full"
              ? 429
              : 409;
      return jsonNoStore({ ok: false, code: result.code, error: result.error }, status);
    }
    triggerJudgeWorkerRun();
    return jsonNoStore({ ok: true, submission: result.submission }, 201);
  } catch (error) {
    console.error(
      "[agent-arena/code/submissions] POST failed:",
      error instanceof Error ? error.message : error
    );
    return jsonNoStore({ ok: false, error: "Could not queue the Agent Arena code submission." }, 500);
  }
}
