import { NextRequest } from "next/server";
import { triggerJudgeWorkerRun } from "@/lib/judgeTrigger";
import { getSessionUser } from "@/lib/auth";
import { validateArenaCodeRunInput } from "@/lib/arenaStudio";
import { loadArenaContestBySlug } from "@/lib/arenaStore";
import {
  loadArenaCodeRuns,
  submitArenaCodeRun,
} from "@/lib/arenaCodeStore";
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

export async function GET(_request: NextRequest, context: RouteContext) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  try {
    const contest = await loadArenaContestBySlug(slug);
    if (!contest) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
    const runs = await loadArenaCodeRuns(contest.id, user.id, 10);
    return jsonNoStore({ ok: true, runs });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/code-run GET", error);
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  const limit = await rateLimit("arena-code-run", user.id, 20, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateArenaCodeRunInput(body);
  if (!validated.ok) return jsonNoStore({ ok: false, error: validated.error }, 400);
  try {
    const result = await submitArenaCodeRun({
      slug,
      userId: user.id,
      problemId: validated.value.problemId,
      language: validated.value.language,
      sourceCode: validated.value.sourceCode,
      mode: validated.value.mode,
      sampleIndex: validated.value.sampleIndex,
      customInput: validated.value.customInput,
    });
    if (!result.ok) {
      const status =
        result.code === "not_found" || result.code === "invalid_problem" || result.code === "sample_not_found"
          ? 404
          : result.code === "not_joined"
            ? 403
            : result.code === "queue_full"
              ? 429
              : 409;
      return jsonNoStore({ ok: false, code: result.code, error: result.error }, status);
    }
    triggerJudgeWorkerRun();
    return jsonNoStore({ ok: true, run: result.run }, 201);
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/code-run POST", error);
  }
}
