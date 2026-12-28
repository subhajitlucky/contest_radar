import { NextRequest, NextResponse } from "next/server";
import { cronSkipReason } from "@/lib/schedulerMode";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getUpcomingContests } from "@/lib/contestSchedule";
import {
  buildWeeklyDigestEmail,
  digestWeekStart,
  isSnoozed,
  sanitizeDeliveryError,
  selectDigestContests,
  sendAlertEmail,
  siteUrl,
} from "@/lib/alerts";
import type { PlatformKey } from "@/lib/contestService";
import { hasValidBearerToken } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";

const DIGEST_BATCH_LIMIT = 200;

interface DigestSubscription {
  id: string | number;
  destination: string;
  platforms: PlatformKey[] | null;
  unsubscribe_token: string;
  snoozed_until?: Date | string | null;
}

function isMissingSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  if (code === "42P01" || code === "42703") return true;

  if ("message" in error && typeof (error as { message?: unknown }).message === "string") {
    const message = (error as { message: string }).message;
    return /relation .+ does not exist|column .+ does not exist/i.test(message);
  }

  return false;
}

async function handleDigest(request: NextRequest) {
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

  const skipReason = cronSkipReason("digest", request.headers);
  if (skipReason) {
    return NextResponse.json({ ok: true, skipped: true, reason: skipReason });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Alert database is not configured" },
      { status: 503 }
    );
  }

  const now = Date.now();
  const weekStart = digestWeekStart(now);

  if (!process.env.RESEND_API_KEY || !process.env.ALERT_FROM_EMAIL) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "Email delivery is not configured",
      weekStart,
      sent: 0,
      failed: 0,
    });
  }

  try {
    const pool = getPool();
    const base = siteUrl(request.url);
    let contests: Awaited<ReturnType<typeof getUpcomingContests>> | null = null;
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let totalSubscriptions = 0;
    let cursor = "0";
    let batches = 0;
    const startedAt = Date.now();

    while (batches < 50 && Date.now() - startedAt < 45_000) {
      batches += 1;
      const subscriptions = await pool.query<DigestSubscription>(
        `SELECT id, destination, platforms, unsubscribe_token, snoozed_until
         FROM alert_subscriptions
         WHERE confirmed = TRUE
           AND channel = 'email'
           AND digest_enabled = TRUE
           AND (paused_until IS NULL OR paused_until <= NOW())
           AND (snoozed_until IS NULL OR snoozed_until <= NOW())
           AND id > $1::bigint
         ORDER BY id
         LIMIT $2`,
        [cursor, DIGEST_BATCH_LIMIT]
      );

      const rows = subscriptions.rows;
      if (rows.length === 0) break;
      totalSubscriptions += rows.length;
      cursor = String(rows[rows.length - 1]?.id);

      if (!contests) {
        contests = await getUpcomingContests();
      }

      for (const subscription of rows) {
        if (isSnoozed(subscription, now)) {
          skipped += 1;
          continue;
        }

        const digestContests = selectDigestContests(contests, {
          platforms: subscription.platforms ?? [],
          now,
        });

        if (digestContests.length === 0) {
          skipped += 1;
          continue;
        }

        const claim = await pool.query(
          `INSERT INTO alert_digest_runs (subscription_id, week_start)
           VALUES ($1, $2::date)
           ON CONFLICT (subscription_id, week_start) DO NOTHING
           RETURNING subscription_id`,
          [subscription.id, weekStart]
        );

        if (claim.rowCount === 0) {
          skipped += 1;
          continue;
        }

        try {
          const unsubscribeUrl = `${base}/api/alerts/unsubscribe?token=${encodeURIComponent(
            subscription.unsubscribe_token
          )}`;
          const message = buildWeeklyDigestEmail({
            contests: digestContests,
            unsubscribeUrl,
          });
          await sendAlertEmail(
            subscription.destination,
            message.subject,
            message.text
          );
          sent += 1;
        } catch (error) {
          failed += 1;
          try {
            await pool.query(
              `DELETE FROM alert_digest_runs
               WHERE subscription_id = $1 AND week_start = $2::date`,
              [subscription.id, weekStart]
            );
          } catch (releaseError) {
            console.error(
              "[alerts/digest] claim release failed:",
              sanitizeDeliveryError(releaseError)
            );
          }
          console.error(
            `[alerts/digest] delivery failed for subscription ${subscription.id}:`,
            sanitizeDeliveryError(error)
          );
        }
      }

      if (rows.length < DIGEST_BATCH_LIMIT) break;
    }

    return NextResponse.json({
      ok: true,
      weekStart,
      subscriptions: totalSubscriptions,
      sent,
      failed,
      skipped,
    });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      console.error(
        "[alerts/digest] digest storage is not migrated:",
        sanitizeDeliveryError(error)
      );
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "Digest storage is not configured",
        weekStart,
        sent: 0,
        failed: 0,
      });
    }

    console.error("[alerts/digest] run failed:", sanitizeDeliveryError(error));
    return NextResponse.json(
      { ok: false, error: "Digest run failed." },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleDigest(request);
}

export async function POST(request: NextRequest) {
  return handleDigest(request);
}
