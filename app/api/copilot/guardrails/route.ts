import { NextRequest, NextResponse } from "next/server";
import { readAiPolicies } from "@/lib/aiPolicy";
import { guardrailsForContest } from "@/lib/copilotPolicy";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  const limit = await rateLimit("copilot-guardrails", clientKey(request), 120, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const params = request.nextUrl.searchParams;
  const platform = (params.get("platform") ?? "").trim().toLowerCase();
  const contestId = (params.get("contestId") ?? "").trim();
  try {
    const policies = await readAiPolicies();
    const guardrails = guardrailsForContest(
      policies,
      platform || null,
      contestId || null
    );
    return json({
      ok: true,
      guardrails,
      policies: policies.map((row) => ({
        platform: row.platform,
        contestId: row.contestId,
        policy: row.policy,
        sourceUrl: row.sourceUrl,
        notes: row.notes,
        updatedAt: row.updatedAt,
      })),
    });
  } catch (error) {
    console.error(
      "[copilot/guardrails] failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not resolve contest guardrails." }, 500);
  }
}
