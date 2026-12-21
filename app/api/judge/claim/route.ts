import { NextRequest, NextResponse } from "next/server";
import {
  ARENA_CODE_STORAGE_NOT_READY_ERROR,
  claimNextCodeSubmission,
  isMissingRelationError,
} from "@/lib/arenaCodeStore";
import { hasValidBearerToken } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function workerToken(): string | null {
  const token = process.env.JUDGE_WORKER_TOKEN?.trim();
  return token ? token : null;
}

export async function POST(request: NextRequest) {
  const token = workerToken();
  if (!token) {
    return json({ ok: false, error: "Judge worker is not configured." }, 503);
  }
  if (!hasValidBearerToken(request.headers.get("authorization"), token)) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const distDir = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
  const workerId =
    typeof distDir.workerId === "string" ? distDir.workerId.trim().slice(0, 120) : "";
  if (!workerId) {
    return json({ ok: false, error: "workerId is required." }, 400);
  }
  try {
    const claimed = await claimNextCodeSubmission(workerId);
    if (!claimed) {
      return new NextResponse(null, { status: 204, headers: NO_STORE });
    }
    return json({ ok: true, ...claimed });
  } catch (error) {
    if (isMissingRelationError(error)) {
      return json({ ok: false, error: ARENA_CODE_STORAGE_NOT_READY_ERROR }, 503);
    }
    console.error("[judge/claim] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not claim a submission." }, 500);
  }
}
