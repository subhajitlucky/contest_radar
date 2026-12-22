import { NextRequest, NextResponse } from "next/server";
import { recordWorkerHeartbeat } from "@/lib/judgeWorkerStore";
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
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Provide a heartbeat object." }, 400);
  }
  const raw = body as Record<string, unknown>;
  const workerId = typeof raw.workerId === "string" ? raw.workerId.trim().slice(0, 120) : "";
  if (!workerId) return json({ ok: false, error: "workerId is required." }, 400);
  const version = typeof raw.version === "string" ? raw.version.trim().slice(0, 40) : null;
  const sandboxImage =
    typeof raw.sandboxImage === "string" ? raw.sandboxImage.trim().slice(0, 120) : null;
  const processedCount =
    typeof raw.processedCount === "number" && Number.isFinite(raw.processedCount)
      ? Math.max(0, Math.floor(raw.processedCount))
      : 0;
  const currentJob =
    typeof raw.currentJob === "string" ? raw.currentJob.trim().slice(0, 120) || null : null;
  try {
    await recordWorkerHeartbeat({ workerId, version, sandboxImage, processedCount, currentJob });
    return json({ ok: true });
  } catch (error) {
    console.error("[judge/heartbeat] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not record the heartbeat." }, 500);
  }
}
