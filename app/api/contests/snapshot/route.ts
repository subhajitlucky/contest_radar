import { NextResponse } from "next/server";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { effectiveAiPolicy, readAiPolicies } from "@/lib/aiPolicy";
import { signJson, signingConfigured } from "@/lib/signing";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!signingConfigured()) {
    return NextResponse.json(
      { success: false, error: "Snapshot signing is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  try {
    const [contests, aiPolicies] = await Promise.all([
      getUpcomingContests(),
      readAiPolicies(),
    ]);
    const payload = {
      version: 1,
      generatedAt: new Date().toISOString(),
      count: contests.length,
      contests: contests.map((contest) => ({
        id: contest.id,
        name: contest.name,
        platform: contest.platform,
        platformKey: contest.platformKey,
        startTime: contest.startTime,
        endTime: contest.endTime,
        durationMinutes: contest.duration,
        type: contest.type,
        url: contest.url,
        aiPolicy: effectiveAiPolicy(aiPolicies, contest.platformKey, contest.id).policy,
      })),
    };
    const signed = signJson(payload);
    if (!signed) {
      return NextResponse.json({ success: false, error: "Could not sign snapshot." }, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(
      { success: true, payload, ...signed },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } }
    );
  } catch (error) {
    console.error("[api/contests/snapshot] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ success: false, error: "Could not build snapshot." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
