import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { isSafePushEndpoint } from "@/lib/pushEndpoint";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const MAX_ENDPOINT_LENGTH = 4096;

async function handleUnsubscribe(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Push storage is not configured yet." },
      { status: 503 }
    );
  }

  const limit = await rateLimit("push-unsubscribe", clientKey(request), 30, 600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }

  const rawEndpoint =
    body && typeof body === "object" && "endpoint" in body
      ? (body as { endpoint?: unknown }).endpoint
      : undefined;
  const endpoint = typeof rawEndpoint === "string" ? rawEndpoint.trim() : "";

  if (
    !endpoint ||
    endpoint.length > MAX_ENDPOINT_LENGTH ||
    !isSafePushEndpoint(endpoint)
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid push endpoint." },
      { status: 400 }
    );
  }

  try {
    await getPool().query("DELETE FROM push_subscriptions WHERE endpoint = $1", [
      endpoint,
    ]);
  } catch (error) {
    console.error("[API/push/unsubscribe] delete failed:", error);
    return NextResponse.json(
      { ok: false, error: "Could not disable browser push." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: "Browser push disabled.",
  });
}

export async function POST(request: NextRequest) {
  return handleUnsubscribe(request);
}

export async function DELETE(request: NextRequest) {
  return handleUnsubscribe(request);
}
