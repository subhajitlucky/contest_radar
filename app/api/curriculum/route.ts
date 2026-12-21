import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getWeeklyBriefForUser } from "@/lib/agentBrief";
import { buildCurriculumPlan } from "@/lib/curriculumPlan";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { getSkillGraphForUser } from "@/lib/skillGraph";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { buildCalendarAutopilotPlan } from "@/lib/autopilot";
import { parseTimefoldOptions } from "@/lib/timefold";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

async function loadCurriculum(userId: string, query: URLSearchParams, completedIds: string[]) {
  const pool = getPool();
  const [skillGraph, brief, contests, upsolveResult, attestationResult] = await Promise.all([
    getSkillGraphForUser(userId),
    getWeeklyBriefForUser(userId),
    getUpcomingContests(),
    pool
      .query<{ tags: string[] | null; status: string; created_at: Date | string }>(
        `SELECT tags, status, created_at FROM upsolve_items
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT 200`,
        [userId]
      )
      .catch(() => ({ rows: [] as Array<{ tags: string[] | null; status: string; created_at: Date | string }> })),
    pool
      .query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM integrity_attestations
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId]
      )
      .catch(() => ({ rows: [{ count: "0" }] })),
  ]);
  const rating =
    skillGraph.platforms.find((entry) => entry.platform === "codeforces")?.rating ??
    brief.rating ??
    null;
  const completed = new Set(completedIds);
  const focusTags = Array.from(
    new Set(
      upsolveResult.rows
        .filter((row) => row.status !== "done")
        .flatMap((row) => row.tags ?? [])
        .filter(Boolean)
    )
  ).slice(0, 12);
  const contestOptions = parseTimefoldOptions(query);
  const autopilotPlan = buildCalendarAutopilotPlan({
    contests,
    options: contestOptions,
    now: Date.now(),
  });
  const contestsCount = skillGraph.platforms.reduce(
    (sum, entry) => sum + entry.contestsCount,
    0
  );
  return buildCurriculumPlan({
    rating,
    linkedHandles: skillGraph.linkedCount,
    verifiedHandles: skillGraph.verifiedCount,
    contestsCount,
    practiceSolved: completed.size,
    upsolveDone: upsolveResult.rows.filter((row) => row.status === "done").length,
    integrityAttestations: Number(attestationResult.rows[0]?.count ?? 0),
    focusTags,
    completedProblemIds: completed,
    nextContests: autopilotPlan.selectedContests.slice(0, 5).map((contest) => ({
      key: contest.key,
      name: contest.name,
      platform: contest.platform,
      startTime: contest.startTime,
      url: contest.url,
    })),
  });
}

function parseCompletedIds(raw: Record<string, unknown>): string[] {
  const values = Array.isArray(raw.completedProblemIds)
    ? raw.completedProblemIds
    : Array.isArray(raw.completedIds)
      ? raw.completedIds
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    if (typeof item !== "string") continue;
    const id = item.trim().slice(0, 120);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 500) break;
  }
  return out;
}

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const plan = await loadCurriculum(user.id, request.nextUrl.searchParams, []);
    return json({ ok: true, plan });
  } catch (error) {
    console.error("[curriculum] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not build the curriculum." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("curriculum", user.id, 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const raw =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  try {
    const plan = await loadCurriculum(
      user.id,
      request.nextUrl.searchParams,
      parseCompletedIds(raw)
    );
    return json({ ok: true, plan });
  } catch (error) {
    console.error("[curriculum] POST failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not build the curriculum." }, 500);
  }
}
