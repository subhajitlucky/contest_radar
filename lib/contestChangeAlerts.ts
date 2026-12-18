import webpush from "web-push";
import { getPool, isDatabaseConfigured } from "./db";
import { PLATFORM_META, formatDuration, type PlatformKey } from "./contestService";
import type { ContestRecord } from "./contestDiff";
import { formatIST, sanitizeDeliveryError, sendAlertEmail, sendDiscordMessage, sendTelegramMessage } from "./alerts";
import {
  createSafePushAgent,
  isPermanentPushSubscriptionError,
  isSafePushEndpointAsync,
  isValidPushAuthKey,
  isValidPushP256dhKey,
} from "./pushEndpoint";

export const CHANGE_ALERT_CURSOR_KEY = "contest-change-alerts";
export const CHANGE_ALERT_MAX_SNAPSHOTS = 50;
const CHANGE_ALERT_SUBSCRIBER_LIMIT = 300;

export type ContestChangeKind = "moved" | "cancelled" | "updated";

export type SnapshotChangeRow = {
  id: string | number;
  platform: string;
  contest_id: string;
  change_type: string;
  snapshot_at?: string | Date | null;
  previous: unknown | null;
  current: unknown | null;
};

export type ClassifiedContestChange = {
  snapshotId: string;
  snapshotAt: string | null;
  platform: string;
  platformName: string;
  contestId: string;
  kind: ContestChangeKind;
  title: string;
  url: string | null;
  previous: ContestRecord | null;
  current: ContestRecord | null;
  previousStart: string | null;
  nextStart: string | null;
  previousEnd: string | null;
  nextEnd: string | null;
};

export type ContestChangeMessage = {
  subject: string;
  text: string;
};

export type ContestChangeDispatchSummary = {
  snapshots: number;
  changes: number;
  sent: number;
  failed: number;
  pushSent: number;
  pushFailed: number;
  skipped: number;
};

type AlertSubscriberRow = {
  id: string | number;
  channel: "email" | "telegram" | "discord";
  destination: string;
  platforms: string[] | null;
  unsubscribe_token: string;
  user_id: string | number | null;
};

type PushSubscriberRow = {
  id: string | number;
  endpoint: string;
  p256dh: string;
  auth: string;
  platforms: string[] | null;
  user_id: string | number | null;
};

function emptySummary(): ContestChangeDispatchSummary {
  return { snapshots: 0, changes: 0, sent: 0, failed: 0, pushSent: 0, pushFailed: 0, skipped: 0 };
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function parseRecord(value: unknown): ContestRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const name = asNonEmptyString(candidate.name);
  const startTime = asNonEmptyString(candidate.startTime);
  const endTime = asNonEmptyString(candidate.endTime);
  if (!name || !startTime || !endTime) return null;
  return {
    platform: asNonEmptyString(candidate.platform) ?? "",
    contestId: String(candidate.contestId ?? ""),
    name,
    url: asNonEmptyString(candidate.url) ?? "",
    startTime,
    endTime,
    durationMinutes:
      typeof candidate.durationMinutes === "number" && Number.isFinite(candidate.durationMinutes)
        ? candidate.durationMinutes
        : Math.max(0, Math.round((Date.parse(endTime) - Date.parse(startTime)) / 60000)) || 0,
    type: asNonEmptyString(candidate.type) ?? "Contest",
    difficulty: asNonEmptyString(candidate.difficulty),
    participants:
      typeof candidate.participants === "number" && Number.isFinite(candidate.participants)
        ? candidate.participants
        : null,
    description: asNonEmptyString(candidate.description),
    isActive: candidate.isActive !== false,
  };
}

function platformLabel(platform: string): string {
  return Object.hasOwn(PLATFORM_META, platform)
    ? PLATFORM_META[platform as PlatformKey].name
    : platform;
}

export function classifyContestChange(
  row: SnapshotChangeRow,
  now: number = Date.now()
): ClassifiedContestChange | null {
  const previous = parseRecord(row.previous);
  const current = parseRecord(row.current);
  let kind: ContestChangeKind | null = null;

  if (row.change_type === "updated") {
    if (!previous || !current) return null;
    const timeChanged =
      previous.startTime !== current.startTime || previous.endTime !== current.endTime;
    const detailsChanged =
      previous.name !== current.name ||
      previous.url !== current.url ||
      previous.durationMinutes !== current.durationMinutes;
    if (timeChanged) kind = "moved";
    else if (detailsChanged) kind = "updated";
    else return null;
  } else if (row.change_type === "removed") {
    if (!previous) return null;
    // Only announce cancellations for rounds that have not already finished.
    const endMs = Date.parse(previous.endTime);
    if (!Number.isFinite(endMs) || endMs <= now) return null;
    kind = "cancelled";
  } else {
    return null;
  }

  const snapshotAt = row.snapshot_at ? new Date(row.snapshot_at).toISOString() : null;
  return {
    snapshotId: String(row.id),
    snapshotAt,
    platform: row.platform,
    platformName: platformLabel(row.platform),
    contestId: row.contest_id,
    kind,
    title: current?.name ?? previous?.name ?? row.contest_id,
    url: current?.url ?? previous?.url ?? null,
    previous,
    current,
    previousStart: previous?.startTime ?? null,
    nextStart: current?.startTime ?? null,
    previousEnd: previous?.endTime ?? null,
    nextEnd: current?.endTime ?? null,
  };
}

export function contestChangeMessage(
  change: ClassifiedContestChange,
  unsubscribeUrl?: string
): ContestChangeMessage {
  const lines: string[] = [];
  let subject = `Contest updated: ${change.title}`;

  if (change.kind === "moved") {
    subject = `Contest moved: ${change.title}`;
    lines.push(`${change.title} (${change.platformName}) moved on ContestRadar.`);
    if (change.previousStart && change.nextStart) {
      lines.push(`Starts: ${formatIST(change.previousStart)} → ${formatIST(change.nextStart)}`);
    }
    if (change.previousEnd && change.nextEnd && change.previousEnd !== change.nextEnd) {
      lines.push(`Ends: ${formatIST(change.previousEnd)} → ${formatIST(change.nextEnd)}`);
    }
    if (change.current) {
      lines.push(`Duration: ${formatDuration(change.current.durationMinutes)}`);
    }
  } else if (change.kind === "cancelled") {
    subject = `Contest removed: ${change.title}`;
    lines.push(`${change.title} (${change.platformName}) is no longer listed on ContestRadar.`);
    if (change.previousStart) {
      lines.push(`Previously scheduled: ${formatIST(change.previousStart)}`);
    }
    if (change.previous) {
      lines.push(`Planned duration: ${formatDuration(change.previous.durationMinutes)}`);
    }
    lines.push("It may have been cancelled or moved to another platform page.");
  } else {
    lines.push(`${change.title} (${change.platformName}) has updated details on ContestRadar.`);
    if (change.previous && change.current && change.previous.name !== change.current.name) {
      lines.push(`Name: ${change.previous.name} → ${change.current.name}`);
    }
    if (change.current) {
      lines.push(`Starts: ${formatIST(change.current.startTime)}`);
    }
  }

  if (change.url) lines.push(`Contest: ${change.url}`);
  if (unsubscribeUrl) {
    lines.push("", "Manage/unsubscribe (opens a confirmation page):", unsubscribeUrl);
  }

  return { subject, text: lines.join("\n").trimEnd() };
}

export function contestChangePushPayload(change: ClassifiedContestChange): {
  title: string;
  body: string;
  url: string;
} {
  const time = change.nextStart ?? change.previousStart;
  if (change.kind === "moved") {
    return {
      title: `Contest moved: ${change.title}`,
      body: `${change.platformName}${time ? ` · ${formatIST(time)}` : ""}`,
      url: change.url ?? "/contests",
    };
  }
  if (change.kind === "cancelled") {
    return {
      title: `Contest removed: ${change.title}`,
      body: `${change.platformName} · no longer on the schedule`,
      url: change.url ?? "/contests",
    };
  }
  return {
    title: `Contest updated: ${change.title}`,
    body: `${change.platformName}${time ? ` · ${formatIST(time)}` : ""}`,
    url: change.url ?? "/contests",
  };
}

async function logDelivery(
  pool: ReturnType<typeof getPool>,
  change: ClassifiedContestChange,
  event: {
    userId: string | number | null;
    channel: "email" | "telegram" | "discord" | "push";
    subscriptionId: string | number;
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
        `${change.platform}:${change.contestId}`,
        event.status,
        event.error ?? null,
      ]
    );
  } catch (error) {
    console.error("[contestChangeAlerts] delivery event log failed:", sanitizeDeliveryError(error));
  }
}

async function claimChangeDelivery(
  pool: ReturnType<typeof getPool>,
  snapshotId: string,
  subscriptionType: "alert" | "push",
  subscriptionId: string | number,
  channel: string
): Promise<boolean> {
  const result = await pool.query(
    `INSERT INTO contest_change_deliveries
       (snapshot_id, subscription_type, subscription_id, channel)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (snapshot_id, subscription_type, subscription_id) DO NOTHING
     RETURNING subscription_id`,
    [snapshotId, subscriptionType, subscriptionId, channel]
  );
  return (result.rowCount ?? 0) > 0;
}

async function markChangeDelivery(
  pool: ReturnType<typeof getPool>,
  snapshotId: string,
  subscriptionType: "alert" | "push",
  subscriptionId: string | number,
  status: "sent" | "failed",
  error?: string | null
): Promise<void> {
  try {
    await pool.query(
      `UPDATE contest_change_deliveries
          SET status = $4, error = $5, attempted_at = NOW()
        WHERE snapshot_id = $1 AND subscription_type = $2 AND subscription_id = $3`,
      [snapshotId, subscriptionType, subscriptionId, status, error ?? null]
    );
  } catch (caught) {
    console.error("[contestChangeAlerts] claim update failed:", sanitizeDeliveryError(caught));
  }
}

export async function dispatchContestChangeNotifications(
  options: { maxSnapshots?: number } = {}
): Promise<ContestChangeDispatchSummary> {
  const summary = emptySummary();
  if (!isDatabaseConfigured()) return summary;

  const pool = getPool();
  const maxSnapshots = options.maxSnapshots ?? CHANGE_ALERT_MAX_SNAPSHOTS;

  const cursorResult = await pool.query<{ last_snapshot_id: string }>(
    "SELECT last_snapshot_id::text AS last_snapshot_id FROM contest_change_cursor WHERE key = $1",
    [CHANGE_ALERT_CURSOR_KEY]
  );
  const cursor = cursorResult.rows[0]?.last_snapshot_id;
  if (cursor === undefined) {
    // First run: start from the current tip so historical snapshots are not
    // replayed to subscribers.
    const maxResult = await pool.query<{ max_id: string | null }>(
      "SELECT MAX(id)::text AS max_id FROM contest_snapshots"
    );
    const initial = maxResult.rows[0]?.max_id ?? "0";
    await pool.query(
      `INSERT INTO contest_change_cursor (key, last_snapshot_id)
       VALUES ($1, $2::bigint)
       ON CONFLICT (key) DO NOTHING`,
      [CHANGE_ALERT_CURSOR_KEY, initial]
    );
    return summary;
  }

  const snapshotsResult = await pool.query<SnapshotChangeRow>(
    `SELECT id, platform, contest_id, change_type, snapshot_at, previous, current
       FROM contest_snapshots
      WHERE id > $1::bigint
      ORDER BY id ASC
      LIMIT $2`,
    [cursor, maxSnapshots]
  );
  const rows = snapshotsResult.rows;
  summary.snapshots = rows.length;
  if (rows.length === 0) return summary;

  const now = Date.now();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://contestradar.vercel.app").replace(/\/+$/, "");

  let pushAgent: ReturnType<typeof createSafePushAgent> | null = null;
  const pushEnabled = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  if (pushEnabled) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:alerts@contestradar.vercel.app",
      process.env.VAPID_PUBLIC_KEY as string,
      process.env.VAPID_PRIVATE_KEY as string
    );
    pushAgent = createSafePushAgent();
  }

  for (const row of rows) {
    const change = classifyContestChange(row, now);
    if (!change) continue;
    summary.changes += 1;

    const subscribers = await pool.query<AlertSubscriberRow>(
      `SELECT id, channel, destination, platforms, unsubscribe_token, user_id
         FROM alert_subscriptions
        WHERE confirmed = TRUE
          AND channel IN ('email', 'telegram', 'discord')
          AND (platforms = '{}' OR $1 = ANY(platforms))
          AND (paused_until IS NULL OR paused_until <= NOW())
          AND (snoozed_until IS NULL OR snoozed_until <= NOW())
        ORDER BY id
        LIMIT $2`,
      [change.platform, CHANGE_ALERT_SUBSCRIBER_LIMIT]
    );

    for (const subscriber of subscribers.rows) {
      const claimed = await claimChangeDelivery(
        pool,
        change.snapshotId,
        "alert",
        subscriber.id,
        subscriber.channel
      );
      if (!claimed) {
        summary.skipped += 1;
        continue;
      }

      const unsubscribeUrl = `${base}/api/alerts/unsubscribe?token=${encodeURIComponent(
        subscriber.unsubscribe_token
      )}`;
      const message = contestChangeMessage(change, subscriber.channel === "email" ? unsubscribeUrl : undefined);
      try {
        if (subscriber.channel === "telegram") {
          await sendTelegramMessage(
            subscriber.destination,
            `${message.text}\n\nManage alerts: /unsubscribe`
          );
        } else if (subscriber.channel === "discord") {
          await sendDiscordMessage(subscriber.destination, `${message.subject}\n\n${message.text}`);
        } else {
          await sendAlertEmail(subscriber.destination, message.subject, message.text);
        }
        summary.sent += 1;
        await markChangeDelivery(pool, change.snapshotId, "alert", subscriber.id, "sent");
        await logDelivery(pool, change, {
          userId: subscriber.user_id ?? null,
          channel: subscriber.channel,
          subscriptionId: subscriber.id,
          status: "sent",
        });
      } catch (error) {
        summary.failed += 1;
        const messageText = sanitizeDeliveryError(error);
        await markChangeDelivery(pool, change.snapshotId, "alert", subscriber.id, "failed", messageText);
        await logDelivery(pool, change, {
          userId: subscriber.user_id ?? null,
          channel: subscriber.channel,
          subscriptionId: subscriber.id,
          status: "failed",
          error: messageText,
        });
        console.error(`[contestChangeAlerts] delivery failed for ${subscriber.channel}:${subscriber.id}:`, messageText);
      }
    }

    if (pushEnabled && pushAgent) {
      const pushSubscriptions = await pool.query<PushSubscriberRow>(
        `SELECT id, endpoint, p256dh, auth, platforms, user_id
           FROM push_subscriptions
          WHERE (platforms = '{}' OR $1 = ANY(platforms))
            AND (paused_until IS NULL OR paused_until <= NOW())
            AND (snoozed_until IS NULL OR snoozed_until <= NOW())
          ORDER BY id
          LIMIT $2`,
        [change.platform, CHANGE_ALERT_SUBSCRIBER_LIMIT]
      );

      for (const subscription of pushSubscriptions.rows) {
        const claimed = await claimChangeDelivery(
          pool,
          change.snapshotId,
          "push",
          subscription.id,
          "push"
        );
        if (!claimed) {
          summary.skipped += 1;
          continue;
        }

        if (
          !isValidPushP256dhKey(subscription.p256dh) ||
          !isValidPushAuthKey(subscription.auth) ||
          !(await isSafePushEndpointAsync(subscription.endpoint))
        ) {
          await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]).catch(() => {});
          summary.pushFailed += 1;
          await markChangeDelivery(pool, change.snapshotId, "push", subscription.id, "failed", "Invalid push subscription.");
          continue;
        }

        try {
          const payload = contestChangePushPayload(change);
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify(payload),
            { TTL: 3600, agent: pushAgent }
          );
          summary.pushSent += 1;
          await pool.query("UPDATE push_subscriptions SET last_success_at = NOW() WHERE id = $1", [subscription.id]);
          await markChangeDelivery(pool, change.snapshotId, "push", subscription.id, "sent");
          await logDelivery(pool, change, {
            userId: subscription.user_id ?? null,
            channel: "push",
            subscriptionId: subscription.id,
            status: "sent",
          });
        } catch (error) {
          summary.pushFailed += 1;
          const errorText = sanitizeDeliveryError(error);
          await markChangeDelivery(pool, change.snapshotId, "push", subscription.id, "failed", errorText);
          if (isPermanentPushSubscriptionError(error)) {
            await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]).catch(() => {});
          }
          await logDelivery(pool, change, {
            userId: subscription.user_id ?? null,
            channel: "push",
            subscriptionId: subscription.id,
            status: "failed",
            error: errorText,
          });
          console.error(`[contestChangeAlerts] push failed for ${subscription.id}:`, errorText);
        }
      }
    }
  }

  const lastId = rows[rows.length - 1]?.id;
  if (lastId !== undefined && lastId !== null) {
    await pool.query(
      `UPDATE contest_change_cursor
          SET last_snapshot_id = $2::bigint, updated_at = NOW()
        WHERE key = $1`,
      [CHANGE_ALERT_CURSOR_KEY, String(lastId)]
    );
  }

  return summary;
}

export async function readRecentContestChanges(
  limit = 8,
  now: number = Date.now()
): Promise<ClassifiedContestChange[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const result = await getPool().query<SnapshotChangeRow>(
      `SELECT id, platform, contest_id, change_type, snapshot_at, previous, current
         FROM contest_snapshots
        WHERE snapshot_at > NOW() - INTERVAL '14 days'
          AND change_type IN ('updated', 'removed')
        ORDER BY id DESC
        LIMIT 100`
    );
    return result.rows
      .map((row) => classifyContestChange(row, now))
      .filter((change): change is ClassifiedContestChange => Boolean(change))
      .slice(0, Math.max(1, limit));
  } catch (error) {
    console.error("[contestChangeAlerts] recent changes read failed:", sanitizeDeliveryError(error));
    return [];
  }
}
