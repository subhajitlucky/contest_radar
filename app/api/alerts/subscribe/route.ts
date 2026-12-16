import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  buildAlertConfirmationEmail,
  isValidEmail,
  normalizeLeadMinutes,
  normalizePlatforms,
  sendAlertEmail,
  siteUrl,
} from "@/lib/alerts";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Alert database is not configured yet." },
      { status: 503 }
    );
  }

  const limit = await rateLimit("alerts-subscribe", clientKey(request), 10, 600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  if (!process.env.RESEND_API_KEY || !process.env.ALERT_FROM_EMAIL) {
    return NextResponse.json(
      { ok: false, error: "Email delivery is not configured yet." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as {
    email?: unknown;
    platforms?: unknown;
    leadMinutes?: unknown;
  };
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";

  if (!isValidEmail(email)) {
    return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }

  const emailLimit = await rateLimit("alerts-subscribe:email", email, 3, 3600);
  if (!emailLimit.ok) {
    return rateLimitResponse(emailLimit);
  }

  const platforms = normalizePlatforms(payload.platforms);
  const leadMinutes = normalizeLeadMinutes(payload.leadMinutes);
  const confirmToken = randomUUID();
  const unsubscribeToken = randomUUID();
  const pool = getPool();
  const user = await getSessionUser();

  // New rows and existing unconfirmed rows use confirm_token. Existing confirmed
  // rows keep their active settings and tokens intact and store the proposed
  // change in pending_* until the owner confirms it. Ownership (user_id) is never
  // touched on conflict.
  const upsert = await pool.query<{ confirmed: boolean }>(
    `INSERT INTO alert_subscriptions
       (channel, destination, platforms, lead_minutes, confirmed, confirm_token, unsubscribe_token, user_id)
     VALUES ('email', $1, $2, $3, FALSE, $4, $5, $6)
     ON CONFLICT (channel, destination) DO UPDATE SET
       platforms = CASE
         WHEN alert_subscriptions.confirmed THEN alert_subscriptions.platforms
         ELSE EXCLUDED.platforms
       END,
       lead_minutes = CASE
         WHEN alert_subscriptions.confirmed THEN alert_subscriptions.lead_minutes
         ELSE EXCLUDED.lead_minutes
       END,
       confirm_token = CASE
         WHEN alert_subscriptions.confirmed THEN alert_subscriptions.confirm_token
         ELSE EXCLUDED.confirm_token
       END,
       unsubscribe_token = CASE
         WHEN alert_subscriptions.confirmed THEN alert_subscriptions.unsubscribe_token
         ELSE EXCLUDED.unsubscribe_token
       END,
       pending_platforms = CASE
         WHEN alert_subscriptions.confirmed THEN EXCLUDED.platforms
         ELSE NULL
       END,
       pending_lead_minutes = CASE
         WHEN alert_subscriptions.confirmed THEN EXCLUDED.lead_minutes
         ELSE NULL
       END,
       pending_confirm_token = CASE
         WHEN alert_subscriptions.confirmed THEN EXCLUDED.confirm_token
         ELSE NULL
       END,
       pending_created_at = CASE
         WHEN alert_subscriptions.confirmed THEN NOW()
         ELSE NULL
       END
     RETURNING confirmed`,
    [email, platforms, leadMinutes, confirmToken, unsubscribeToken, user?.id ?? null]
  );

  const wasConfirmed = Boolean(upsert.rows[0]?.confirmed);
  const base = siteUrl(request.url);
  const confirmUrl = `${base}/api/alerts/confirm?token=${confirmToken}`;
  const message = buildAlertConfirmationEmail({
    confirmed: wasConfirmed,
    confirmUrl,
    platforms,
    leadMinutes,
  });

  try {
    await sendAlertEmail(email, message.subject, message.text);

    return NextResponse.json({
      ok: true,
      message: "Check your inbox for a confirmation link.",
    });
  } catch (error) {
    console.error("[alerts/subscribe] send failed:", error);

    if (wasConfirmed) {
      // Keep the confirmed subscription active and discard the pending token
      // whose email was never delivered.
      try {
        await pool.query(
          `UPDATE alert_subscriptions
           SET pending_platforms = NULL,
               pending_lead_minutes = NULL,
               pending_confirm_token = NULL,
               pending_created_at = NULL
           WHERE channel = 'email'
             AND destination = $1
             AND pending_confirm_token = $2`,
          [email, confirmToken]
        );
      } catch (cleanupError) {
        console.error("[alerts/subscribe] pending cleanup failed:", cleanupError);
      }
    }

    return NextResponse.json(
      { ok: false, error: "Could not send the confirmation email. Try again later." },
      { status: 502 }
    );
  }
}
