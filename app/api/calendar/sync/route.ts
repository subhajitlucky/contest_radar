import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getUpcomingContests } from "@/lib/contestSchedule";
import type { Contest } from "@/lib/contestService";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER,
  isCalendarConnectionId,
  isMissingCalendarSyncSchemaError,
  runWithConcurrency,
  sanitizeCalendarError,
  syncConnection,
  type CalendarConnection,
  type CalendarSyncResult,
} from "@/lib/calendarSync";
import {
  CONNECTION_SELECT_COLUMNS,
  invalidOrigin,
  jsonNoStore,
  serviceUnavailable,
  signInRequired,
  toCalendarConnection,
  type CalendarConnectionRow,
} from "../_utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface PerConnectionSyncResult {
  connectionId: string;
  ok: boolean;
  created: number;
  updated: number;
  deleted: number;
  failed: number;
  errors?: string[];
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) {
    return serviceUnavailable(
      "Calendar sync is not configured on this deployment yet.",
    );
  }

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit("calendar-sync", user.id, 6, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  let connectionId: string | null = null;
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }

  if (rawBody.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
    }
    const payload = parsed as Record<string, unknown>;
    if (payload.connectionId !== undefined && payload.connectionId !== null) {
      if (
        typeof payload.connectionId !== "string" ||
        !isCalendarConnectionId(payload.connectionId)
      ) {
        return jsonNoStore(
          { ok: false, error: "Invalid calendar connection id." },
          400,
        );
      }
      connectionId = payload.connectionId;
    }
  }

  try {
    const pool = getPool();
    const connections: CalendarConnection[] = [];

    if (connectionId) {
      const result = await pool.query<CalendarConnectionRow>(
        `SELECT ${CONNECTION_SELECT_COLUMNS}
           FROM calendar_connections
          WHERE id = $1 AND user_id = $2`,
        [connectionId, user.id],
      );
      const row = result.rows[0];
      if (!row) {
        return jsonNoStore(
          { ok: false, error: "Calendar connection not found." },
          404,
        );
      }
      const connection = toCalendarConnection(row);
      if (!connection) {
        return jsonNoStore(
          { ok: false, error: "Calendar connection not found." },
          404,
        );
      }
      if (connection.active === false) {
        return jsonNoStore(
          {
            ok: false,
            error: "This connection is paused. Resume it before syncing.",
          },
          409,
        );
      }
      connections.push(connection);
    } else {
      const result = await pool.query<CalendarConnectionRow>(
        `SELECT ${CONNECTION_SELECT_COLUMNS}
           FROM calendar_connections
          WHERE user_id = $1 AND active = TRUE
          ORDER BY last_synced_at ASC NULLS FIRST, created_at ASC
          LIMIT $2`,
        [user.id, CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER],
      );
      for (const row of result.rows) {
        const connection = toCalendarConnection(row);
        if (connection) connections.push(connection);
      }
    }

    if (connections.length === 0) {
      return jsonNoStore({ ok: true, results: [] });
    }

    let contestsPromise: Promise<readonly Contest[]> | null = null;
    const getContests = () => {
      if (!contestsPromise) contestsPromise = getUpcomingContests();
      return contestsPromise;
    };

    const results = await runWithConcurrency(
      connections,
      2,
      async (connection): Promise<PerConnectionSyncResult> => {
        let syncResult: CalendarSyncResult;
        try {
          syncResult = await syncConnection(connection, { getContests });
        } catch (error) {
          syncResult = {
            created: 0,
            updated: 0,
            deleted: 0,
            failed: 1,
            errors: [sanitizeCalendarError(error)],
          };
        }
        const entry: PerConnectionSyncResult = {
          connectionId: connection.id,
          ok: syncResult.failed === 0,
          created: syncResult.created,
          updated: syncResult.updated,
          deleted: syncResult.deleted,
          failed: syncResult.failed,
        };
        if (syncResult.errors?.length) entry.errors = syncResult.errors;
        return entry;
      },
    );

    return jsonNoStore({ ok: true, results });
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      return serviceUnavailable(
        "Calendar sync storage is not migrated yet.",
      );
    }
    console.error(
      "[calendar/sync] run failed:",
      sanitizeCalendarError(error),
    );
    return jsonNoStore(
      { ok: false, error: "Calendar sync failed. Try again shortly." },
      500,
    );
  }
}
