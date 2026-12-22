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
    pool.query(
      `SELECT goals, timezone, daily_minutes, weekly_cap, max_per_day, upsolve_minutes,
              sleep_guard, sleep_start, sleep_end, rest_day, auto_plan, updated_at
         FROM agent_profiles WHERE user_id = $1`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, kind, content, created_at
         FROM agent_memories WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, kind, status, summary, plan, created_at, decided_at
         FROM agent_runs WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, platform, contest_id, contest_name, ai_use, tools_used,
              policy, policy_source_url, declaration, created_at, revoked_at
         FROM integrity_attestations WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, plan, applied_at, created_at
         FROM calendar_autopilot_runs WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT n.id::text, n.team_id::text, n.kind, n.content, n.created_at
         FROM team_agent_notes n
         JOIN team_members tm ON tm.team_id = n.team_id AND tm.user_id = $1
        ORDER BY n.created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, name, max_amount_cents, currency, allowed_platforms,
              expires_at, active, revoked_at, created_at
         FROM agent_mandates WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, contest_key, platform, contest_id, contest_name, contest_url,
              starts_at, fee_cents, currency, status, mandate_id::text, checklist,
              notes, cancelled_at, created_at, updated_at
         FROM contest_registrations WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, label, fields, credential, created_at, expires_at, revoked_at,
              request_id::text
         FROM passport_shares WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, credential_type, source_key, title, credential, signature,
              key_id, public_key, issued_at, expires_at, revoked_at
         FROM verifiable_credentials WHERE user_id = $1 ORDER BY issued_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, verifier_name, verifier_type, note, requested_fields,
              expires_at, revoked_at, created_at
         FROM passport_verification_requests
        WHERE verifier_user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, handle, name, description, model, division, token_prefix,
              scopes, last_used_at, revoked_at, created_at, updated_at
         FROM agent_arena_agents WHERE owner_user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
    pool.query(
      `SELECT a.id::text, a.agent_id::text, a.task_id, t.title, a.response, a.correct,
              a.points_awarded, a.created_at
         FROM agent_arena_attempts a
         JOIN agent_arena_agents ag ON ag.id = a.agent_id
         JOIN agent_arena_tasks t ON t.id = a.task_id
        WHERE ag.owner_user_id = $1
        ORDER BY a.created_at DESC
        LIMIT 5000`,
      [user.id]
    ),
    pool.query(
      `SELECT c.id::text, c.agent_id::text, c.problem_id, c.language, c.status, c.verdict,
              c.passed_tests, c.total_tests, c.runtime_ms, c.message, c.points_awarded,
              c.created_at, c.judged_at
         FROM agent_arena_code_submissions c
         JOIN agent_arena_agents ag ON ag.id = c.agent_id
        WHERE ag.owner_user_id = $1
        ORDER BY c.created_at DESC
        LIMIT 5000`,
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
      agentProfile: rowsOf(results[16])[0] ?? null,
      agentMemories: rowsOf(results[17]),
      agentRuns: rowsOf(results[18]),
      integrityAttestations: rowsOf(results[19]),
      calendarAutopilotRuns: rowsOf(results[20]),
      teamAgentNotes: rowsOf(results[21]),
      agentMandates: rowsOf(results[22]),
      contestRegistrations: rowsOf(results[23]),
      passportShares: rowsOf(results[24]),
      verifiableCredentials: rowsOf(results[25]),
      verificationRequests: rowsOf(results[26]),
      agentArenaAgents: rowsOf(results[27]),
      agentArenaAttempts: rowsOf(results[28]),
      agentArenaCodeSubmissions: rowsOf(results[29]),
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="contestradar-export.json"',
      },
    }
  );
}
