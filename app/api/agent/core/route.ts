import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getWeeklyBriefForUser } from "@/lib/agentBrief";
import {
  agentProfileFromRow,
  buildAgentPlan,
  validateAgentProfileInput,
  type AgentProfile,
} from "@/lib/agentCore";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { recommendPracticeSet } from "@/lib/curriculum";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { isSameOriginRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MEMORY_KINDS = new Set(["note", "goal", "preference", "insight"]);

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

async function loadCoreState(userId: string) {
  const pool = getPool();
  const [profileResult, memoriesResult, runsResult, upsolveResult, brief] = await Promise.all([
    pool.query("SELECT * FROM agent_profiles WHERE user_id = $1", [userId]),
    pool.query(
      `SELECT id::text, kind, content, created_at
         FROM agent_memories
        WHERE user_id = $1
        ORDER BY created_at DESC, id DESC
        LIMIT 25`,
      [userId]
    ),
    pool.query(
      `SELECT id::text, kind, status, summary, plan, created_at, decided_at
         FROM agent_runs
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 10`,
      [userId]
    ),
    pool.query<{ tags: string[] | null; status: string }>(
      "SELECT tags, status FROM upsolve_items WHERE user_id = $1 AND status <> 'done'",
      [userId]
    ),
    getWeeklyBriefForUser(userId),
  ]);

  const profile = agentProfileFromRow(profileResult.rows[0]);
  const focusTags = Array.from(
    new Set(upsolveResult.rows.flatMap((row) => row.tags ?? []).filter(Boolean))
  ).slice(0, 12);

  return {
    profile,
    memories: memoriesResult.rows.map((row) => ({
      id: String(row.id),
      kind: String(row.kind),
      content: String(row.content),
      createdAt: new Date(row.created_at as string).toISOString(),
    })),
    runs: runsResult.rows.map((row) => ({
      id: String(row.id),
      kind: String(row.kind),
      status: String(row.status),
      summary: row.summary ? String(row.summary) : null,
      plan: row.plan,
      createdAt: new Date(row.created_at as string).toISOString(),
      decidedAt: row.decided_at ? new Date(row.decided_at as string).toISOString() : null,
    })),
    context: {
      rating: brief.rating,
      linkedHandles: brief.linkedHandles,
      verifiedHandles: brief.verifiedHandles,
      digestEnabled: brief.digestEnabled,
      upsolveTodo: brief.upsolveTodo,
      focusTag: brief.focusTag,
      focusTags,
    },
  };
}

export async function GET() {
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const state = await loadCoreState(user.id);
    return json({ ok: true, ...state });
  } catch (error) {
    console.error("[agent/core] GET failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not load agent core." }, 500);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!isDatabaseConfigured()) return json({ ok: false, error: "Accounts are not configured." }, 503);
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const limit = await rateLimit("agent-core", user.id, 60, 60);
  if (!limit.ok) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const payload = body as Record<string, unknown>;
  const action = typeof payload.action === "string" ? payload.action : "";
  const pool = getPool();

  try {
    if (action === "save_profile") {
      const existingResult = await pool.query("SELECT * FROM agent_profiles WHERE user_id = $1", [user.id]);
      const base = agentProfileFromRow(existingResult.rows[0]);
      const validated = validateAgentProfileInput(payload.profile ?? payload, base);
      if (!validated.ok) return json({ ok: false, error: validated.error }, 400);
      const profile: AgentProfile = validated.value;
      await pool.query(
        `INSERT INTO agent_profiles
           (user_id, goals, timezone, daily_minutes, weekly_cap, max_per_day, upsolve_minutes,
            sleep_guard, sleep_start, sleep_end, rest_day, auto_plan, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           goals = EXCLUDED.goals,
           timezone = EXCLUDED.timezone,
           daily_minutes = EXCLUDED.daily_minutes,
           weekly_cap = EXCLUDED.weekly_cap,
           max_per_day = EXCLUDED.max_per_day,
           upsolve_minutes = EXCLUDED.upsolve_minutes,
           sleep_guard = EXCLUDED.sleep_guard,
           sleep_start = EXCLUDED.sleep_start,
           sleep_end = EXCLUDED.sleep_end,
           rest_day = EXCLUDED.rest_day,
           auto_plan = EXCLUDED.auto_plan,
           updated_at = NOW()`,
        [
          user.id,
          profile.goals,
          profile.timeZone,
          profile.dailyMinutes,
          profile.weeklyCap,
          profile.maxPerDay,
          profile.upsolveMinutes,
          profile.sleepGuard,
          profile.sleepStart,
          profile.sleepEnd,
          profile.restDay,
          profile.autoPlan,
        ]
      );
      return json({ ok: true, profile });
    }

    if (action === "add_memory") {
      const content = typeof payload.content === "string" ? payload.content.trim().slice(0, 300) : "";
      if (content.length < 2) return json({ ok: false, error: "Memory content must be 2–300 characters." }, 400);
      const kind = typeof payload.kind === "string" && MEMORY_KINDS.has(payload.kind) ? payload.kind : "note";
      const inserted = await pool.query<{ id: string; created_at: Date | string }>(
        `INSERT INTO agent_memories (user_id, kind, content)
         VALUES ($1, $2, $3)
         RETURNING id::text, created_at`,
        [user.id, kind, content]
      );
      return json(
        {
          ok: true,
          memory: {
            id: String(inserted.rows[0].id),
            kind,
            content,
            createdAt: new Date(inserted.rows[0].created_at).toISOString(),
          },
        },
        201
      );
    }

    if (action === "delete_memory") {
      const id = payload.id;
      if (typeof id !== "string" && typeof id !== "number") {
        return json({ ok: false, error: "Invalid memory id." }, 400);
      }
      const idText = String(id);
      if (!/^\d+$/.test(idText)) return json({ ok: false, error: "Invalid memory id." }, 400);
      const deleted = await pool.query(
        "DELETE FROM agent_memories WHERE id = $2 AND user_id = $1 RETURNING id",
        [user.id, idText]
      );
      if ((deleted.rowCount ?? 0) === 0) return json({ ok: false, error: "Memory not found." }, 404);
      return json({ ok: true, deleted: idText });
    }

    if (action === "generate_plan") {
      const state = await loadCoreState(user.id);
      const contests = await getUpcomingContests();
      const completedRaw = Array.isArray(payload.completedProblemIds)
        ? payload.completedProblemIds.filter((item): item is string => typeof item === "string").slice(0, 500)
        : [];
      const completed = new Set(completedRaw);
      const recommendation = recommendPracticeSet({
        rating: state.context.rating,
        focusTags: state.context.focusTags,
        completedProblemIds: completed,
      });
      const plan = buildAgentPlan({
        contests,
        profile: state.profile,
        focusTags: state.context.focusTags,
        recommendedPracticeSetId: recommendation?.set.id ?? null,
      });
      const summary =
        plan.selected.length > 0
          ? `Planned ${plan.selected.length} round${plan.selected.length === 1 ? "" : "s"} for the next 7 days within ${state.profile.dailyMinutes} min/day.`
          : "No rounds fit the current guardrails — adjust the profile and regenerate.";
      const runId = randomUUID();
      const inserted = await pool.query<{ created_at: Date | string }>(
        `INSERT INTO agent_runs (id, user_id, kind, status, summary, plan)
         VALUES ($1, $2, 'weekly_plan', 'proposed', $3, $4::jsonb)
         RETURNING created_at`,
        [runId, user.id, summary, JSON.stringify({ ...plan, recommendation })]
      );
      return json(
        {
          ok: true,
          run: {
            id: runId,
            kind: "weekly_plan",
            status: "proposed",
            summary,
            plan: { ...plan, recommendation },
            createdAt: new Date(inserted.rows[0].created_at).toISOString(),
            decidedAt: null,
          },
          context: state.context,
        },
        201
      );
    }

    if (action === "decide_run") {
      const runId = payload.runId;
      const decision = payload.decision;
      if (!isUuid(runId)) return json({ ok: false, error: "Invalid run id." }, 400);
      if (decision !== "approve" && decision !== "reject") {
        return json({ ok: false, error: "decision must be approve or reject." }, 400);
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const runResult = await client.query<{ status: string; plan: Record<string, unknown> }>(
          "SELECT status, plan FROM agent_runs WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [runId, user.id]
        );
        const run = runResult.rows[0];
        if (!run) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Run not found." }, 404);
        }
        if (run.status !== "proposed") {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Run has already been decided." }, 409);
        }
        let favoritesAdded = 0;
        if (decision === "approve") {
          const keys = Array.isArray(run.plan?.favoriteKeys)
            ? (run.plan.favoriteKeys as unknown[]).filter(
                (item): item is string => typeof item === "string" && item.length > 0 && item.length <= 120
              )
            : [];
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
        }
        const status = decision === "approve" ? "approved" : "rejected";
        const updated = await client.query<{ decided_at: Date | string }>(
          `UPDATE agent_runs
              SET status = $3, decided_at = NOW()
            WHERE id = $1 AND user_id = $2
            RETURNING decided_at`,
          [runId, user.id, status]
        );
        await client.query("COMMIT");
        return json({
          ok: true,
          runId,
          status,
          favoritesAdded,
          decidedAt: new Date(updated.rows[0].decided_at).toISOString(),
        });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }

    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (error) {
    console.error("[agent/core] POST failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not update the agent core." }, 500);
  }
}
