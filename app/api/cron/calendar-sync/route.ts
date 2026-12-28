import { NextRequest, NextResponse } from "next/server";
import { cronSkipReason } from "@/lib/schedulerMode";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { hasValidBearerToken } from "@/lib/secureCompare";
import {
  CALENDAR_SYNC_CRON_CONCURRENCY,
  CALENDAR_SYNC_CRON_MAX_CONNECTIONS,
  getCalendarProviderConfig,
  isMissingCalendarSyncSchemaError,
  runWithConcurrency,
  sanitizeCalendarError,
  syncConnection,
  type CalendarConnection,
  type CalendarSyncResult,
} from "@/lib/calendarSync";
import {
  CONNECTION_SELECT_COLUMNS,
  NO_STORE,
  toCalendarConnection,
  type CalendarConnectionRow,
} from "@/app/api/calendar/_utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function cronJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) {
      return cronJson(
        { ok: false, error: "Cron is not configured." },
        503,
      );
    }
    if (!hasValidBearerToken(request.headers.get("authorization"), secret)) {
      return cronJson({ ok: false, error: "Unauthorized" }, 401);
    }
    const skipReason = cronSkipReason("calendar", request.headers);
    if (skipReason) {
      return cronJson({ ok: true, skipped: true, reason: skipReason });
    }

    if (!isDatabaseConfigured()) {
      return cronJson(
        { ok: false, error: "Calendar sync storage is not configured." },
        503,
      );
    }
    if (!getCalendarProviderConfig().caldav) {
      return cronJson(
        { ok: false, error: "Calendar sync is not configured." },
        503,
      );
    }

    const pool = getPool();
    const result = await pool.query<CalendarConnectionRow>(
      `SELECT ${CONNECTION_SELECT_COLUMNS}
         FROM calendar_connections
        WHERE active = TRUE
        ORDER BY last_synced_at ASC NULLS FIRST, created_at ASC
        LIMIT $1`,
      [CALENDAR_SYNC_CRON_MAX_CONNECTIONS],
    );

    const connections: CalendarConnection[] = [];
    for (const row of result.rows) {
      const connection = toCalendarConnection(row);
      if (connection) connections.push(connection);
    }

    let contestsPromise: ReturnType<typeof getUpcomingContests> | null = null;
    const getContests = () => {
      if (!contestsPromise) contestsPromise = getUpcomingContests();
      return contestsPromise;
    };

    let synced = 0;
    let failed = 0;
    let created = 0;
    let updated = 0;
    let deleted = 0;

    await runWithConcurrency(
      connections,
      CALENDAR_SYNC_CRON_CONCURRENCY,
      async (connection) => {
        let outcome: CalendarSyncResult;
        try {
          outcome = await syncConnection(connection, { getContests });
        } catch (error) {
          outcome = {
            created: 0,
            updated: 0,
            deleted: 0,
            failed: 1,
            errors: [sanitizeCalendarError(error)],
          };
        }
        if (outcome.failed === 0) synced += 1;
        else failed += 1;
        created += outcome.created;
        updated += outcome.updated;
        deleted += outcome.deleted;
      },
    );

    return cronJson({
      ok: true,
      synced,
      failed,
      created,
      updated,
      deleted,
    });
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      console.error(
        "[cron/calendar-sync] schema missing:",
        sanitizeCalendarError(error),
      );
      return cronJson(
        { ok: false, error: "Calendar sync storage is not migrated." },
        503,
      );
    }
    console.error(
      "[cron/calendar-sync] run failed:",
      sanitizeCalendarError(error),
    );
    return cronJson(
      {
        ok: false,
        error: "Calendar sync cron failed.",
        synced: 0,
        failed: 0,
      },
      500,
    );
  }
}
