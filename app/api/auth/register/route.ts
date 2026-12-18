import { NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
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

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { code?: unknown }).code === "23505";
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
  const pool = getPool();

  try {
    const existing = await pool.query<{ id: string; has_password: boolean }>(
      "SELECT id, (password_hash IS NOT NULL) AS has_password FROM users WHERE email = $1",
      [email]
    );
    if (existing.rows[0]) {
      return json(
        {
          ok: false,
          error: existing.rows[0].has_password
            ? "An account with this email already exists. Sign in instead."
            : "An account with this email already exists. Sign in with Google or an email link, then set a password in Profile.",
        },
        409
      );
    }

    const passwordHash = await hashPassword(passwordResult.value);
    const inserted = await pool.query<{ id: string; email: string }>(
      `INSERT INTO users (email, password_hash, password_updated_at, last_login_at)
       VALUES ($1, $2, NOW(), NOW())
       RETURNING id, email`,
      [email, passwordHash]
    );
    const user = inserted.rows[0];
    await createSession(String(user.id));

    return json(
      {
        ok: true,
        user: { id: String(user.id), email: user.email },
        message: "Account created. You are signed in.",
      },
      201
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return json(
        { ok: false, error: "An account with this email already exists. Sign in instead." },
        409
      );
    }
    console.error(
      "[auth/register] failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not create the account. Try again." }, 500);
  }
}
