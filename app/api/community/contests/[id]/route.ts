import { NextRequest } from "next/server";
import { isCommunityUuid } from "@/lib/community";
import {
  getApprovedCommunityContest,
  isCommunityStoreUnavailableError,
} from "@/lib/communityStore";
import {
  communityUnavailable,
  contestNotFound,
  jsonNoStore,
  jsonWithVoter,
  logCommunityRouteError,
  resolveRequestVoter,
} from "../../_utils";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isCommunityUuid(id)) return contestNotFound();

  const now = new Date();
  const voter = await resolveRequestVoter(request);

  try {
    const contest = await getApprovedCommunityContest(id, voter.voterKey);
    if (!contest) return contestNotFound();

    return jsonWithVoter(
      { ok: true, contest, serverNow: now.toISOString() },
      200,
      voter.setCookieValue,
    );
  } catch (error) {
    if (isCommunityStoreUnavailableError(error)) {
      return communityUnavailable();
    }
    logCommunityRouteError("community/contests/detail", error);
    return jsonNoStore(
      { ok: false, error: "Could not load this community contest." },
      500,
    );
  }
}
