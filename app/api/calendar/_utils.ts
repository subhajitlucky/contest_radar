import { NextResponse } from "next/server";
import {
  isCalendarProvider,
  type CalendarConnection,
} from "@/lib/calendarSync";

export const NO_STORE = { "Cache-Control": "no-store" };

export function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function serviceUnavailable(
  message = "Calendar sync storage is not configured.",
) {
  return jsonNoStore({ ok: false, error: message }, 503);
}

export function signInRequired() {
  return jsonNoStore(
    { ok: false, error: "Sign in to manage calendar sync." },
    401,
  );
}

export function invalidOrigin() {
  return jsonNoStore({ ok: false, error: "Invalid request origin." }, 403);
}

export type CalendarConnectionRow = Omit<CalendarConnection, "provider"> & {
  provider: string;
  synced_count?: number;
};

export const CONNECTION_SELECT_COLUMNS = `id, user_id, provider, label, account_email, encrypted_credentials, calendar_id, calendar_url, sync_platforms, sync_days, active, last_synced_at, last_error`;

export const CONNECTION_PUBLIC_COLUMNS = `id, provider, label, account_email, calendar_id, calendar_url, sync_platforms, sync_days, active, last_synced_at, last_error`;

export function toCalendarConnection(
  row: CalendarConnectionRow,
): CalendarConnection | null {
  if (!isCalendarProvider(row.provider)) return null;
  const { synced_count: _syncedCount, ...rest } = row;
  void _syncedCount;
  return { ...rest, provider: row.provider };
}
