import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  CALENDAR_SYNC_DELETE_CAP,
  isCalendarConnectionId,
  isMissingCalendarSyncSchemaError,
  normalizeCalendarLabel,
  normalizeCalendarSyncDays,
  normalizeCalendarSyncPlatforms,
  removeTrackedCalendarEvents,
  sanitizeCalendarError,
  serializeCalendarConnection,
  type SyncedEventRow,
} from "@/lib/calendarSync";
import type { PlatformKey } from "@/lib/contestTypes";
import {
  CONNECTION_PUBLIC_COLUMNS,
  CONNECTION_SELECT_COLUMNS,
  invalidOrigin,
  jsonNoStore,
  serviceUnavailable,
  signInRequired,
  toCalendarConnection,
  type CalendarConnectionRow,
} from "../../_utils";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { id } = await params;
  if (!isCalendarConnectionId(id)) {
    return jsonNoStore(
      { ok: false, error: "Calendar connection not found." },
      404,
    );
  }

  const limit = await rateLimit(
    "calendar-connection-update",
    user.id,
    60,
    600,
  );
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonNoStore({ ok: false, error: "Invalid request body." }, 400);
  }
  const payload = body as Record<string, unknown>;

  let label: string | undefined;
  let syncDays: number | undefined;
  let syncPlatforms: PlatformKey[] | undefined;
  let active: boolean | undefined;

  if (payload.label !== undefined) {
    const validated = normalizeCalendarLabel(payload.label);
    if (!validated.ok) {
      return jsonNoStore({ ok: false, error: validated.error }, 400);
    }
    label = validated.value;
  }

  if (payload.syncDays !== undefined) {
    if (payload.syncDays === null) {
      return jsonNoStore(
        {
          ok: false,
          error: "Sync window must be a whole number of days between 1 and 90.",
        },
        400,
      );
    }
    const validated = normalizeCalendarSyncDays(payload.syncDays);
    if (!validated.ok) {
      return jsonNoStore({ ok: false, error: validated.error }, 400);
    }
    syncDays = validated.value;
  }

  if (payload.syncPlatforms !== undefined) {
    if (payload.syncPlatforms === null) {
      return jsonNoStore(
        { ok: false, error: "Platforms must be an array." },
        400,
      );
    }
    const validated = normalizeCalendarSyncPlatforms(payload.syncPlatforms);
    if (!validated.ok) {
      return jsonNoStore({ ok: false, error: validated.error }, 400);
    }
    syncPlatforms = validated.value;
  }

  if (payload.active !== undefined) {
    if (typeof payload.active !== "boolean") {
      return jsonNoStore(
        { ok: false, error: "Active must be true or false." },
        400,
      );
    }
    active = payload.active;
  }

  if (
    label === undefined &&
    syncDays === undefined &&
    syncPlatforms === undefined &&
    active === undefined
  ) {
    return jsonNoStore(
      { ok: false, error: "No calendar connection fields to update." },
      400,
    );
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  if (label !== undefined) {
    values.push(label);
    setClauses.push(`label = $${values.length}`);
  }
  if (syncPlatforms !== undefined) {
    values.push(syncPlatforms);
    setClauses.push(`sync_platforms = $${values.length}`);
  }
  if (syncDays !== undefined) {
    values.push(syncDays);
    setClauses.push(`sync_days = $${values.length}`);
  }
  if (active !== undefined) {
    values.push(active);
    setClauses.push(`active = $${values.length}`);
  }
  values.push(id);
  const idParam = values.length;
  values.push(user.id);
  const userParam = values.length;

  try {
    const pool = getPool();
    const updated = await pool.query<CalendarConnectionRow>(
      `UPDATE calendar_connections
          SET ${setClauses.join(", ")}, updated_at = NOW()
        WHERE id = $${idParam} AND user_id = $${userParam}
        RETURNING ${CONNECTION_PUBLIC_COLUMNS}`,
      values,
    );
    const row = updated.rows[0];
    if (!row) {
      return jsonNoStore(
        { ok: false, error: "Calendar connection not found." },
        404,
      );
    }

    const countResult = await pool.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
         FROM calendar_synced_events
        WHERE connection_id = $1`,
      [id],
    );

    const connection = toCalendarConnection(row);
    if (!connection) throw new Error("Invalid calendar provider row");

    return jsonNoStore({
      ok: true,
      connection: serializeCalendarConnection(
        connection,
        countResult.rows[0]?.count ?? 0,
      ),
    });
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      return serviceUnavailable(
        "Calendar sync storage is not migrated yet.",
      );
    }
    console.error(
      "[calendar/connections] update failed:",
      sanitizeCalendarError(error),
    );
    return jsonNoStore(
      { ok: false, error: "Could not update calendar connection." },
      500,
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const { id } = await params;
  if (!isCalendarConnectionId(id)) {
    return jsonNoStore(
      { ok: false, error: "Calendar connection not found." },
      404,
    );
  }

  const limit = await rateLimit(
    "calendar-connection-delete",
    user.id,
    30,
    600,
  );
  if (!limit.ok) return rateLimitResponse(limit);

  try {
    const pool = getPool();
    const connectionResult = await pool.query<CalendarConnectionRow>(
      `SELECT ${CONNECTION_SELECT_COLUMNS}
         FROM calendar_connections
        WHERE id = $1 AND user_id = $2`,
      [id, user.id],
    );
    const rawConnection = connectionResult.rows[0];
    if (!rawConnection) {
      return jsonNoStore(
        { ok: false, error: "Calendar connection not found." },
        404,
      );
    }
    const connection = toCalendarConnection(rawConnection);
    if (!connection) {
      return jsonNoStore(
        { ok: false, error: "Calendar connection not found." },
        404,
      );
    }

    const syncedResult = await pool.query<SyncedEventRow>(
      `SELECT contest_key, provider_event_id, fingerprint, last_synced_at
         FROM calendar_synced_events
        WHERE connection_id = $1
        ORDER BY contest_key
        LIMIT $2`,
      [id, CALENDAR_SYNC_DELETE_CAP],
    );

    let remoteDeleted = 0;
    let remoteFailed = 0;
    if (syncedResult.rows.length > 0) {
      try {
        const removal = await removeTrackedCalendarEvents(
          connection,
          syncedResult.rows,
          { now: new Date() },
        );
        remoteDeleted = removal.deleted;
        remoteFailed = removal.failed;
      } catch (error) {
        remoteFailed = syncedResult.rows.length;
        console.error(
          "[calendar/connections] remote cleanup failed:",
          sanitizeCalendarError(error),
        );
      }
    }

    await pool.query(
      `DELETE FROM calendar_connections WHERE id = $1 AND user_id = $2`,
      [id, user.id],
    );

    const response: Record<string, unknown> = {
      ok: true,
      remoteDeleted,
    };
    if (remoteFailed > 0) response.remoteFailed = remoteFailed;
    return jsonNoStore(response);
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      return serviceUnavailable(
        "Calendar sync storage is not migrated yet.",
      );
    }
    console.error(
      "[calendar/connections] delete failed:",
      sanitizeCalendarError(error),
    );
    return jsonNoStore(
      { ok: false, error: "Could not delete calendar connection." },
      500,
    );
  }
}
