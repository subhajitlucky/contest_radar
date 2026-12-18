import { getPool, isDatabaseConfigured } from "./db";
import { getUpcomingContests } from "./contestSchedule";
import {
  detectClashes,
  filterCalendarContests,
  pickConflictFreeContests,
} from "./calendarPlan";
import { formatDuration, type Contest, type PlatformKey } from "./contestService";
import { formatIST } from "./alerts";

export type BriefContest = {
  id: string;
  name: string;
  platform: string;
  platformKey: PlatformKey;
  startTime: string;
  durationMinutes: number;
  url: string;
  why: string;
};

export type WeeklyBrief = {
  generatedAt: string;
  weekStart: string;
  windowDays: number;
  timezone: string;
  linkedHandles: number;
  verifiedHandles: number;
  rating: number | null;
  digestEnabled: boolean;
  upsolveTodo: number;
  focusTag: string | null;
  recommendedContests: BriefContest[];
  clashCount: number;
  clashes: Array<{ a: string; b: string; overlapMinutes: number }>;
  clashFreeCount: number;
  clashFree: BriefContest[];
  advice: string;
};

function utcWeekStart(now: number): string {
  const date = new Date(now);
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const day = new Date(midnight).getUTCDay();
  return new Date(midnight - ((day + 6) % 7) * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function ratingBand(rating: number | null): number | null {
  if (rating === null) return null;
  if (rating < 1000) return 0;
  if (rating < 1400) return 1;
  if (rating < 1800) return 2;
  if (rating < 2200) return 3;
  return 4;
}

function contestBand(contest: Contest): number {
  const name = contest.name.toLowerCase();
  if (name.includes("div. 4") || name.includes("div 4")) return 0;
  if (name.includes("div. 3") || name.includes("div 3")) return 1;
  if (name.includes("div. 2") || name.includes("div 2")) return 2;
  if (name.includes("div. 1") || name.includes("div 1")) return 3;
  if (name.includes("educational") || name.includes("global") || name.includes("starter")) return 2;
  return 1;
}

function fitWhy(contest: Contest, rating: number | null): string {
  if (rating === null) return "Open round across your platforms";
  const band = contestBand(contest);
  const userBand = ratingBand(rating) ?? 1;
  if (band === userBand) return "Matches your current rating band";
  if (band < userBand) return "Good warm-up / confidence round";
  return "Stretch round to push your rating";
}

function toBriefContest(contest: Contest, rating: number | null): BriefContest {
  return {
    id: String(contest.id),
    name: contest.name,
    platform: contest.platform,
    platformKey: contest.platformKey,
    startTime: contest.startTime,
    durationMinutes: contest.duration,
    url: contest.url,
    why: fitWhy(contest, rating),
  };
}

export function buildWeeklyBrief(input: {
  contests: Contest[];
  now?: number;
  rating?: number | null;
  linkedHandles?: number;
  verifiedHandles?: number;
  digestEnabled?: boolean;
  upsolveTodo?: number;
  upsolveTags?: string[];
  platforms?: PlatformKey[] | null;
}): WeeklyBrief {
  const now = input.now ?? Date.now();
  const rating = typeof input.rating === "number" && Number.isFinite(input.rating) ? input.rating : null;
  const contests = filterCalendarContests(input.contests, {
    platforms: input.platforms ?? null,
    days: 7,
    now,
  });
  const userBand = ratingBand(rating);

  const recommended = [...contests]
    .sort((a, b) => {
      if (userBand !== null) {
        const diff =
          Math.abs(contestBand(a) - userBand) - Math.abs(contestBand(b) - userBand);
        if (diff !== 0) return diff;
      }
      return Date.parse(a.startTime) - Date.parse(b.startTime);
    })
    .slice(0, 3);

  const clashes = detectClashes(contests);
  const clashFree = pickConflictFreeContests(contests);

  const tagCounts = new Map<string, number>();
  for (const tag of input.upsolveTags ?? []) {
    const key = tag.trim().toLowerCase();
    if (!key) continue;
    tagCounts.set(key, (tagCounts.get(key) ?? 0) + 1);
  }
  const focusTag =
    Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ??
    null;

  let advice = "Set alerts for your preferred platforms and pick one clash-free round per day.";
  if ((input.linkedHandles ?? 0) === 0) {
    advice = "Link a platform handle in Profile so the brief can match rounds to your rating.";
  } else if ((input.verifiedHandles ?? 0) === 0) {
    advice = "Verify your Codeforces handle in Profile to make your skill graph portable.";
  } else if (clashes.length > 0) {
    advice = "You have overlapping rounds this week — use the clash-free pick or skip one.";
  } else if (focusTag) {
    advice = `Upsolve queue points at “${focusTag}”; pair one practice block with your next contest.`;
  }

  return {
    generatedAt: new Date(now).toISOString(),
    weekStart: utcWeekStart(now),
    windowDays: 7,
    timezone: "Asia/Kolkata",
    linkedHandles: input.linkedHandles ?? 0,
    verifiedHandles: input.verifiedHandles ?? 0,
    rating,
    digestEnabled: Boolean(input.digestEnabled),
    upsolveTodo: input.upsolveTodo ?? 0,
    focusTag,
    recommendedContests: recommended.map((contest) => toBriefContest(contest, rating)),
    clashCount: clashes.length,
    clashes: clashes.slice(0, 8).map((clash) => ({
      a: clash.a.name,
      b: clash.b.name,
      overlapMinutes: clash.overlapMinutes,
    })),
    clashFreeCount: clashFree.length,
    clashFree: clashFree.slice(0, 6).map((contest) => toBriefContest(contest, rating)),
    advice,
  };
}

export async function getWeeklyBriefForUser(userId: string): Promise<WeeklyBrief> {
  const contests = await getUpcomingContests();
  let rating: number | null = null;
  let linkedHandles = 0;
  let verifiedHandles = 0;
  let digestEnabled = false;
  let upsolveTodo = 0;
  let upsolveTags: string[] = [];
  let platforms: PlatformKey[] | null = null;

  if (isDatabaseConfigured()) {
    const pool = getPool();
    try {
      const [userResult, handleResult, alertResult, upsolveResult] = await Promise.all([
        pool.query<{ cf_rating: number | null }>("SELECT cf_rating FROM users WHERE id = $1", [userId]),
        pool.query<{ count: string; verified: string }>(
          `SELECT COUNT(*)::text AS count,
                  COUNT(*) FILTER (WHERE verified_at IS NOT NULL)::text AS verified
             FROM user_platform_handles WHERE user_id = $1`,
          [userId]
        ),
        pool.query<{ platforms: string[] | null; digest_enabled: boolean | null }>(
          `SELECT platforms, digest_enabled
             FROM alert_subscriptions
            WHERE user_id = $1 AND confirmed = TRUE AND channel = 'email'`,
          [userId]
        ),
        pool.query<{ tags: string[] | null; status: string }>(
          "SELECT tags, status FROM upsolve_items WHERE user_id = $1 AND status <> 'done'",
          [userId]
        ),
      ]);
      rating = userResult.rows[0]?.cf_rating ?? null;
      linkedHandles = Number(handleResult.rows[0]?.count ?? 0);
      verifiedHandles = Number(handleResult.rows[0]?.verified ?? 0);
      const alerts = alertResult.rows;
      digestEnabled = alerts.some((row) => row.digest_enabled === true);
      if (alerts.length > 0) {
        const union = new Set<PlatformKey>();
        for (const alert of alerts) {
          for (const platform of alert.platforms ?? []) {
            if (Object.hasOwn({ codeforces: 1, leetcode: 1, codechef: 1, atcoder: 1, hackerrank: 1 }, platform)) {
              union.add(platform as PlatformKey);
            }
          }
        }
        platforms = union.size > 0 ? Array.from(union) : null;
      }
      upsolveTodo = upsolveResult.rows.length;
      upsolveTags = upsolveResult.rows.flatMap((row) => row.tags ?? []);
    } catch (error) {
      console.error("[agentBrief] load failed:", error instanceof Error ? error.message : error);
    }
  }

  return buildWeeklyBrief({
    contests,
    rating,
    linkedHandles,
    verifiedHandles,
    digestEnabled,
    upsolveTodo,
    upsolveTags,
    platforms,
  });
}

export function formatBriefContestLine(contest: BriefContest): string {
  return `${contest.name} (${contest.platform}) · ${formatIST(contest.startTime)} · ${formatDuration(contest.durationMinutes)}`;
}
