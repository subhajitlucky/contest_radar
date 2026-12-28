import { NextRequest, NextResponse } from "next/server";
import { cronSkipReason } from "@/lib/schedulerMode";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { fetchWithRetry } from "@/lib/fetchWithRetry";
import { hasValidBearerToken } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface CodeforcesRatingChange {
  contestId: number;
  contestName: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

interface CodeforcesApiPayload<T> {
  status?: string;
  comment?: string;
  result?: T;
}

interface CodeforcesUserInfo {
  rating?: number;
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured" },
      { status: 503 }
    );
  }

  if (!hasValidBearerToken(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const skipReason = cronSkipReason("ratings", request.headers);
  if (skipReason) {
    return NextResponse.json({ ok: true, skipped: true, reason: skipReason });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Database is not configured" },
      { status: 503 }
    );
  }

  const pool = getPool();
  const users = await pool.query<{ id: string; cf_handle: string }>(
    `SELECT id, cf_handle
     FROM users
     WHERE cf_handle IS NOT NULL
     ORDER BY cf_synced_at NULLS FIRST
     LIMIT 25`
  );

  let refreshed = 0;
  let failed = 0;

  for (const user of users.rows) {
    try {
      const [infoResponse, ratingResponse] = await Promise.all([
        fetchWithRetry(
          `https://codeforces.com/api/user.info?handles=${encodeURIComponent(user.cf_handle)}`,
          {
            cache: "no-store",
            headers: { "User-Agent": "ContestRadar/1.0" },
          },
          { timeoutMs: 8000 }
        ),
        fetchWithRetry(
          `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(user.cf_handle)}`,
          {
            cache: "no-store",
            headers: { "User-Agent": "ContestRadar/1.0" },
          },
          { timeoutMs: 8000 }
        ),
      ]);

      if (!infoResponse.ok) throw new Error(`info HTTP ${infoResponse.status}`);
      if (!ratingResponse.ok) throw new Error(`rating HTTP ${ratingResponse.status}`);

      const info = (await infoResponse.json()) as CodeforcesApiPayload<CodeforcesUserInfo[]>;
      const rating = (await ratingResponse.json()) as CodeforcesApiPayload<
        CodeforcesRatingChange[]
      >;

      if (info?.status !== "OK" || !Array.isArray(info.result) || !info.result[0]) {
        throw new Error(
          `info API status ${info?.status ?? "unknown"}: ${info?.comment ?? "empty result"}`
        );
      }

      if (rating?.status !== "OK" || !Array.isArray(rating.result)) {
        throw new Error(
          `rating API status ${rating?.status ?? "unknown"}: ${rating?.comment ?? "invalid result"}`
        );
      }

      const profile = info.result[0];
      const nextRating = typeof profile.rating === "number" ? profile.rating : null;
      const history = rating.result;

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          "UPDATE users SET cf_rating = $1, cf_synced_at = NOW() WHERE id = $2",
          [nextRating, user.id]
        );

        await client.query("DELETE FROM user_contest_history WHERE user_id = $1", [
          user.id,
        ]);

        for (const item of history) {
          await client.query(
            `INSERT INTO user_contest_history
               (user_id, contest_id, contest_name, rank, old_rating, new_rating, timestamp)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (user_id, contest_id) DO UPDATE SET
               contest_name = EXCLUDED.contest_name,
               rank = EXCLUDED.rank,
               old_rating = EXCLUDED.old_rating,
               new_rating = EXCLUDED.new_rating,
               timestamp = EXCLUDED.timestamp`,
            [
              user.id,
              item.contestId,
              item.contestName,
              item.rank,
              item.oldRating,
              item.newRating,
              item.ratingUpdateTimeSeconds,
            ]
          );
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }

      refreshed += 1;
    } catch (error) {
      failed += 1;
      await pool.query("UPDATE users SET cf_synced_at = NOW() WHERE id = $1", [user.id]);
      console.error(`[ratings/refresh] ${user.cf_handle}:`, error);
    }
  }

  return NextResponse.json({
    ok: true,
    refreshed,
    failed,
    candidates: users.rowCount,
  });
}
