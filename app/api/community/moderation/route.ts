import { NextRequest } from "next/server";
import { parseCommunityModerationQuery } from "@/lib/community";
import {
  isCommunityStoreUnavailableError,
  listCommunityContestsForModeration,
} from "@/lib/communityStore";
import {
  communityUnavailable,
  jsonNoStore,
  logCommunityRouteError,
  moderationGuard,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const guard = moderationGuard(request);
  if (guard) return guard;

  const query = parseCommunityModerationQuery(request.nextUrl.searchParams);
  const now = new Date();

  try {
    const result = await listCommunityContestsForModeration(query);
    return jsonNoStore({
      ok: true,
      contests: result.contests,
      total: result.total,
      hasMore: result.hasMore,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
      serverNow: now.toISOString(),
    });
  } catch (error) {
    if (isCommunityStoreUnavailableError(error)) {
      return communityUnavailable();
    }
    logCommunityRouteError("community/moderation/list", error);
    return jsonNoStore(
      { ok: false, error: "Could not load the moderation queue." },
      500,
    );
  }
}
