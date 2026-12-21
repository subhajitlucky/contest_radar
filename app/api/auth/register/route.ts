import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendAlertEmail, siteUrl } from "@/lib/alerts";
import { SIGNUP_BINDING_COOKIE } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  hashPassword,
  normalizeAuthEmail,
  validateNewPassword,
} from "@/lib/passwordAuth";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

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

  const limit = await rateLimit("auth-register", clientKey(request), 10, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  if (!process.env.RESEND_API_KEY || !process.env.ALERT_FROM_EMAIL) {
    return json(
      {
        ok: false,
        error: "Email verification is not configured yet. Use Google or an email link if available.",
      },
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
  const passwordResult = validateNewPassword(payload.password);
  if (!passwordResult.ok) return json({ ok: false, error: passwordResult.error }, 400);

  const email = emailResult.value;
  const emailLimit = await rateLimit("auth-register-email", email, 5, 3600);
  if (!emailLimit.ok) return rateLimitResponse(emailLimit);

  const pool = getPool();
  const genericResponse = {
    ok: true,
    verificationRequired: true,
    message:
      "Check your inbox to verify your email address and finish creating your account.",
  };

  try {
    const existing = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1",
      [email]
    );

    if (existing.rows[0]) {
      // Do not touch the existing account or its password. Send a neutral
      // notice so the mailbox owner knows someone tried to sign up, while the
      // HTTP response stays identical to the new-account path.
      const base = siteUrl();
      try {
        await sendAlertEmail(
          email,
          "Your ContestRadar account already exists",
          [
            "Someone tried to create a ContestRadar account with this email address.",
            "",
            "If this was you, sign in instead (or use the password reset link on the login page):",
            `${base}/login`,
            "",
            "If this was not you, you can ignore this email. No changes were made to your account.",
          ].join("\n")
        );
      } catch (error) {
        console.error(
          "[auth/register] existing-account notice failed:",
          error instanceof Error ? error.message : error
        );
        return json(
          { ok: false, error: "Could not send the verification email. Try again later." },
          502
        );
      }
      return json(genericResponse, 202);
    }

    const passwordHash = await hashPassword(passwordResult.value);
    const token = randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);
    const bindingSecret = randomBytes(18).toString("hex");
    const bindingHash = hashToken(bindingSecret);
    const expiresAt = new Date(Date.now() + VERIFY_TOKEN_TTL_MS);
    await pool.query(
      `INSERT INTO pending_password_signups
         (token_hash, email, password_hash, binding_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [tokenHash, email, passwordHash, bindingHash, expiresAt]
    );

    const verifyUrl = `${siteUrl()}/api/auth/verify-email?token=${token}`;
    try {
      await sendAlertEmail(
        email,
        "Verify your ContestRadar email",
        [
          "Confirm your email address to finish creating your ContestRadar account:",
          "",
          verifyUrl,
          "",
          "Open this link in the same browser you used to sign up. It expires in 24 hours and can be used once.",
          "If you did not request this, ignore this email.",
        ].join("\n")
      );
    } catch (error) {
      await pool
        .query("DELETE FROM pending_password_signups WHERE token_hash = $1", [tokenHash])
        .catch(() => {});
      console.error(
        "[auth/register] verification email failed:",
        error instanceof Error ? error.message : error
      );
      return json(
        { ok: false, error: "Could not send the verification email. Try again later." },
        502
      );
    }

    const response = json(genericResponse, 202);
    response.cookies.set(SIGNUP_BINDING_COOKIE, bindingSecret, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth/verify-email",
      maxAge: Math.floor(VERIFY_TOKEN_TTL_MS / 1000),
    });
    return response;
  } catch (error) {
    console.error(
      "[auth/register] failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not create the account. Try again." }, 500);
  }
}
