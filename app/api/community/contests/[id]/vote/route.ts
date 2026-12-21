import { NextRequest } from "next/server";
import { isCommunityUuid } from "@/lib/community";
import {
  isCommunityStoreUnavailableError,
  toggleCommunityContestVote,
} from "@/lib/communityStore";
import { clientKey } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  communityUnavailable,
  contestNotFound,
  enforceCommunityRateLimit,
  invalidOrigin,
  jsonNoStore,
  jsonWithVoter,
  logCommunityRouteError,
  resolveRequestVoter,
} from "../../../_utils";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();

  const { id } = await params;
  if (!isCommunityUuid(id)) return contestNotFound();

  const limited = await enforceCommunityRateLimit(
    "community-vote",
    clientKey(request),
    60,
    3600,
  );
  if (limited) return limited;

  const voter = await resolveRequestVoter(request);
  if (voter.isAnon) {
    const anonLimited = await enforceCommunityRateLimit(
      "community-vote-anon",
      clientKey(request),
      10,
      3600,
    );
    if (anonLimited) return anonLimited;
  }

  try {
    const result = await toggleCommunityContestVote(id, voter.voterKey);
    if (!result.found) return contestNotFound();

    return jsonWithVoter(
      {
        ok: true,
        voted: result.voted,
        upvoteCount: result.upvoteCount,
      },
      200,
      voter.setCookieValue,
    );
  } catch (error) {
    if (isCommunityStoreUnavailableError(error)) {
      return communityUnavailable();
    }
    logCommunityRouteError("community/contests/vote", error);
    return jsonNoStore(
      { ok: false, error: "Could not update your vote. Try again." },
      500,
    );
  }
}
