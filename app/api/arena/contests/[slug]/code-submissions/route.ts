import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { loadArenaContestBySlug } from "@/lib/arenaStore";
import { loadArenaCodeSubmissions } from "@/lib/arenaCodeStore";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  arenaErrorResponse,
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
  const limit = await rateLimit("arena-code-submissions-read", user.id, 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) {
    return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  }
  try {
    const contest = await loadArenaContestBySlug(slug);
    if (!contest) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
    const submissions = await loadArenaCodeSubmissions(contest.id, user.id, 20);
    return jsonNoStore({ ok: true, submissions });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/code-submissions", error);
  }
}
