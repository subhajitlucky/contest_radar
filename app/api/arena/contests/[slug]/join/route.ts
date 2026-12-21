import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { joinArenaContest } from "@/lib/arenaStore";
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
  const limit = await rateLimit("arena-join", user.id, 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) {
    return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  }
  try {
    const result = await joinArenaContest(slug, user.id);
    if (!result.ok) {
      const status = result.code === "not_found" ? 404 : 409;
      return jsonNoStore({ ok: false, error: result.error }, status);
    }
    return jsonNoStore({ ok: true, participant: result.participant });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/join", error);
  }
}
