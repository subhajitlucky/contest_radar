import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  getCalendarProviderConfig,
  isCalendarProvider,
  isMissingCalendarSyncSchemaError,
  sanitizeCalendarError,
  serializeCalendarConnection,
} from "@/lib/calendarSync";
import {
  jsonNoStore,
  serviceUnavailable,
  signInRequired,
  type CalendarConnectionRow,
} from "../_utils";

export const dynamic = "force-dynamic";

type ConnectionListRow = Omit<CalendarConnectionRow, "encrypted_credentials"> & {
  synced_count: number;
};

export async function GET() {
  if (!isDatabaseConfigured()) {
    return serviceUnavailable(
      "Calendar sync is not available on this deployment yet.",
    );
  }

  const user = await getSessionUser();
  if (!user) return signInRequired();

  try {
    const result = await getPool().query<ConnectionListRow>(
      `SELECT c.id, c.provider, c.label, c.account_email, c.calendar_id,
              c.calendar_url, c.sync_platforms, c.sync_days, c.active,
              c.last_synced_at, c.last_error,
              COALESCE(e.synced_count, 0)::int AS synced_count
         FROM calendar_connections c
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS synced_count
             FROM calendar_synced_events se
            WHERE se.connection_id = c.id
         ) e ON TRUE
        WHERE c.user_id = $1
        ORDER BY c.created_at ASC, c.id ASC`,
      [user.id],
    );

    const connections = result.rows.flatMap((row) => {
      if (!isCalendarProvider(row.provider)) return [];
      return [
        serializeCalendarConnection(
          { ...row, provider: row.provider },
          row.synced_count ?? 0,
        ),
      ];
    });

    return jsonNoStore({
      ok: true,
      connections,
      configured: getCalendarProviderConfig(),
      serverNow: new Date().toISOString(),
    });
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      return serviceUnavailable(
        "Calendar sync storage is not migrated yet.",
      );
    }
    console.error(
      "[calendar/connections] list failed:",
      sanitizeCalendarError(error),
    );
    return jsonNoStore(
      { ok: false, error: "Could not load calendar connections." },
      500,
    );
  }
}
