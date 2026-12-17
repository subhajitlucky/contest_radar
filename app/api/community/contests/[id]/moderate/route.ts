import { NextRequest } from "next/server";
import {
  isCommunityUuid,
  parseCommunityModerationRequest,
} from "@/lib/community";
import {
  isCommunityStoreUnavailableError,
  moderateCommunityContest,
} from "@/lib/communityStore";
import { clientKey } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  communityUnavailable,
  contestNotFound,
  enforceCommunityRateLimit,
  invalidOrigin,
  jsonNoStore,
  logCommunityRouteError,
  moderationGuard,
  readJsonObject,
} from "../../../_utils";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();

  const guard = moderationGuard(request);
  if (guard) return guard;

  const { id } = await params;
  if (!isCommunityUuid(id)) return contestNotFound();

  const limited = await enforceCommunityRateLimit(
    "community-moderate",
    clientKey(request),
    120,
    3600,
  );
  if (limited) return limited;

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }

  const parsed = parseCommunityModerationRequest(body);
  if (!parsed.ok) {
    return jsonNoStore({ ok: false, error: parsed.error }, 400);
  }

  try {
    const contest = await moderateCommunityContest(
      id,
      parsed.action,
      parsed.reason,
    );
    if (!contest) return contestNotFound();

    return jsonNoStore({
      ok: true,
      action: parsed.action,
      contest,
    });
  } catch (error) {
    if (isCommunityStoreUnavailableError(error)) {
      return communityUnavailable();
    }
    logCommunityRouteError("community/contests/moderate", error);
    return jsonNoStore(
      { ok: false, error: "Could not update this contest." },
      500,
    );
  }
}
