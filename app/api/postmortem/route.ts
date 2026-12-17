import { NextRequest, NextResponse } from "next/server";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  PostmortemFetchError,
  createPostmortemCaches,
  isValidPostmortemHandle,
  loadPostmortem,
  parseContestId,
  postmortemErrorStatus,
} from "@/lib/postmortem";

export const dynamic = "force-dynamic";

// Shared in-memory TTL caches: rating/status 60s, standings 5min.
const caches = createPostmortemCaches();

function jsonNoStore(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      ...headers,
    },
  });
}

export async function GET(request: NextRequest) {
  try {
    const limit = await rateLimit("postmortem", clientKey(request), 30, 60);
    if (!limit.ok) {
      const response = rateLimitResponse(limit);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
  } catch (error) {
    console.error(
      "[api/postmortem] rate limit check failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonNoStore(
      { ok: false, error: "Could not check rate limits right now. Try again shortly." },
      503,
    );
  }

  const params = request.nextUrl.searchParams;
  const handle = (params.get("handle") ?? "").trim();
  if (!handle || !isValidPostmortemHandle(handle)) {
    return jsonNoStore({ ok: false, error: "Enter a valid Codeforces handle." }, 400);
  }

  const rawContestId = params.get("contestId");
  let contestId: number | null = null;
  if (rawContestId !== null && rawContestId.trim() !== "") {
    contestId = parseContestId(rawContestId);
    if (contestId === null) {
      return jsonNoStore({ ok: false, error: "Enter a valid contest id." }, 400);
    }
  }

  try {
    const payload = await loadPostmortem({ handle, contestId }, { caches });
    return jsonNoStore(payload);
  } catch (error) {
    if (error instanceof PostmortemFetchError) {
      const status = postmortemErrorStatus(error.code);
      return jsonNoStore(
        { ok: false, error: error.message },
        status,
        error.code === "rate_limited" ? { "Retry-After": "60" } : undefined,
      );
    }
    console.error(
      "[api/postmortem] unexpected failure:",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonNoStore(
      { ok: false, error: "Could not build the post-mortem right now. Try again shortly." },
      502,
    );
  }
}
