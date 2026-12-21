import { NextRequest, NextResponse } from "next/server";
import { classifyContestChange } from "@/lib/contestChangeAlerts";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { signJson, signingConfigured } from "@/lib/signing";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Contest database is not configured." }, 503);
  }
  const params = request.nextUrl.searchParams;
  const sinceRaw = params.get("since") ?? "0";
  const since = /^\d{1,18}$/.test(sinceRaw) ? sinceRaw : "0";
  const limitRaw = Number(params.get("limit") ?? "50");
  const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 50;
  try {
    const result = await getPool().query(
      `SELECT id::text, platform, contest_id, change_type, snapshot_at, previous, current
         FROM contest_snapshots
        WHERE id > $1::bigint
        ORDER BY id ASC
        LIMIT $2`,
      [since, limit]
    );
    const now = Date.now();
    const changes = result.rows.map((row) => {
      const classified = classifyContestChange(
        {
          id: row.id,
          platform: String(row.platform),
          contest_id: String(row.contest_id),
          change_type: String(row.change_type),
          snapshot_at: row.snapshot_at,
          previous: row.previous,
          current: row.current,
        },
        now
      );
      return {
        snapshotId: String(row.id),
        snapshotAt: row.snapshot_at ? new Date(row.snapshot_at as string).toISOString() : null,
        platform: String(row.platform),
        contestId: String(row.contest_id),
        changeType: String(row.change_type),
        kind: classified?.kind ?? (row.change_type === "added" ? "added" : String(row.change_type)),
        title: classified?.title ?? (row.current as { name?: string } | null)?.name ?? String(row.contest_id),
        url: classified?.url ?? (row.current as { url?: string } | null)?.url ?? null,
        previous: row.previous,
        current: row.current,
      };
    });
    const cursor = changes.length > 0 ? changes[changes.length - 1].snapshotId : since;
    const payload = {
      version: 1,
      generatedAt: new Date(now).toISOString(),
      cursor,
      count: changes.length,
      changes,
    };
    const signature = signingConfigured() ? signJson(payload) : null;
    return json({
      ok: true,
      ...payload,
      ...(signature ? { signed: true, ...signature } : { signed: false }),
    });
  } catch (error) {
    console.error("[agent/changes] failed:", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not read contest changes." }, 500);
  }
}
