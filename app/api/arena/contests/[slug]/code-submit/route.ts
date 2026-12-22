import { NextRequest } from "next/server";
import { triggerJudgeWorkerRun } from "@/lib/judgeTrigger";
import { getSessionUser } from "@/lib/auth";
import { validateCodeSubmissionInput } from "@/lib/arenaCode";
import { submitArenaCode } from "@/lib/arenaCodeStore";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  arenaErrorResponse,
  invalidOrigin,
  isValidArenaSlug,
  jsonNoStore,
  serviceUnavailable,
  signInRequired,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  const limit = await rateLimit("arena-code-submit", user.id, 30, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) {
    return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  }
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
      userId: user.id,
      problemId: validated.value.problemId,
      language: validated.value.language,
      sourceCode: validated.value.sourceCode,
    });
    if (!result.ok) {
      const status =
        result.code === "not_found" || result.code === "invalid_problem"
          ? 404
          : result.code === "not_joined" ||
              result.code === "policy_forbidden" ||
              result.code === "agent_invalid"
            ? 403
            : result.code === "queue_full"
              ? 429
              : 409;
      return jsonNoStore({ ok: false, error: result.error }, status);
    }
    triggerJudgeWorkerRun();
    return jsonNoStore({ ok: true, submission: result.submission }, 201);
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/code-submit", error);
  }
}
