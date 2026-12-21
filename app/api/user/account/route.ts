import { NextRequest, NextResponse } from "next/server";
import { destroySession, getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured yet." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);

  const limit = await rateLimit("user-account-delete", user.id, 5, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    (body as { confirm?: unknown }).confirm !== "DELETE"
  ) {
    return json(
      { ok: false, error: 'Type "DELETE" to confirm permanent account deletion.' },
      400
    );
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query<{ email: string }>(
      "SELECT email FROM users WHERE id = $1 FOR UPDATE",
      [user.id]
    );
    const email = userResult.rows[0]?.email;
    if (!email) {
      await client.query("ROLLBACK");
      return json({ ok: false, error: "Account not found." }, 404);
    }

    await client.query("DELETE FROM pending_password_signups WHERE email = $1", [email]);
    await client.query("DELETE FROM login_tokens WHERE email = $1", [email]);
    await client.query("DELETE FROM agent_action_log WHERE user_id = $1", [user.id]);
    await client.query("DELETE FROM delivery_events WHERE user_id = $1", [user.id]);
    await client.query(
      `DELETE FROM contest_change_deliveries
        WHERE (subscription_type = 'alert' AND subscription_id IN (
                 SELECT id FROM alert_subscriptions
                  WHERE user_id = $1
                     OR (channel = 'email' AND lower(destination) = lower($2))
               ))
           OR (subscription_type = 'push' AND subscription_id IN (
                 SELECT id FROM push_subscriptions WHERE user_id = $1
               ))`,
      [user.id, email]
    );
    await client.query(
      `DELETE FROM alert_subscriptions
        WHERE user_id = $1
           OR (channel = 'email' AND lower(destination) = lower($2))`,
      [user.id, email]
    );
    await client.query("DELETE FROM push_subscriptions WHERE user_id = $1", [user.id]);

    const deleted = await client.query("DELETE FROM users WHERE id = $1 RETURNING id", [user.id]);
    if ((deleted.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return json({ ok: false, error: "Account not found." }, 404);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(
      "[user/account] delete failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not delete the account. Try again." }, 500);
  } finally {
    client.release();
  }

  await destroySession().catch(() => {});
  return json({ ok: true, deleted: true });
}
