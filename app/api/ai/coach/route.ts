import { NextRequest, NextResponse } from "next/server";
import { AiCoachError, generateAiCoachDirect } from "@/lib/aiCoach";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }

  const limit = await rateLimit("ai-coach", clientKey(request), 40, 600);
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
  const payload = body as { settings?: unknown; prompt?: unknown };
  const prompt = payload.prompt as { system?: unknown; user?: unknown } | undefined;
  if (
    !prompt ||
    typeof prompt !== "object" ||
    typeof prompt.system !== "string" ||
    typeof prompt.user !== "string" ||
    prompt.system.length > 10_000 ||
    prompt.user.length > 80_000
  ) {
    return json({ ok: false, error: "Prompt data is missing or too large." }, 400);
  }

  try {
    const text = await generateAiCoachDirect({
      settings: payload.settings,
      prompt: { system: prompt.system, user: prompt.user },
    });
    return json({ ok: true, text });
  } catch (error) {
    if (error instanceof AiCoachError) {
      return json(
        {
          ok: false,
          code: error.code,
          error: error.message,
          ...(error.status !== undefined ? { status: error.status } : {}),
        },
        error.code === "validation" ? 400 : 502
      );
    }
    console.error(
      "[api/ai/coach] failed:",
      error instanceof Error ? error.message : error
    );
    return json(
      { ok: false, code: "server_error", error: "Could not generate AI coaching right now." },
      502
    );
  }
}
