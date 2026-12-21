import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { maskWebhookSecret } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

function rowsOf<T>(result: PromiseSettledResult<{ rows: T[] }>): T[] {
  return result.status === "fulfilled" ? result.value.rows : [];
}

type WebhookExportRow = {
  id: string;
  url: string;
  secret: string;
  description: string | null;
  events: string[] | null;
  active: boolean;
  created_at: Date | string;
  last_triggered_at: Date | string | null;
  last_error: string | null;
};

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Accounts are not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const pool = getPool();
  const results = await Promise.allSettled([
    pool.query(
      `SELECT id::text, email, cf_handle, cf_rating, leaderboard_opt_in,
              (password_hash IS NOT NULL) AS has_password,
              password_updated_at,
              (google_sub IS NOT NULL) AS google_linked,
              email_verified_at, created_at, last_login_at
         FROM users WHERE id = $1`,
      [user.id]
    ),
    pool.query(
      `SELECT platform, handle, rating, max_rating, rank_title, contests_count, verified_at, created_at
         FROM user_platform_handles WHERE user_id = $1 ORDER BY platform`,
      [user.id]
    ),
    pool.query(
      `SELECT channel, destination, platforms, lead_minutes, digest_enabled, confirmed,
              paused_until, snoozed_until, created_at
         FROM alert_subscriptions WHERE user_id = $1 ORDER BY created_at`,
      [user.id]
    ),
    pool.query("SELECT contest_key, created_at FROM user_favorites WHERE user_id = $1 ORDER BY created_at", [user.id]),
    pool.query(
      `SELECT id::text, platform, contest_id, problem_key, problem_name, url, tags, difficulty, status, source, notes, created_at, completed_at
         FROM upsolve_items WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT t.id::text, t.name, t.description, t.created_at, tm.role, tm.joined_at
         FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.user_id = $1 ORDER BY tm.joined_at`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, name, token_prefix, scopes, created_at, last_used_at, revoked_at
         FROM agent_tokens WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, endpoint, platforms, lead_minutes, paused_until, created_at,
              last_success_at, snoozed_until
         FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, provider, label, account_email, calendar_id, calendar_url,
              sync_platforms, sync_days, active, last_synced_at, last_error, created_at
         FROM calendar_connections WHERE user_id = $1 ORDER BY created_at`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, name, key_prefix, rate_limit_per_hour, created_at, last_used_at, revoked_at
         FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query<WebhookExportRow>(
      `SELECT id::text, url, secret, description, events, active, created_at,
              last_triggered_at, last_error
         FROM user_webhooks WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT team_id::text, dates, updated_at FROM team_availability WHERE user_id = $1`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, title, status, url, organizer, start_time, end_time, mode,
              location, region, tags, eligibility, prize, created_at, updated_at
         FROM community_contests WHERE submitter_user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT channel, subscription_id::text, contest_key, status, error, attempted_at
         FROM delivery_events WHERE user_id = $1 ORDER BY attempted_at DESC LIMIT 1000`,
      [user.id]
    ),
    pool.query(
      `SELECT r.id::text, r.code, r.title, r.contest_id, r.contest_name,
              r.contest_start, r.contest_end, r.created_at, r.expires_at,
              m.role, m.joined_at
         FROM watch_room_members m
         JOIN watch_rooms r ON r.id = m.room_id
        WHERE m.user_id = $1 ORDER BY r.created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, tool, arguments, status, error, created_at
         FROM agent_action_log WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500`,
      [user.id]
    ),
  ]);

  const webhooks = rowsOf(results[10] as PromiseSettledResult<{ rows: WebhookExportRow[] }>).map(
    (row) => ({
      id: row.id,
      url: row.url,
      description: row.description,
      events: row.events ?? [],
      active: row.active,
      secret_masked: maskWebhookSecret(row.secret),
      created_at: row.created_at,
      last_triggered_at: row.last_triggered_at,
      last_error: row.last_error,
    })
  );

  return NextResponse.json(
    {
      ok: true,
      exportedAt: new Date().toISOString(),
      account: rowsOf(results[0])[0] ?? null,
      handles: rowsOf(results[1]),
      alerts: rowsOf(results[2]),
      favorites: rowsOf(results[3]),
      upsolve: rowsOf(results[4]),
      teams: rowsOf(results[5]),
      agentTokens: rowsOf(results[6]),
      pushSubscriptions: rowsOf(results[7]),
      calendarConnections: rowsOf(results[8]),
      apiKeys: rowsOf(results[9]),
      webhooks,
      teamAvailability: rowsOf(results[11]),
      communitySubmissions: rowsOf(results[12]),
      deliveryEvents: rowsOf(results[13]),
      watchRooms: rowsOf(results[14]),
      agentActions: rowsOf(results[15]),
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="contestradar-export.json"',
      },
    }
  );
}
