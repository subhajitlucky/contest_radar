import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  ensureDailyArenaContest,
  loadArenaContestDetail,
  loadArenaDailySlug,
} from "@/lib/arenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import {
  arenaErrorResponse,
  isValidArenaSlug,
  jsonNoStore,
  serviceUnavailable,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) {
    return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  }
  try {
    if (slug === (await loadArenaDailySlug())) await ensureDailyArenaContest();
    const user = await getSessionUser();
    const detail = await loadArenaContestDetail(slug, user?.id ?? null);
    if (!detail) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
    return jsonNoStore({
      ok: true,
      status: detail.status,
      participantCount: detail.participantCount,
      leaderboard: detail.leaderboard,
      now: new Date().toISOString(),
    });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/leaderboard", error);
  }
}
