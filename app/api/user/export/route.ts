import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

function rowsOf<T>(result: PromiseSettledResult<{ rows: T[] }>): T[] {
  return result.status === "fulfilled" ? result.value.rows : [];
}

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
    pool.query("SELECT id::text, email, cf_handle, cf_rating, leaderboard_opt_in, created_at FROM users WHERE id = $1", [user.id]),
    pool.query(
      `SELECT platform, handle, rating, max_rating, rank_title, contests_count, verified_at, created_at
         FROM user_platform_handles WHERE user_id = $1 ORDER BY platform`,
      [user.id]
    ),
    pool.query(
      `SELECT channel, destination, platforms, lead_minutes, digest_enabled, confirmed, created_at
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
      `SELECT t.id::text, t.name, t.created_at, tm.role, tm.joined_at
         FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.user_id = $1 ORDER BY tm.joined_at`,
      [user.id]
    ),
    pool.query(
      `SELECT id::text, name, token_prefix, scopes, created_at, last_used_at, revoked_at
         FROM agent_tokens WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id]
    ),
  ]);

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
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="contestradar-export.json"',
      },
    }
  );
}
