import { NextRequest, NextResponse } from "next/server";
import { cronSkipReason } from "@/lib/schedulerMode";
import { cleanupContestHistory } from "@/lib/contestStore";
import { refreshContests } from "@/lib/contestSchedule";
import { isDatabaseConfigured } from "@/lib/db";
import { cleanupExpiredAuthData } from "@/lib/hygiene";
import { cleanupRateLimits } from "@/lib/rateLimit";
import { hasValidBearerToken } from "@/lib/secureCompare";
import {
  dispatchContestWebhooks,
  ensureWebhookDispatchCursor,
  getLatestContestSnapshotId,
} from "@/lib/webhookDispatch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured" },
      { status: 503 },
    );
  }

  if (!hasValidBearerToken(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const skipReason = cronSkipReason("contests", request.headers);
  if (skipReason) {
    return NextResponse.json({ ok: true, skipped: true, reason: skipReason });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Contest database is not configured" },
      { status: 503 },
    );
  }

  let cursorReady = true;
  try {
    const preRefreshSnapshotId = await getLatestContestSnapshotId();
    await ensureWebhookDispatchCursor(preRefreshSnapshotId);
  } catch (error) {
    console.error("[cron/refresh-contests] could not prepare webhook cursor:", error);
    cursorReady = false;
  }

  const results = await refreshContests();

  if (cursorReady) {
    try {
      await dispatchContestWebhooks();
    } catch (error) {
      console.error("[cron/refresh-contests] webhook dispatch failed:", error);
    }
  }

  try {
    await cleanupRateLimits();
    await cleanupContestHistory();
    await cleanupExpiredAuthData();
  } catch (error) {
    console.error("[cron/refresh-contests] cleanup failed:", error);
  }

  return NextResponse.json({
    ok: results.every((result) => result.ok),
    data: results,
    timestamp: new Date().toISOString(),
  });
}
