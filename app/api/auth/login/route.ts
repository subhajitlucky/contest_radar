import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  hashPassword,
  normalizeAuthEmail,
  verifyPassword,
} from "@/lib/passwordAuth";
import {
  checkRateLimit,
  clientKey,
  rateLimit,
  rateLimitResponse,
  resetRateLimit,
} from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const INVALID_CREDENTIALS =
  "Invalid email or password. If you normally sign in with Google or an email link, use that option instead.";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured yet." }, 503);
  }

  const ip = clientKey(request);
  const ipLimit = await rateLimit("auth-login-ip", ip, 30, 600);
  if (!ipLimit.ok) return rateLimitResponse(ipLimit);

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
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!password) {
    return json({ ok: false, error: "Enter your password." }, 400);
  }

  const email = emailResult.value;
  const emailKey = createHash("sha256").update(email).digest("hex");
  const ipFailureKey = `${emailKey}:${ip}`;
  const [ipFailure, emailFailure] = await Promise.all([
    checkRateLimit("auth-login-failed", ipFailureKey, 10, 600),
    checkRateLimit("auth-login-failed-email", emailKey, 30, 900),
  ]);
  if (!ipFailure.ok) return rateLimitResponse(ipFailure);
  if (!emailFailure.ok) return rateLimitResponse(emailFailure);

  const recordFailure = async (): Promise<void> => {
    await Promise.all([
      rateLimit("auth-login-failed", ipFailureKey, 10, 600),
      rateLimit("auth-login-failed-email", emailKey, 30, 900),
    ]);
  };

  try {
    const pool = getPool();
    const result = await pool.query<{
      id: string;
      email: string;
      password_hash: string | null;
      email_verified_at: Date | string | null;
    }>(
      "SELECT id, email, password_hash, email_verified_at FROM users WHERE email = $1",
      [email]
    );
    const user = result.rows[0];

    if (!user?.password_hash || !user.email_verified_at) {
      // Spend comparable time on unknown/unverified accounts to reduce timing signals.
      await hashPassword(password).catch(() => {});
      await recordFailure();
      return json({ ok: false, error: INVALID_CREDENTIALS }, 401);
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      await recordFailure();
      return json({ ok: false, error: INVALID_CREDENTIALS }, 401);
    }

    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [user.id]);
    await Promise.all([
      resetRateLimit("auth-login-failed", ipFailureKey),
      resetRateLimit("auth-login-failed-email", emailKey),
    ]);
    await createSession(String(user.id));

    return json({
      ok: true,
      user: { id: String(user.id), email: user.email },
      message: "Signed in.",
    });
  } catch (error) {
    console.error("[auth/login] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not sign in right now. Try again." }, 500);
  }
}
