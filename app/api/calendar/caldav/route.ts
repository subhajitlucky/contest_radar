import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import {
  CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER,
  encryptCalendarCredentials,
  getCalendarProviderConfig,
  isMissingCalendarSyncSchemaError,
  normalizeCalendarLabel,
  normalizeCalendarSyncDays,
  normalizeCalendarSyncPlatforms,
  sanitizeCalendarError,
  serializeCalendarConnection,
  testCalDavConnection,
  validateCalDavUrlAsync,
} from "@/lib/calendarSync";
import {
  CONNECTION_PUBLIC_COLUMNS,
  invalidOrigin,
  jsonNoStore,
  serviceUnavailable,
  signInRequired,
  type CalendarConnectionRow,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return invalidOrigin();
  if (!isDatabaseConfigured()) return serviceUnavailable();

  const user = await getSessionUser();
  if (!user) return signInRequired();

  const limit = await rateLimit(
    "calendar-caldav-connect",
    user.id,
    10,
    600,
  );
  if (!limit.ok) return rateLimitResponse(limit);

  if (!getCalendarProviderConfig().caldav) {
    return serviceUnavailable(
      "Calendar sync is not configured on this deployment yet.",
    );
  }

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

  const label = normalizeCalendarLabel(payload.label);
  if (!label.ok) {
    return jsonNoStore({ ok: false, error: label.error }, 400);
  }

  const calendarUrl = await validateCalDavUrlAsync(payload.calendarUrl);
  if (!calendarUrl.ok) {
    return jsonNoStore({ ok: false, error: calendarUrl.error }, 400);
  }

  const username =
    typeof payload.username === "string" ? payload.username.trim() : "";
  if (!username || username.length > 120) {
    return jsonNoStore(
      {
        ok: false,
        error: "Username must be between 1 and 120 characters.",
      },
      400,
    );
  }

  const password = typeof payload.password === "string" ? payload.password : "";
  if (!password || password.length > 256) {
    return jsonNoStore(
      {
        ok: false,
        error: "Password must be between 1 and 256 characters.",
      },
      400,
    );
  }

  const syncPlatforms = normalizeCalendarSyncPlatforms(
    payload.syncPlatforms,
  );
  if (!syncPlatforms.ok) {
    return jsonNoStore({ ok: false, error: syncPlatforms.error }, 400);
  }

  const syncDays = normalizeCalendarSyncDays(payload.syncDays);
  if (!syncDays.ok) {
    return jsonNoStore({ ok: false, error: syncDays.error }, 400);
  }

  const connectivity = await testCalDavConnection({
    calendarUrl: calendarUrl.value,
    username,
    password,
  });
  if (!connectivity.ok) {
    return jsonNoStore(
      {
        ok: false,
        error:
          connectivity.error ??
          "Could not connect to that CalDAV calendar. Check the URL and credentials.",
      },
      400,
    );
  }

  try {
    const encryptedCredentials = encryptCalendarCredentials({
      username,
      password,
    });
    const id = randomUUID();
    const accountEmail =
      username.includes("@") && username.length <= 254 ? username : null;
    const pool = getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const userLock = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE id = $1 FOR UPDATE",
        [user.id],
      );
      if ((userLock.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        return signInRequired();
      }
      const countResult = await client.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM calendar_connections WHERE user_id = $1",
        [user.id],
      );
      if ((countResult.rows[0]?.count ?? 0) >= CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER) {
        await client.query("ROLLBACK");
        return jsonNoStore(
          {
            ok: false,
            error: `You can connect at most ${CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER} calendars. Remove one first.`,
          },
          409,
        );
      }
      const inserted = await client.query<CalendarConnectionRow>(
        `INSERT INTO calendar_connections
           (id, user_id, provider, label, account_email, encrypted_credentials,
            calendar_id, calendar_url, sync_platforms, sync_days, active)
         VALUES ($1, $2, 'caldav', $3, $4, $5, 'primary', $6, $7, $8, TRUE)
         RETURNING ${CONNECTION_PUBLIC_COLUMNS}`,
        [
          id,
          user.id,
          label.value,
          accountEmail,
          encryptedCredentials,
          calendarUrl.value,
          syncPlatforms.value,
          syncDays.value,
        ],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("CalDAV insert returned no row");
      await client.query("COMMIT");

      return jsonNoStore(
        {
          ok: true,
          connection: serializeCalendarConnection(
            {
              ...row,
              provider: "caldav",
            },
            0,
          ),
        },
        201,
      );
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      return serviceUnavailable(
        "Calendar sync storage is not migrated yet.",
      );
    }
    console.error(
      "[calendar/caldav] create failed:",
      sanitizeCalendarError(error),
    );
    return jsonNoStore(
      { ok: false, error: "Could not save the CalDAV connection." },
      500,
    );
  }
}
