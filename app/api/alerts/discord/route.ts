import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  normalizeDigestEnabled,
  normalizeLeadMinutes,
  normalizePlatformLeadMinutes,
  normalizePlatforms,
  normalizeReminderOffsetsMinutes,
} from "@/lib/alerts";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

function validDiscordWebhook(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (!["discord.com", "discordapp.com"].includes(url.hostname)) return false;
    return url.pathname.startsWith("/api/webhooks/");
  } catch {
    return false;
  }
}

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

  const limit = await rateLimit("alerts-discord", clientKey(request), 10, 600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as {
    webhookUrl?: unknown;
    platforms?: unknown;
    leadMinutes?: unknown;
    platformLeadMinutes?: unknown;
    reminderOffsetsMinutes?: unknown;
    digestEnabled?: unknown;
  };
  const webhookUrl = typeof payload.webhookUrl === "string" ? payload.webhookUrl.trim() : "";

  if (!validDiscordWebhook(webhookUrl)) {
    return NextResponse.json(
      { ok: false, error: "Paste a valid Discord webhook URL." },
      { status: 400 }
    );
  }

  const platforms = normalizePlatforms(payload.platforms);
  const leadMinutes = normalizeLeadMinutes(payload.leadMinutes);
  const platformLeadMinutes = normalizePlatformLeadMinutes(payload.platformLeadMinutes);
  const reminderOffsetsMinutes = normalizeReminderOffsetsMinutes(
    payload.reminderOffsetsMinutes
  );
  const digestEnabled = normalizeDigestEnabled(payload.digestEnabled);
  const user = await getSessionUser();

  await getPool().query(
    `INSERT INTO alert_subscriptions
       (channel, destination, platforms, lead_minutes, platform_lead_minutes,
        reminder_offsets_minutes, digest_enabled, confirmed, unsubscribe_token, user_id)
     VALUES ('discord', $1, $2, $3, $4, $5, $6, TRUE, $7, $8)
     ON CONFLICT (channel, destination) DO UPDATE SET
       platforms = EXCLUDED.platforms,
       lead_minutes = EXCLUDED.lead_minutes,
       platform_lead_minutes = EXCLUDED.platform_lead_minutes,
       reminder_offsets_minutes = EXCLUDED.reminder_offsets_minutes,
       digest_enabled = EXCLUDED.digest_enabled,
       confirmed = TRUE,
       unsubscribe_token = EXCLUDED.unsubscribe_token,
       user_id = COALESCE(EXCLUDED.user_id, alert_subscriptions.user_id)`,
    [
      webhookUrl,
      platforms,
      leadMinutes,
      platformLeadMinutes,
      reminderOffsetsMinutes,
      digestEnabled,
      randomUUID(),
      user?.id ?? null,
    ]
  );

  return NextResponse.json({ ok: true, message: "Discord reminders enabled." });
}
