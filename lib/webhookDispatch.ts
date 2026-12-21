import { getPool, isDatabaseConfigured } from "./db";
import { safeHttpsFetch } from "./safeOutboundFetch";
import {
  WEBHOOK_USER_AGENT,
  buildWebhookPayload,
  isWebhookEvent,
  sanitizeWebhookError,
  signWebhookPayload,
  webhookEventForChangeType,
  type WebhookEvent,
  type WebhookSnapshotInput,
} from "./webhooks";

export const WEBHOOK_TIMEOUT_MS = 8000;
export const WEBHOOK_MAX_SNAPSHOTS_PER_RUN = 50;
export const WEBHOOK_MAX_DELIVERIES_PER_RUN = 200;
export const WEBHOOK_MAX_CONCURRENCY = 4;
export const WEBHOOK_DISPATCH_DEADLINE_MS = 45_000;
export const WEBHOOK_DISPATCH_CURSOR_KEY = "contest-webhook-dispatch";

export type WebhookDispatchSummary = {
  snapshots: number;
  deliveries: number;
  succeeded: number;
  failed: number;
  skipped: number;
};

export type WebhookDispatchOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxSnapshots?: number;
  maxDeliveries?: number;
  concurrency?: number;
  deadlineMs?: number;
  /** Test/one-off override; production reads the persisted cursor. */
  cursorOverride?: string | null;
};

type SnapshotRow = {
  id: string;
  platform: string;
  contest_id: string;
  change_type: string;
  snapshot_at: Date | string | null;
  previous: unknown | null;
  current: unknown | null;
};

type WebhookRow = {
  id: string;
  url: string;
  secret: string;
  events: string[] | null;
};

type PreparedSnapshot = {
  id: string;
  platform: string;
  contestId: string;
  event: WebhookEvent;
  snapshot: WebhookSnapshotInput;
};

type PreparedWebhook = {
  id: string;
  url: string;
  secret: string;
  events: WebhookEvent[];
};

type DeliveryTask = {
  snapshot: PreparedSnapshot;
  webhook: PreparedWebhook;
};

type DeliveryOutcome = "succeeded" | "failed" | "skipped";

type DeliveryContext = {
  pool: ReturnType<typeof getPool>;
  fetchImpl: typeof fetch;
  timeoutMs: number;
};

function emptySummary(): WebhookDispatchSummary {
  return { snapshots: 0, deliveries: 0, succeeded: 0, failed: 0, skipped: 0 };
}

export async function getLatestContestSnapshotId(): Promise<string | null> {
  if (!isDatabaseConfigured()) return null;

  const result = await getPool().query<{ max_id: string | null }>(
    "SELECT MAX(id)::text AS max_id FROM contest_snapshots",
  );
  return result.rows[0]?.max_id ?? null;
}

/**
 * Creates the webhook dispatch cursor if missing, anchored to the pre-refresh
 * snapshot tip so historical snapshots are not replayed on first deploy while
 * snapshots created by this refresh are still delivered.
 */
export async function ensureWebhookDispatchCursor(
  initialSnapshotId: string | null,
): Promise<string> {
  if (!isDatabaseConfigured()) return "0";
  const pool = getPool();
  const initial =
    typeof initialSnapshotId === "string" && /^\d+$/.test(initialSnapshotId)
      ? initialSnapshotId
      : "0";
  await pool.query(
    `INSERT INTO contest_change_cursor (key, last_snapshot_id, updated_at)
     VALUES ($1, $2::bigint, NOW())
     ON CONFLICT (key) DO NOTHING`,
    [WEBHOOK_DISPATCH_CURSOR_KEY, initial],
  );
  const result = await pool.query<{ last_snapshot_id: string }>(
    "SELECT last_snapshot_id::text AS last_snapshot_id FROM contest_change_cursor WHERE key = $1",
    [WEBHOOK_DISPATCH_CURSOR_KEY],
  );
  return result.rows[0]?.last_snapshot_id ?? initial;
}

async function updateWebhookDispatchCursor(cursor: string): Promise<void> {
  await getPool().query(
    `UPDATE contest_change_cursor
        SET last_snapshot_id = $2::bigint, updated_at = NOW()
      WHERE key = $1`,
    [WEBHOOK_DISPATCH_CURSOR_KEY, cursor],
  );
}

async function deliverOne(
  task: DeliveryTask,
  context: DeliveryContext,
): Promise<DeliveryOutcome> {
  const { snapshot, webhook } = task;
  const contestKey = `${snapshot.platform}:${snapshot.contestId}`;

  let deliveryId: string;
  try {
    const inserted = await context.pool.query<{ id: string }>(
      `INSERT INTO webhook_deliveries (webhook_id, snapshot_id, event, contest_key, success)
       VALUES ($1, $2, $3, $4, FALSE)
       ON CONFLICT (webhook_id, snapshot_id) DO NOTHING
       RETURNING id`,
      [webhook.id, snapshot.id, snapshot.event, contestKey],
    );
    const id = inserted.rows[0]?.id;
    if (!id) return "skipped";
    deliveryId = String(id);
  } catch (error) {
    console.error(
      "[webhookDispatch] could not record delivery:",
      error instanceof Error ? error.message : error,
    );
    return "skipped";
  }

  const payload = buildWebhookPayload(snapshot.event, snapshot.snapshot);
  const body = JSON.stringify(payload);
  const signature = signWebhookPayload(webhook.secret, body);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), context.timeoutMs);
  let statusCode: number | null = null;
  let success = false;
  let error: string | null = null;

  try {
    const response = await context.fetchImpl(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": WEBHOOK_USER_AGENT,
        "X-ContestRadar-Event": snapshot.event,
        "X-ContestRadar-Delivery": deliveryId,
        "X-ContestRadar-Signature": `sha256=${signature}`,
      },
      body,
      signal: controller.signal,
      redirect: "error",
    });

    statusCode = response.status;
    success = response.ok;
    if (!success) {
      error = `Endpoint responded with HTTP ${response.status}.`;
    }
  } catch (caught) {
    if (controller.signal.aborted) {
      error = `Webhook delivery timed out after ${context.timeoutMs}ms.`;
    } else {
      error = sanitizeWebhookError(caught);
    }
    success = false;
  } finally {
    clearTimeout(timer);
  }

  error = success ? null : sanitizeWebhookError(error ?? "Webhook delivery failed.");

  try {
    await context.pool.query(
      `UPDATE webhook_deliveries
          SET status_code = $1, success = $2, error = $3, attempted_at = NOW()
        WHERE id = $4`,
      [statusCode, success, error, deliveryId],
    );
  } catch (dbError) {
    console.error(
      "[webhookDispatch] could not update delivery:",
      dbError instanceof Error ? dbError.message : dbError,
    );
  }

  try {
    await context.pool.query(
      `UPDATE user_webhooks
          SET last_triggered_at = NOW(), last_error = $2
        WHERE id = $1`,
      [webhook.id, error],
    );
  } catch (dbError) {
    console.error(
      "[webhookDispatch] could not update webhook status:",
      dbError instanceof Error ? dbError.message : dbError,
    );
  }

  return success ? "succeeded" : "failed";
}

export async function dispatchContestWebhooks(
  options: WebhookDispatchOptions = {},
): Promise<WebhookDispatchSummary> {
  const summary = emptySummary();
  if (!isDatabaseConfigured()) return summary;

  const pool = getPool();
  const fetchImpl =
    options.fetchImpl ?? (safeHttpsFetch as unknown as typeof fetch);
  const timeoutMs = options.timeoutMs ?? WEBHOOK_TIMEOUT_MS;
  const maxSnapshots = options.maxSnapshots ?? WEBHOOK_MAX_SNAPSHOTS_PER_RUN;
  const maxDeliveries = options.maxDeliveries ?? WEBHOOK_MAX_DELIVERIES_PER_RUN;
  const concurrency = Math.max(
    1,
    Math.floor(options.concurrency ?? WEBHOOK_MAX_CONCURRENCY),
  );
  const deadlineMs = options.deadlineMs ?? WEBHOOK_DISPATCH_DEADLINE_MS;
  const startedAt = Date.now();

  try {
    let cursor: string;
    if (options.cursorOverride !== undefined) {
      cursor = options.cursorOverride ?? "0";
    } else {
      const cursorResult = await pool.query<{ last_snapshot_id: string }>(
        "SELECT last_snapshot_id::text AS last_snapshot_id FROM contest_change_cursor WHERE key = $1",
        [WEBHOOK_DISPATCH_CURSOR_KEY],
      );
      cursor = cursorResult.rows[0]?.last_snapshot_id ?? "0";
    }

    const snapshotsResult = await pool.query<SnapshotRow>(
      `SELECT id, platform, contest_id, change_type, snapshot_at, previous, current
       FROM contest_snapshots
       WHERE id > COALESCE($1::bigint, 0)
       ORDER BY id ASC
       LIMIT $2`,
      [cursor, maxSnapshots],
    );

    const prepared: PreparedSnapshot[] = [];
    for (const row of snapshotsResult.rows) {
      const event = webhookEventForChangeType(row.change_type);
      if (!event) continue;
      const id = String(row.id);
      prepared.push({
        id,
        platform: row.platform,
        contestId: row.contest_id,
        event,
        snapshot: {
          id,
          platform: row.platform,
          contestId: row.contest_id,
          snapshotAt: row.snapshot_at,
          previous: row.previous ?? null,
          current: row.current ?? null,
        },
      });
    }

    summary.snapshots = prepared.length;
    if (prepared.length === 0) return summary;

    const events = Array.from(new Set(prepared.map((item) => item.event)));
    const webhooksResult = await pool.query<WebhookRow>(
      `SELECT id, url, secret, events
       FROM user_webhooks
       WHERE active = TRUE AND events && $1::text[]
       ORDER BY id ASC`,
      [events],
    );

    const webhooks: PreparedWebhook[] = webhooksResult.rows
      .map((row) => ({
        id: String(row.id),
        url: row.url,
        secret: row.secret,
        events: Array.isArray(row.events)
          ? row.events.filter(isWebhookEvent)
          : [],
      }))
      .filter((webhook) => webhook.events.length > 0);

    const context: DeliveryContext = { pool, fetchImpl, timeoutMs };
    let deliveriesAttempted = 0;
    let cursorValue = cursor;

    const recordOutcome = (outcome: DeliveryOutcome): void => {
      if (outcome === "skipped") summary.skipped += 1;
      else {
        summary.deliveries += 1;
        if (outcome === "succeeded") summary.succeeded += 1;
        else summary.failed += 1;
      }
    };

    for (const snapshot of prepared) {
      if (Date.now() - startedAt >= deadlineMs) break;

      const snapshotTasks: DeliveryTask[] = [];
      for (const webhook of webhooks) {
        if (!webhook.events.includes(snapshot.event)) continue;
        snapshotTasks.push({ snapshot, webhook });
      }

      if (snapshotTasks.length === 0) {
        cursorValue = snapshot.id;
        await updateWebhookDispatchCursor(cursorValue);
        continue;
      }

      let nextIndex = 0;
      let stoppedForDeadline = false;
      let stoppedForBudget = false;

      const worker = async () => {
        for (;;) {
          if (nextIndex >= snapshotTasks.length) return;
          if (Date.now() - startedAt >= deadlineMs) {
            stoppedForDeadline = true;
            return;
          }
          if (deliveriesAttempted >= maxDeliveries) {
            stoppedForBudget = true;
            return;
          }
          const currentIndex = nextIndex;
          nextIndex += 1;
          const task = snapshotTasks[currentIndex];
          if (!task) return;
          deliveriesAttempted += 1;
          const outcome = await deliverOne(task, context);
          if (outcome === "skipped") deliveriesAttempted -= 1;
          recordOutcome(outcome);
        }
      };

      const workerCount = Math.min(concurrency, snapshotTasks.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      const completedWholeSnapshot =
        !stoppedForDeadline && !stoppedForBudget && nextIndex >= snapshotTasks.length;
      if (!completedWholeSnapshot) {
        // Do not advance past a snapshot with unattempted deliveries; the next
        // run resumes from this cursor and skips already-claimed deliveries.
        break;
      }

      cursorValue = snapshot.id;
      await updateWebhookDispatchCursor(cursorValue);
    }

    return summary;
  } catch (error) {
    console.error(
      "[webhookDispatch] dispatch failed:",
      error instanceof Error ? error.message : error,
    );
    return summary;
  }
}
