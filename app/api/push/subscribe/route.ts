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
import {
  isSafePushEndpointAsync,
  isValidPushAuthKey,
  isValidPushP256dhKey,
} from "@/lib/pushEndpoint";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

interface PushSubscriptionPayload {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: "Invalid request origin." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Push storage is not configured yet." },
      { status: 503 }
    );
  }

  const limit = await rateLimit("push-subscribe", clientKey(request), 20, 600);
  if (!limit.ok) {
    return rateLimitResponse(limit);
  }

  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return NextResponse.json(
      { ok: false, error: "Push delivery is not configured yet." },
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
    subscription?: PushSubscriptionPayload;
    platforms?: unknown;
    leadMinutes?: unknown;
    platformLeadMinutes?: unknown;
    reminderOffsetsMinutes?: unknown;
    digestEnabled?: unknown;
  };
  const subscription = payload.subscription;
  const endpoint = typeof subscription?.endpoint === "string" ? subscription.endpoint : "";
  const p256dh = typeof subscription?.keys?.p256dh === "string" ? subscription.keys.p256dh : "";
  const auth = typeof subscription?.keys?.auth === "string" ? subscription.keys.auth : "";

  if (
    !(await isSafePushEndpointAsync(endpoint)) ||
    !isValidPushP256dhKey(p256dh) ||
    !isValidPushAuthKey(auth)
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid push subscription." },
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
    `INSERT INTO push_subscriptions
       (endpoint, p256dh, auth, platforms, lead_minutes, platform_lead_minutes,
        reminder_offsets_minutes, digest_enabled, user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (endpoint) DO UPDATE SET
       p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth,
       platforms = EXCLUDED.platforms,
       lead_minutes = EXCLUDED.lead_minutes,
       platform_lead_minutes = EXCLUDED.platform_lead_minutes,
       reminder_offsets_minutes = EXCLUDED.reminder_offsets_minutes,
       digest_enabled = EXCLUDED.digest_enabled,
       user_id = COALESCE(EXCLUDED.user_id, push_subscriptions.user_id)`,
    [
      endpoint,
      p256dh,
      auth,
      platforms,
      leadMinutes,
      platformLeadMinutes,
      reminderOffsetsMinutes,
      digestEnabled,
      user?.id ?? null,
    ]
  );

  return NextResponse.json({ ok: true, message: "Browser push enabled." });
}
