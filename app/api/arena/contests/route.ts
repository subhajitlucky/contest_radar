import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { validateArenaContestInput } from "@/lib/arena";
import { createArenaContest, loadArenaContests } from "@/lib/arenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  arenaErrorResponse,
  invalidOrigin,
  jsonNoStore,
  publicArenaContest,
  publicArenaContestSummary,
  serviceUnavailable,
  signInRequired,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const status = request.nextUrl.searchParams.get("status") ?? "all";
  if (!["all", "live", "upcoming", "ended"].includes(status)) {
    return jsonNoStore({ ok: false, error: "status must be all, live, upcoming, or ended." }, 400);
  }
  try {
    const now = Date.now();
    const contests = await loadArenaContests(now);
    const filtered =
      status === "all" ? contests : contests.filter((contest) => contest.status === status);
    return jsonNoStore({
      ok: true,
      now: new Date(now).toISOString(),
      contests: filtered.map(publicArenaContestSummary),
    });
  } catch (error) {
    return arenaErrorResponse("arena/contests", error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();
  const user = await getSessionUser();
  if (!user) return signInRequired();
  const limit = await rateLimit("arena-create", user.id, 10, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateArenaContestInput(body, Date.now());
  if (!validated.ok) return jsonNoStore({ ok: false, error: validated.error }, 400);

  try {
    const created = await createArenaContest(validated.value, user.id);
    if (!created.ok) {
      const status = created.code === "quota" ? 409 : created.code === "slug" ? 409 : 400;
      return jsonNoStore({ ok: false, error: created.error }, status);
    }
    return jsonNoStore(
      { ok: true, contest: publicArenaContest(created.contest) },
      201
    );
  } catch (error) {
    return arenaErrorResponse("arena/contests", error);
  }
}
