import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  parseCommunityQuery,
  validateCommunitySubmission,
} from "@/lib/community";
import {
  CommunityDuplicateContestError,
  createCommunityContest,
  isCommunityStoreUnavailableError,
  listApprovedCommunityContests,
} from "@/lib/communityStore";
import { clientKey } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  communityUnavailable,
  enforceCommunityRateLimit,
  invalidOrigin,
  jsonNoStore,
  jsonWithVoter,
  logCommunityRouteError,
  readJsonObject,
  resolveRequestVoter,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const filters = parseCommunityQuery(request.nextUrl.searchParams);
  const now = new Date();
  const voter = await resolveRequestVoter(request);

  try {
    const result = await listApprovedCommunityContests(filters, {
      voterKey: voter.voterKey,
      now,
    });

    return jsonWithVoter(
      {
        ok: true,
        contests: result.contests,
        total: result.total,
        hasMore: result.hasMore,
        serverNow: now.toISOString(),
        limit: filters.limit,
        offset: filters.offset,
      },
      200,
      voter.setCookieValue,
    );
  } catch (error) {
    if (isCommunityStoreUnavailableError(error)) {
      return communityUnavailable();
    }
    logCommunityRouteError("community/contests/list", error);
    return jsonNoStore(
      { ok: false, error: "Could not load community contests." },
      500,
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();

  const limited = await enforceCommunityRateLimit(
    "community-submit",
    clientKey(request),
    5,
    3600,
  );
  if (limited) return limited;

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }

  const validation = validateCommunitySubmission(body, new Date());
  if (!validation.ok) {
    if (validation.errors.honeypot) {
      return jsonNoStore({ ok: false, error: "Submission rejected." }, 400);
    }
    return jsonNoStore(
      {
        ok: false,
        error: "Please fix the highlighted fields.",
        errors: validation.errors,
      },
      400,
    );
  }

  let submitterUserId: string | null = null;
  try {
    const user = await getSessionUser();
    submitterUserId = user?.id ?? null;
  } catch {
    submitterUserId = null;
  }

  try {
    const created = await createCommunityContest(validation.value, {
      submitterUserId,
    });

    return jsonNoStore(
      {
        ok: true,
        contest: { id: created.id, status: created.status },
        message:
          "Thanks! Your contest is pending moderation review. Approved contests appear on the board and in the community calendar feed.",
      },
      201,
    );
  } catch (error) {
    if (error instanceof CommunityDuplicateContestError) {
      return jsonNoStore(
        {
          ok: false,
          error:
            "This contest has already been submitted. It may already be awaiting review.",
        },
        409,
      );
    }
    if (isCommunityStoreUnavailableError(error)) {
      return communityUnavailable();
    }
    logCommunityRouteError("community/contests/create", error);
    return jsonNoStore(
      { ok: false, error: "Could not submit contest. Try again later." },
      500,
    );
  }
}
