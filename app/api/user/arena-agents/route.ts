import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { validateAgentArenaAgentInput } from "@/lib/agentArena";
import {
  createArenaAgentForOwner,
  listArenaAgentsForOwner,
  revokeArenaAgentForOwner,
  rotateArenaAgentToken,
} from "@/lib/agentArenaStore";
import { isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export async function GET() {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const agents = await listArenaAgentsForOwner(user.id);
    return json({ ok: true, agents });
  } catch (error) {
    console.error(
      "[user/arena-agents] GET failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not load arena agents." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-arena-agents", user.id, 30, 3600);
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
  const action = typeof raw.action === "string" ? raw.action : "create";
  try {
    if (action === "rotate_token") {
      if (!isUuid(raw.id)) return json({ ok: false, error: "Invalid arena agent id." }, 400);
      const rotated = await rotateArenaAgentToken({ ownerUserId: user.id, id: raw.id });
      if (!rotated.ok) return json({ ok: false, error: rotated.error }, 404);
      return json({
        ok: true,
        agent: rotated.agent,
        token: rotated.token,
        warning: "Copy this token now. The previous token no longer works and this one is shown only once.",
      });
    }
    if (action === "create") {
      const validated = validateAgentArenaAgentInput(raw);
      if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
      const created = await createArenaAgentForOwner({ ownerUserId: user.id, value: validated.value });
      if (!created.ok) {
        return json({ ok: false, error: created.error, code: created.code }, created.code === "limit" ? 400 : 409);
      }
      return json(
        {
          ok: true,
          agent: created.agent,
          token: created.token,
          warning: "Copy this token now. It is shown only once; only a hash is stored on the server.",
        },
        201
      );
    }
    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (error) {
    console.error(
      "[user/arena-agents] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not update arena agents." }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-arena-agents", user.id, 60, 3600);
  if (!limit.ok) return rateLimitResponse(limit);
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return json({ ok: false, error: "Invalid arena agent id." }, 400);
  try {
    const revoked = await revokeArenaAgentForOwner({ ownerUserId: user.id, id });
    if (!revoked) return json({ ok: false, error: "Arena agent not found." }, 404);
    return json({ ok: true, revoked: id });
  } catch (error) {
    console.error(
      "[user/arena-agents] DELETE failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not revoke the arena agent." }, 500);
  }
}
