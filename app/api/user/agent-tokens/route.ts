import { NextRequest, NextResponse } from "next/server";
import {
  AGENT_SCOPES,
  AGENT_TOKEN_MAX_ACTIVE_PER_USER,
  generateAgentToken,
  listAgentActionsForUser,
  normalizeAgentScopes,
  validateAgentTokenName,
} from "@/lib/agentTokens";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET() {
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const result = await getPool().query<{
      id: string;
      name: string;
      token_prefix: string;
      scopes: string[] | null;
      created_at: Date | string;
      last_used_at: Date | string | null;
      revoked_at: Date | string | null;
    }>(
      `SELECT id, name, token_prefix, scopes, created_at, last_used_at, revoked_at
         FROM agent_tokens
        WHERE user_id = $1
        ORDER BY created_at DESC, id DESC`,
      [user.id]
    );
    const actions = await listAgentActionsForUser(user.id, 10);
    return json({
      ok: true,
      scopes: AGENT_SCOPES,
      tokens: result.rows.map((row) => ({
        id: String(row.id),
        name: row.name,
        tokenPrefix: row.token_prefix,
        scopes: normalizeAgentScopes(row.scopes),
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at,
        revokedAt: row.revoked_at,
      })),
      actions,
    });
  } catch (error) {
    console.error("[user/agent-tokens] list failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load agent tokens." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("user-agent-tokens", user.id, 20, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const payload = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const name = validateAgentTokenName(payload.name);
  if (!name.ok) return json({ ok: false, error: name.error }, 400);
  const scopes = normalizeAgentScopes(payload.scopes);
  if (scopes.length === 0) {
    return json({ ok: false, error: `Select at least one scope: ${AGENT_SCOPES.join(", ")}.` }, 400);
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const active = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM agent_tokens WHERE user_id = $1 AND revoked_at IS NULL",
      [user.id]
    );
    if (Number(active.rows[0]?.count ?? 0) >= AGENT_TOKEN_MAX_ACTIVE_PER_USER) {
      await client.query("ROLLBACK");
      return json(
        { ok: false, error: `You can keep at most ${AGENT_TOKEN_MAX_ACTIVE_PER_USER} active agent tokens.` },
        400
      );
    }
    const generated = generateAgentToken();
    const inserted = await client.query<{ id: string; created_at: Date | string }>(
      `INSERT INTO agent_tokens (user_id, name, token_prefix, token_hash, scopes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, created_at`,
      [user.id, name.value, generated.tokenPrefix, generated.tokenHash, scopes]
    );
    await client.query("COMMIT");
    return json(
      {
        ok: true,
        token: generated.token,
        record: {
          id: String(inserted.rows[0].id),
          name: name.value,
          tokenPrefix: generated.tokenPrefix,
          scopes,
          createdAt: inserted.rows[0].created_at,
        },
        warning: "Copy this token now. It will not be shown again.",
      },
      201
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[user/agent-tokens] create failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not create agent token." }, 500);
  } finally {
    client.release();
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^\d+$/.test(id)) return json({ ok: false, error: "Invalid token id." }, 400);
  try {
    const result = await getPool().query(
      "UPDATE agent_tokens SET revoked_at = NOW() WHERE id = $2 AND user_id = $1 AND revoked_at IS NULL RETURNING id",
      [user.id, id]
    );
    if ((result.rowCount ?? 0) === 0) return json({ ok: false, error: "Token not found or already revoked." }, 404);
    return json({ ok: true, revoked: id });
  } catch (error) {
    console.error("[user/agent-tokens] revoke failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not revoke token." }, 500);
  }
}
