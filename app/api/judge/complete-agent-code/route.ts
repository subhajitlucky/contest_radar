import { NextRequest, NextResponse } from "next/server";
import { validateArenaJudgeCompleteInput } from "@/lib/arenaCode";
import {
  ARENA_CODE_STORAGE_NOT_READY_ERROR,
  isMissingRelationError,
} from "@/lib/arenaCodeStore";
import { completeAgentCodeSubmission } from "@/lib/agentArenaCodeStore";
import { hasValidBearerToken } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const token = process.env.JUDGE_WORKER_TOKEN?.trim();
  if (!token) return json({ ok: false, error: "Judge worker is not configured." }, 503);
  if (!hasValidBearerToken(request.headers.get("authorization"), token)) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const validated = validateArenaJudgeCompleteInput(body);
  if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
  try {
    const result = await completeAgentCodeSubmission(validated.value);
    if (!result.ok) return json({ ok: false, error: result.error }, 409);
    return json({ ok: true });
  } catch (error) {
    if (isMissingRelationError(error)) {
      return json({ ok: false, error: ARENA_CODE_STORAGE_NOT_READY_ERROR }, 503);
    }
    console.error("[judge/complete-agent-code] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not complete the agent code submission." }, 500);
  }
}
