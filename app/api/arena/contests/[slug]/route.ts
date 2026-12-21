import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  cancelArenaContest,
  ensureDailyArenaContest,
  loadArenaContestDetail,
  loadArenaDailySlug,
} from "@/lib/arenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  arenaErrorResponse,
  invalidOrigin,
  isValidArenaSlug,
  jsonNoStore,
  publicArenaContest,
  serviceUnavailable,
  signInRequired,
} from "../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

async function prepareDaily(slug: string): Promise<void> {
  const dailySlug = await loadArenaDailySlug();
  if (slug === dailySlug) await ensureDailyArenaContest();
}

export async function GET(_request: NextRequest, context: RouteContext) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) {
    return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  }
  try {
    await prepareDaily(slug);
    const user = await getSessionUser();
    const detail = await loadArenaContestDetail(slug, user?.id ?? null);
    if (!detail) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
    return jsonNoStore({
      ok: true,
      now: new Date().toISOString(),
      signedIn: Boolean(user),
      contest: { ...publicArenaContest(detail.contest), status: detail.status },
      hostName: detail.hostName,
      exercises: detail.exercises,
      problems: detail.problems,
      leaderboard: detail.leaderboard,
      participantCount: detail.participantCount,
      viewer: detail.viewer,
    });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]", error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  const limit = await rateLimit("arena-cancel", user.id, 30, 3600);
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
  if (!body || typeof body !== "object" || Array.isArray(body) || (body as { action?: unknown }).action !== "cancel") {
    return jsonNoStore({ ok: false, error: 'action must be "cancel".' }, 400);
  }
  try {
    const result = await cancelArenaContest(slug, user.id);
    if (!result.ok) {
      const status = result.code === "not_found" ? 404 : result.code === "forbidden" ? 403 : 409;
      return jsonNoStore({ ok: false, error: result.error }, status);
    }
    return jsonNoStore({ ok: true, cancelled: true });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]", error);
  }
}
