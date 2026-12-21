import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { buildAutopilotForUser } from "@/lib/autopilotServer";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";
import { parseTimefoldOptions, type TimefoldOptionsInput } from "@/lib/timefold";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function toInput(options: ReturnType<typeof parseTimefoldOptions>): TimefoldOptionsInput {
  return {
    timeZone: options.timeZone,
    days: options.days,
    platforms: options.platforms,
    weeklyCap: options.weeklyCap,
    dailyMinutes: options.dailyMinutes,
    maxPerDay: options.maxPerDay,
    upsolveMinutes: options.upsolveMinutes,
    sleepGuard: options.sleepGuard,
    restDay: options.restDay,
  };
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("calendar-autopilot-apply", user.id, 20, 3600);
  if (!limit.ok) return rateLimitResponse(limit);

  const params = new URLSearchParams(request.nextUrl.searchParams);
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const body = parsed as Record<string, unknown>;
      const raw =
        body.options && typeof body.options === "object" && !Array.isArray(body.options)
          ? (body.options as Record<string, unknown>)
          : {};
      for (const key of ["timeZone", "days", "weeklyCap", "dailyMinutes", "maxPerDay", "upsolveMinutes", "restDay"]) {
        if (raw[key] !== undefined && raw[key] !== null) params.set(key, String(raw[key]));
      }
      if (Array.isArray(raw.platforms)) params.set("platforms", raw.platforms.map(String).join(","));
      if (raw.sleepGuard && typeof raw.sleepGuard === "object" && !Array.isArray(raw.sleepGuard)) {
        const guard = raw.sleepGuard as Record<string, unknown>;
        if (guard.enabled !== undefined) params.set("sleepGuard", guard.enabled ? "1" : "0");
        if (guard.startHour !== undefined) params.set("sleepStart", String(guard.startHour));
        if (guard.endHour !== undefined) params.set("sleepEnd", String(guard.endHour));
      }
    }
  } catch {
    // Empty body is acceptable; query parameters drive the plan.
  }
  const options = toInput(parseTimefoldOptions(params));

  const pool = getPool();
  const client = await pool.connect();
  try {
    const plan = await buildAutopilotForUser(user.id, options);
    await client.query("BEGIN");
    let favoritesAdded = 0;
    const keys = plan.selectedContests.map((contest) => contest.key).filter(Boolean);
    for (const key of keys) {
      const inserted = await client.query(
        `INSERT INTO user_favorites (user_id, contest_key)
         VALUES ($1, $2)
         ON CONFLICT (user_id, contest_key) DO NOTHING
         RETURNING contest_key`,
        [user.id, key]
      );
      favoritesAdded += inserted.rowCount ?? 0;
    }
    const id = randomUUID();
    await client.query(
      `INSERT INTO calendar_autopilot_runs (id, user_id, plan, applied_at)
       VALUES ($1, $2, $3::jsonb, NOW())`,
      [id, user.id, JSON.stringify(plan)]
    );
    await client.query("COMMIT");
    return json({
      ok: true,
      runId: id,
      appliedAt: new Date().toISOString(),
      favoritesAdded,
      plan,
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(
      "[calendar/autopilot/apply] POST failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not apply the calendar autopilot plan." }, 500);
  } finally {
    client.release();
  }
}
