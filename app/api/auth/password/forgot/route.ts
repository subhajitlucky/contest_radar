import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendAlertEmail, siteUrl } from "@/lib/alerts";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { normalizeAuthEmail } from "@/lib/passwordAuth";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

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

  const limit = await rateLimit("auth-password-forgot", clientKey(request), 10, 900);
  if (!limit.ok) return rateLimitResponse(limit);

  if (!process.env.RESEND_API_KEY || !process.env.ALERT_FROM_EMAIL) {
    return json(
      { ok: false, error: "Password reset email is not configured yet." },
      503
    );
  }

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
  const emailResult = normalizeAuthEmail(payload.email);
  if (!emailResult.ok) return json({ ok: false, error: emailResult.error }, 400);
  const email = emailResult.value;

  const emailLimit = await rateLimit("auth-password-forgot-email", email, 5, 3600);
  if (!emailLimit.ok) return rateLimitResponse(emailLimit);

  const response = {
    ok: true,
    message:
      "If an account with a password exists for that email, we sent a reset link. Check your inbox.",
  };

  try {
    const pool = getPool();
    const result = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 AND password_hash IS NOT NULL",
      [email]
    );
    const user = result.rows[0];
    if (!user) return json(response, 200);

    const token = randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await pool.query("DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL", [
      user.id,
    ]);
    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    const resetUrl = `${siteUrl()}/reset-password?token=${token}`;
    try {
      await sendAlertEmail(
        email,
        "Reset your ContestRadar password",
        [
          "Reset your ContestRadar password using the link below:",
          "",
          resetUrl,
          "",
          "This link expires in 30 minutes and can be used once.",
          "If you did not request a password reset, ignore this email; your password is unchanged.",
        ].join("\n")
      );
    } catch (error) {
      await pool
        .query("DELETE FROM password_reset_tokens WHERE user_id = $1 AND token_hash = $2", [
          user.id,
          tokenHash,
        ])
        .catch(() => {});
      console.error(
        "[auth/password/forgot] send failed:",
        error instanceof Error ? error.message : error
      );
    }
  } catch (error) {
    console.error(
      "[auth/password/forgot] failed:",
      error instanceof Error ? error.message : error
    );
  }

  return json(response, 200);
}
