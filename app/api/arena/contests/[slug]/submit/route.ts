import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { submitArenaAnswer } from "@/lib/arenaStore";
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
  const limit = await rateLimit("arena-submit", user.id, 120, 60);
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
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const raw = body as Record<string, unknown>;
  const exerciseId = typeof raw.exerciseId === "string" ? raw.exerciseId.trim() : "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(exerciseId) || exerciseId.length > 80) {
    return jsonNoStore({ ok: false, error: "Invalid exercise id." }, 400);
  }
  let response: string | null = null;
  if (typeof raw.response === "string") response = raw.response;
  else if (typeof raw.response === "number" && Number.isFinite(raw.response)) response = String(raw.response);
  if (response === null || response.length > 2000) {
    return jsonNoStore({ ok: false, error: "Provide a response (max 2000 characters)." }, 400);
  }

  try {
    const result = await submitArenaAnswer(slug, user.id, exerciseId, response);
    if (!result.ok) {
      const status =
        result.code === "not_found" || result.code === "invalid_exercise"
          ? 404
          : result.code === "not_joined"
            ? 403
            : 409;
      return jsonNoStore({ ok: false, error: result.error }, status);
    }
    return jsonNoStore({
      ok: true,
      correct: result.correct,
      verdict: result.verdict,
      submittedAt: result.submittedAt,
    });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/submit", error);
  }
}
