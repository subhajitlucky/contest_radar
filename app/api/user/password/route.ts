import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, revokeOtherSessions } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { hashPassword, validateNewPassword, verifyPassword } from "@/lib/passwordAuth";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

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
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);

  const limit = await rateLimit("user-password", user.id, 10, 3600);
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

  const newPassword = validateNewPassword(payload.newPassword);
  if (!newPassword.ok) return json({ ok: false, error: newPassword.error }, 400);

  try {
    const pool = getPool();
    const result = await pool.query<{ password_hash: string | null }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [user.id]
    );
    const existingHash = result.rows[0]?.password_hash ?? null;

    if (existingHash) {
      const currentPassword =
        typeof payload.currentPassword === "string" ? payload.currentPassword : "";
      if (!currentPassword) {
        return json({ ok: false, error: "Enter your current password." }, 400);
      }
      const valid = await verifyPassword(currentPassword, existingHash);
      if (!valid) {
        return json({ ok: false, error: "Current password is incorrect." }, 400);
      }
      if (currentPassword === newPassword.value) {
        return json(
          { ok: false, error: "Choose a password different from the current one." },
          400
        );
      }
    }

    const passwordHash = await hashPassword(newPassword.value);
    await pool.query(
      "UPDATE users SET password_hash = $2, password_updated_at = NOW() WHERE id = $1",
      [user.id, passwordHash]
    );
    await revokeOtherSessions(user.id);

    return json({
      ok: true,
      hasPassword: true,
      message: existingHash ? "Password changed." : "Password set. You can now sign in with it.",
    });
  } catch (error) {
    console.error(
      "[user/password] failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not update the password. Try again." }, 500);
  }
}
