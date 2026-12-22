import { NextRequest } from "next/server";
import { loadAgentArenaCodeSubmissions } from "@/lib/arenaCodeStore";
import { loadArenaContestBySlug } from "@/lib/arenaStore";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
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

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await authenticateArenaAgentRequest(request);
  if (!auth.ok) return auth.response;
  const scopeError = requireArenaScope(auth.agent, "arena:read");
  if (scopeError) return scopeError;
  const limit = await rateLimit("arena-agent-submissions", auth.agent.agentId, 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const { slug } = await context.params;
  if (!isValidArenaSlug(slug)) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
  try {
    const contest = await loadArenaContestBySlug(slug);
    if (!contest) return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
    const submissions = await loadAgentArenaCodeSubmissions(contest.id, auth.agent.agentId, 20);
    return jsonNoStore({
      ok: true,
      agent: { handle: auth.agent.handle },
      contest: { slug: contest.slug, title: contest.title },
      submissions,
    });
  } catch (error) {
    return arenaErrorResponse("arena/contests/[slug]/agent-submissions", error);
  }
}
