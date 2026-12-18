import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { extractUnsolvedFromCodeforcesStatus } from "@/lib/upsolve";
import { addUpsolveItem } from "@/lib/upsolveStore";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-upsolve-sync", user.id, 10, 600);
  if (!limit.ok) return rateLimitResponse(limit);

  try {
    const pool = getPool();
    const [handleResult, userResult] = await Promise.all([
      pool.query<{ handle: string }>(
        "SELECT handle FROM user_platform_handles WHERE user_id = $1 AND platform = 'codeforces'",
        [user.id]
      ),
      pool.query<{ cf_handle: string | null }>("SELECT cf_handle FROM users WHERE id = $1", [user.id]),
    ]);
    const handle = handleResult.rows[0]?.handle ?? userResult.rows[0]?.cf_handle ?? "";
    if (!handle) {
      return json({ ok: false, error: "Link a Codeforces handle in Profile first." }, 400);
    }

    const response = await fetch(
      `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=200`,
      {
        headers: { Accept: "application/json", "User-Agent": "ContestRadar/1.0" },
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!response.ok) {
      return json({ ok: false, error: `Codeforces answered HTTP ${response.status}.` }, 502);
    }
    const payload = (await response.json()) as { status?: string; result?: unknown[]; comment?: string };
    if (payload.status !== "OK" || !Array.isArray(payload.result)) {
      return json({ ok: false, error: payload.comment || "Codeforces did not return submissions." }, 502);
    }

    const drafts = extractUnsolvedFromCodeforcesStatus(payload.result, 50);
    const items = [];
    for (const draft of drafts) {
      items.push(await addUpsolveItem(user.id, draft, { source: "codeforces-sync", reopenExisting: false }));
    }
    return json({
      ok: true,
      handle,
      scanned: payload.result.length,
      unsolvedFound: drafts.length,
      synced: items.length,
    });
  } catch (error) {
    console.error("[api/upsolve/sync] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not sync Codeforces submissions right now." }, 502);
  }
}
