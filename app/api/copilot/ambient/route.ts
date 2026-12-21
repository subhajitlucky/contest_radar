import { NextRequest, NextResponse } from "next/server";
import { readAiPolicies } from "@/lib/aiPolicy";
import { getUpcomingContests } from "@/lib/contestSchedule";
import {
  COPILOT_ACTIONS,
  buildAmbientBrief,
  evaluateCopilotAction,
  guardrailsForContest,
  isCopilotAction,
  type CopilotAction,
} from "@/lib/copilotPolicy";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

const GUIDANCE: Record<CopilotAction, string[]> = {
  time_check: [
    "First 2 minutes: read every problem and note rough difficulty.",
    "First solve target: within 15–20 minutes for the easiest problem.",
    "Rotate away from any problem after 20–25 minutes without progress.",
  ],
  checklist: [
    "Read all problems before coding.",
    "Write one edge-case test before submitting.",
    "After a wrong answer, re-read the statement before changing code.",
    "Queue at most one unsolved problem for upsolve.",
  ],
  ambient_brief: [],
  edge_cases: [
    "Smallest and largest valid input sizes.",
    "Overflow: use 64-bit integers for sums and products.",
    "Duplicates, empty input, and single-element cases.",
    "Off-by-one boundaries at the ends of arrays and intervals.",
  ],
  stress_test: [
    "Generate small random inputs with a brute-force oracle.",
    "Compare outputs across 500–2,000 random cases.",
    "Include degenerate cases: all equal values and monotone sequences.",
  ],
  complexity_review: [
    "State the time complexity of every loop and recursion branch.",
    "Check the worst case, not just the average case.",
    "Verify memory stays within the contest limit for maximum input.",
  ],
  solution_help: [
    "Solution help is permitted under this contest's policy. Open the AI Coach, paste the problem statement, and disclose AI use in your integrity attestation when required.",
  ],
};

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  const limit = await rateLimit("copilot-ambient", clientKey(request), 90, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const raw = body as Record<string, unknown>;
  const platform = typeof raw.platform === "string" ? raw.platform.trim().toLowerCase() : "";
  const contestId =
    typeof raw.contestId === "string" || typeof raw.contestId === "number"
      ? String(raw.contestId)
      : "";
  const actionRaw = raw.action ?? "ambient_brief";
  if (!isCopilotAction(actionRaw)) {
    return json(
      { ok: false, error: `action must be one of: ${COPILOT_ACTIONS.join(", ")}.` },
      400
    );
  }
  const action: CopilotAction = actionRaw;
  try {
    const [policies, contests] = await Promise.all([readAiPolicies(), getUpcomingContests()]);
    const guardrails = guardrailsForContest(policies, platform || null, contestId || null);
    const contest = contests.find((item) => {
      const matchesPlatform = !platform || item.platformKey === platform;
      const matchesId = !contestId || String(item.id) === contestId;
      return matchesPlatform && matchesId;
    });
    const evaluation = evaluateCopilotAction(guardrails, action);
    if (!evaluation.allowed) {
      return json(
        {
          ok: false,
          error: evaluation.reason,
          blocked: true,
          action,
          guardrails,
          allowedActions: guardrails.allowedActions,
        },
        403
      );
    }
    const brief = buildAmbientBrief({ contest: contest ?? null, guardrails });
    return json({
      ok: true,
      allowed: true,
      action,
      guardrails,
      contest: contest
        ? {
            id: String(contest.id),
            platformKey: contest.platformKey,
            name: contest.name,
            startTime: contest.startTime,
            endTime: contest.endTime,
            url: contest.url,
          }
        : null,
      disclosureRequired: evaluation.disclosureRequired,
      reason: evaluation.reason,
      brief,
      guidance: action === "ambient_brief" ? brief.lines : GUIDANCE[action],
    });
  } catch (error) {
    console.error("[copilot/ambient] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not build the copilot response." }, 500);
  }
}
