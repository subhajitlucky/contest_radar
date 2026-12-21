import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { hashPassword, validateNewPassword } from "@/lib/passwordAuth";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured yet." }, 503);
  }

  const limit = await rateLimit("auth-password-reset", clientKey(request), 10, 900);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const payload =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const token =
    typeof payload.token === "string" && payload.token.length <= 256
      ? payload.token.trim()
      : "";
  if (!/^[a-f0-9]{32,128}$/i.test(token)) {
    return json({ ok: false, error: "This reset link is invalid or has expired." }, 400);
  }
  const passwordResult = validateNewPassword(payload.newPassword);
  if (!passwordResult.ok) return json({ ok: false, error: passwordResult.error }, 400);

  const passwordHash = await hashPassword(passwordResult.value);
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tokenResult = await client.query<{ user_id: string }>(
      `UPDATE password_reset_tokens
          SET used_at = NOW()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
        RETURNING user_id`,
      [hashToken(token)]
    );
    const userId = tokenResult.rows[0]?.user_id;
    if (!userId) {
      await client.query("ROLLBACK");
      return json({ ok: false, error: "This reset link is invalid or has expired." }, 400);
    }

    await client.query(
      `UPDATE users
          SET password_hash = $2,
              password_updated_at = NOW(),
              email_verified_at = COALESCE(email_verified_at, NOW())
        WHERE id = $1`,
      [userId, passwordHash]
    );
    await client.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL", [
      userId,
    ]);
    await client.query("COMMIT");
    return json({
      ok: true,
      message: "Password updated. Sign in with your new password.",
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(
      "[auth/password/reset] failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not reset the password. Try again." }, 500);
  } finally {
    client.release();
  }
}
