import { NextRequest, NextResponse } from "next/server";
import { cronSkipReason } from "@/lib/schedulerMode";
import webpush from "web-push";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  contestAlertText,
  dueReminderSlots,
  effectiveLeadMinutes,
  isSnoozed,
  sanitizeDeliveryError,
  sendAlertEmail,
  sendDiscordMessage,
  sendTelegramMessage,
  formatIST,
  siteUrl,
  type AlertSubscription,
} from "@/lib/alerts";
import {
  formatDuration,
  type PlatformKey,
} from "@/lib/contestService";
import { getUpcomingContests } from "@/lib/contestSchedule";
import {
  createSafePushAgent,
  isPermanentPushSubscriptionError,
  isSafePushEndpointAsync,
  isValidPushAuthKey,
  isValidPushP256dhKey,
} from "@/lib/pushEndpoint";
import { hasValidBearerToken } from "@/lib/secureCompare";
import { dispatchContestChangeNotifications } from "@/lib/contestChangeAlerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CRON_HEARTBEAT_KEY = "alerts-cron";

interface CronAlertSubscription extends AlertSubscription {
  user_id: string | number | null;
}

interface CronPushSubscription {
  id: string;
  user_id: string | number | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  platforms: PlatformKey[];
  lead_minutes: number;
  platform_lead_minutes?: unknown;
  reminder_offsets_minutes?: number[] | null;
  snoozed_until?: Date | string | null;
}

type CronPool = ReturnType<typeof getPool>;

async function logDeliveryEvent(
  pool: CronPool,
  event: {
    userId: string | number | null;
    channel: "email" | "telegram" | "discord" | "push";
    subscriptionId: string | number;
    contestKey: string;
    status: "sent" | "failed";
    error?: string | null;
  }
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO delivery_events
         (user_id, channel, subscription_id, contest_key, status, error)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        event.userId,
        event.channel,
        event.subscriptionId,
        event.contestKey,
        event.status,
        event.error ?? null,
      ]
    );
  } catch (error) {
    console.error("[alerts/cron] delivery event log failed:", error);
  }
}

async function recordCronStart(pool: CronPool): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO cron_heartbeats (key, last_run_at, updated_at)
       VALUES ($1, NOW(), NOW())
       ON CONFLICT (key) DO UPDATE SET
         last_run_at = NOW(),
         updated_at = NOW()`,
      [CRON_HEARTBEAT_KEY]
    );
  } catch (error) {
    console.error("[alerts/cron] heartbeat start update failed:", error);
  }
}

async function recordCronSuccess(pool: CronPool): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO cron_heartbeats
         (key, last_run_at, last_success_at, last_error, updated_at)
       VALUES ($1, NOW(), NOW(), NULL, NOW())
       ON CONFLICT (key) DO UPDATE SET
         last_success_at = NOW(),
         last_error = NULL,
         updated_at = NOW()`,
      [CRON_HEARTBEAT_KEY]
    );
  } catch (error) {
    console.error("[alerts/cron] heartbeat success update failed:", error);
  }
}

async function recordCronFailure(pool: CronPool, error: unknown): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO cron_heartbeats
         (key, last_run_at, last_error, updated_at)
       VALUES ($1, NOW(), $2, NOW())
       ON CONFLICT (key) DO UPDATE SET
         last_error = EXCLUDED.last_error,
         updated_at = NOW()`,
      [CRON_HEARTBEAT_KEY, sanitizeDeliveryError(error)]
    );
  } catch (heartbeatError) {
    console.error("[alerts/cron] heartbeat failure update failed:", heartbeatError);
  }
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured" },
      { status: 503 }
    );
  }

  if (!hasValidBearerToken(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const skipReason = cronSkipReason("alerts", request.headers);
  if (skipReason) {
    return NextResponse.json({ ok: true, skipped: true, reason: skipReason });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Alert database is not configured" },
      { status: 503 }
    );
  }

  const pool = getPool();
  await recordCronStart(pool);

  try {
    const subscriptions = await pool.query<CronAlertSubscription>(
      `SELECT id, channel, destination, platforms, lead_minutes, confirmed,
              unsubscribe_token, user_id, platform_lead_minutes,
              reminder_offsets_minutes, snoozed_until
       FROM alert_subscriptions
       WHERE confirmed = TRUE
         AND (paused_until IS NULL OR paused_until <= NOW())
         AND (snoozed_until IS NULL OR snoozed_until <= NOW())`
    );

    let contests = subscriptions.rows.length ? await getUpcomingContests() : [];
    const now = Date.now();
    const base = siteUrl(request.url);
    let sent = 0;
    let failed = 0;

    for (const subscription of subscriptions.rows) {
      if (isSnoozed(subscription, now)) continue;

      const due: Array<{
        contest: (typeof contests)[number];
        slots: ReturnType<typeof dueReminderSlots>;
      }> = [];

      for (const contest of contests) {
        const matchesPlatform =
          subscription.platforms.length === 0 ||
          subscription.platforms.includes(contest.platformKey);
        if (!matchesPlatform) continue;

        const slots = dueReminderSlots({
          startTime: contest.startTime,
          now,
          effectiveLeadMinutes: effectiveLeadMinutes(
            subscription,
            contest.platformKey
          ),
          reminderOffsetsMinutes: subscription.reminder_offsets_minutes,
        });

        if (slots.length > 0) due.push({ contest, slots });
      }

      for (const { contest, slots } of due) {
        const contestKey = `${contest.platformKey}:${contest.id}`;

        for (const slot of slots) {
          const claim = await pool.query(
            `INSERT INTO alert_deliveries (subscription_id, contest_key, slot)
             VALUES ($1, $2, $3)
             ON CONFLICT DO NOTHING
             RETURNING subscription_id`,
            [subscription.id, contestKey, slot.slot]
          );

          if (claim.rowCount === 0) continue;

          try {
            if (subscription.channel === "telegram") {
              await sendTelegramMessage(
                subscription.destination,
                `${contestAlertText(contest)}\n\nManage alerts: /unsubscribe`
              );
            } else if (subscription.channel === "discord") {
              await sendDiscordMessage(subscription.destination, contestAlertText(contest));
            } else {
              const unsubscribeUrl = `${base}/api/alerts/unsubscribe?token=${subscription.unsubscribe_token}`;
              await sendAlertEmail(
                subscription.destination,
                `Contest soon: ${contest.name}`,
                contestAlertText(contest, unsubscribeUrl)
              );
            }
            sent += 1;
            await logDeliveryEvent(pool, {
              userId: subscription.user_id ?? null,
              channel: subscription.channel,
              subscriptionId: subscription.id,
              contestKey,
              status: "sent",
            });
          } catch (error) {
            failed += 1;
            await pool.query(
              `DELETE FROM alert_deliveries
               WHERE subscription_id = $1 AND contest_key = $2 AND slot = $3`,
              [subscription.id, contestKey, slot.slot]
            );
            await logDeliveryEvent(pool, {
              userId: subscription.user_id ?? null,
              channel: subscription.channel,
              subscriptionId: subscription.id,
              contestKey,
              status: "failed",
              error: sanitizeDeliveryError(error),
            });
            console.error(`[alerts/cron] delivery failed for ${contestKey}:`, error);
          }
        }
      }
    }

    let pushSent = 0;
    let pushFailed = 0;

    if (
      process.env.VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY
    ) {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || "mailto:alerts@contestradar.vercel.app",
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
      );

      const pushSubscriptions = await pool.query<CronPushSubscription>(
        `SELECT id, endpoint, p256dh, auth, platforms, lead_minutes, user_id,
                platform_lead_minutes, reminder_offsets_minutes, snoozed_until
         FROM push_subscriptions
         WHERE (paused_until IS NULL OR paused_until <= NOW())
           AND (snoozed_until IS NULL OR snoozed_until <= NOW())`
      );

      if (!subscriptions.rows.length && pushSubscriptions.rows.length) {
        contests = await getUpcomingContests();
      }

      // Connection-time lookup re-validates and pins the resolved IP in web-push's https.request.
      const pushAgent = createSafePushAgent();

      for (const subscription of pushSubscriptions.rows) {
        if (isSnoozed(subscription, now)) continue;

        // Re-resolve right before delivery to limit stale-row abuse; the agent re-checks at connect.
        if (!(await isSafePushEndpointAsync(subscription.endpoint))) {
          await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]);
          continue;
        }

        if (
          !isValidPushP256dhKey(subscription.p256dh) ||
          !isValidPushAuthKey(subscription.auth)
        ) {
          await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]);
          continue;
        }

        const due: Array<{
          contest: (typeof contests)[number];
          slots: ReturnType<typeof dueReminderSlots>;
        }> = [];

        for (const contest of contests) {
          const matchesPlatform =
            subscription.platforms.length === 0 ||
            subscription.platforms.includes(contest.platformKey);
          if (!matchesPlatform) continue;

          const slots = dueReminderSlots({
            startTime: contest.startTime,
            now,
            effectiveLeadMinutes: effectiveLeadMinutes(
              subscription,
              contest.platformKey
            ),
            reminderOffsetsMinutes: subscription.reminder_offsets_minutes,
          });

          if (slots.length > 0) due.push({ contest, slots });
        }

        contestLoop: for (const { contest, slots } of due) {
          const contestKey = `${contest.platformKey}:${contest.id}`;

          for (const slot of slots) {
            const claim = await pool.query(
              `INSERT INTO push_deliveries (subscription_id, contest_key, slot)
               VALUES ($1, $2, $3)
               ON CONFLICT DO NOTHING
               RETURNING subscription_id`,
              [subscription.id, contestKey, slot.slot]
            );

            if (claim.rowCount === 0) continue;

            try {
              await webpush.sendNotification(
                {
                  endpoint: subscription.endpoint,
                  keys: { p256dh: subscription.p256dh, auth: subscription.auth },
                },
                JSON.stringify({
                  title: `Contest soon: ${contest.name}`,
                  body: `${contest.platform} · ${formatIST(contest.startTime)} · ${formatDuration(
                    contest.duration
                  )}`,
                  url: contest.url,
                }),
                { TTL: 3600, agent: pushAgent }
              );
              pushSent += 1;
              await pool.query(
                "UPDATE push_subscriptions SET last_success_at = NOW() WHERE id = $1",
                [subscription.id]
              );
              await logDeliveryEvent(pool, {
                userId: subscription.user_id ?? null,
                channel: "push",
                subscriptionId: subscription.id,
                contestKey,
                status: "sent",
              });
            } catch (error) {
              pushFailed += 1;
              const errorText = sanitizeDeliveryError(error);

              if (isPermanentPushSubscriptionError(error)) {
                await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [
                  subscription.id,
                ]);
                await logDeliveryEvent(pool, {
                  userId: subscription.user_id ?? null,
                  channel: "push",
                  subscriptionId: subscription.id,
                  contestKey,
                  status: "failed",
                  error: errorText,
                });
                break contestLoop;
              }

              await pool.query(
                `DELETE FROM push_deliveries WHERE subscription_id = $1 AND contest_key = $2 AND slot = $3`,
                [subscription.id, contestKey, slot.slot]
              );
              await logDeliveryEvent(pool, {
                userId: subscription.user_id ?? null,
                channel: "push",
                subscriptionId: subscription.id,
                contestKey,
                status: "failed",
                error: errorText,
              });
              console.error(`[alerts/cron] push failed for ${contestKey}:`, error);
            }
          }
        }
      }
    }

    let changes: Awaited<ReturnType<typeof dispatchContestChangeNotifications>> | null = null;
    try {
      changes = await dispatchContestChangeNotifications();
    } catch (changeError) {
      console.error(
        "[alerts/cron] contest change notification run failed:",
        changeError instanceof Error ? changeError.message : changeError
      );
    }

    await recordCronSuccess(pool);

    return NextResponse.json({
      ok: true,
      subscriptions: subscriptions.rowCount,
      sent,
      failed,
      pushSent,
      pushFailed,
      changes,
    });
  } catch (error) {
    await recordCronFailure(pool, error);
    console.error("[alerts/cron] run failed:", error);
    return NextResponse.json(
      { ok: false, error: "Alert cron run failed." },
      { status: 500 }
    );
  }
}
