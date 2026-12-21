import { NextRequest, NextResponse } from "next/server";
import { buildGhostReplay } from "@/lib/ghostCoach";
import {
  PostmortemFetchError,
  createPostmortemCaches,
  isValidPostmortemHandle,
  loadPostmortem,
  parseContestId,
  postmortemErrorStatus,
} from "@/lib/postmortem";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const caches = createPostmortemCaches();

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  const limit = await rateLimit("ghost-coach", clientKey(request), 30, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const params = request.nextUrl.searchParams;
  const handle = (params.get("handle") ?? "").trim();
  if (!handle || !isValidPostmortemHandle(handle)) {
    return json({ ok: false, error: "Enter a valid Codeforces handle." }, 400);
  }
  const rawContestId = params.get("contestId");
  let contestId: number | null = null;
  if (rawContestId !== null && rawContestId.trim() !== "") {
    contestId = parseContestId(rawContestId);
    if (contestId === null) return json({ ok: false, error: "Enter a valid contest id." }, 400);
  }
  try {
    const payload = await loadPostmortem({ handle, contestId }, { caches });
    if (!payload.selected) {
      return json(
        { ok: false, error: "No rated contest found for this handle yet." },
        404
      );
    }
    const replay = buildGhostReplay(payload.selected.analytics);
    return json({
      ok: true,
      handle: payload.profile.handle,
      contest: payload.selected.contest,
      replay,
    });
  } catch (error) {
    if (error instanceof PostmortemFetchError) {
      const status = postmortemErrorStatus(error.code);
      const response = json({ ok: false, error: error.message }, status);
      if (error.code === "rate_limited") response.headers.set("Retry-After", "60");
      return response;
    }
    console.error("[ghost-coach] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not build the ghost replay right now." }, 502);
  }
}
