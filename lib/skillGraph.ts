import { getPool, isDatabaseConfigured } from "./db";
import {
  PERFORMANCE_PLATFORM_META,
  PERFORMANCE_PLATFORMS,
  isPerformancePlatform,
  type PerformancePlatform,
} from "./performance";

export type SkillHandleInput = {
  platform: PerformancePlatform;
  handle: string;
  rating: number | null;
  maxRating: number | null;
  contestsCount: number;
  verified: boolean;
};

export type SkillTier = {
  label: string;
  level: number;
};

export type SkillGraphEntry = SkillHandleInput & {
  platformLabel: string;
  profileUrl: string;
  tier: SkillTier;
};

export type SkillGraph = {
  linkedCount: number;
  verifiedCount: number;
  ratedCount: number;
  overall: SkillTier;
  strongestPlatform: string | null;
  platforms: SkillGraphEntry[];
};

export function skillTierFor(
  platform: PerformancePlatform,
  rating: number | null
): SkillTier {
  if (rating === null || !Number.isFinite(rating) || rating <= 0) {
    return { label: "Unrated", level: 0 };
  }
  if (platform === "codeforces") {
    if (rating < 1200) return { label: "Newbie", level: 1 };
    if (rating < 1400) return { label: "Pupil", level: 2 };
    if (rating < 1600) return { label: "Specialist", level: 3 };
    if (rating < 1900) return { label: "Expert", level: 4 };
    if (rating < 2100) return { label: "Candidate Master", level: 5 };
    if (rating < 2300) return { label: "Master", level: 6 };
    if (rating < 2400) return { label: "International Master", level: 7 };
    if (rating < 2600) return { label: "Grandmaster", level: 8 };
    if (rating < 3000) return { label: "International Grandmaster", level: 9 };
    return { label: "Legendary Grandmaster", level: 10 };
  }
  if (platform === "atcoder") {
    if (rating < 400) return { label: "Gray", level: 1 };
    if (rating < 800) return { label: "Brown", level: 2 };
    if (rating < 1200) return { label: "Green", level: 3 };
    if (rating < 1600) return { label: "Cyan", level: 4 };
    if (rating < 2000) return { label: "Blue", level: 5 };
    if (rating < 2400) return { label: "Yellow", level: 6 };
    if (rating < 2800) return { label: "Orange", level: 8 };
    return { label: "Red", level: 10 };
  }
  if (platform === "codechef") {
    if (rating < 1400) return { label: "1★", level: 1 };
    if (rating < 1600) return { label: "2★", level: 2 };
    if (rating < 1800) return { label: "3★", level: 3 };
    if (rating < 2000) return { label: "4★", level: 4 };
    if (rating < 2200) return { label: "5★", level: 5 };
    if (rating < 2500) return { label: "6★", level: 7 };
    return { label: "7★", level: 9 };
  }
  if (platform === "leetcode") {
    if (rating < 1400) return { label: "Beginner", level: 1 };
    if (rating < 1600) return { label: "Intermediate", level: 3 };
    if (rating < 1800) return { label: "Advanced", level: 5 };
    if (rating < 2100) return { label: "Expert", level: 7 };
    return { label: "Elite", level: 9 };
  }
  return { label: "Participant", level: 2 };
}

function overallTier(entries: SkillGraphEntry[]): SkillTier {
  const rated = entries.filter((entry) => entry.tier.level > 0);
  if (rated.length === 0) return { label: "Unrated", level: 0 };
  const average = rated.reduce((sum, entry) => sum + entry.tier.level, 0) / rated.length;
  const level = Math.max(1, Math.min(10, Math.round(average)));
  const label =
    level <= 2
      ? "Foundation"
      : level <= 4
        ? "Developing"
        : level <= 6
          ? "Consistent"
          : level <= 8
            ? "Advanced"
            : "Elite";
  return { label, level };
}

export function buildSkillGraph(handles: readonly SkillHandleInput[]): SkillGraph {
  const platforms = PERFORMANCE_PLATFORMS.map((platform) => {
    const handle = handles.find((item) => item.platform === platform);
    if (!handle) return null;
    const meta = PERFORMANCE_PLATFORM_META[platform];
    return {
      ...handle,
      platformLabel: meta.label,
      profileUrl: handle.handle ? meta.profileUrl(handle.handle) : meta.profileUrl(""),
      tier: skillTierFor(platform, handle.rating),
    };
  }).filter((entry): entry is SkillGraphEntry => entry !== null);

  const rated = platforms.filter((entry) => entry.tier.level > 0);
  const strongest = [...rated].sort(
    (a, b) => b.tier.level - a.tier.level || (b.rating ?? 0) - (a.rating ?? 0)
  )[0];

  return {
    linkedCount: handles.length,
    verifiedCount: handles.filter((handle) => handle.verified).length,
    ratedCount: rated.length,
    overall: overallTier(platforms),
    strongestPlatform: strongest?.platformLabel ?? null,
    platforms,
  };
}

export async function getSkillGraphForUser(userId: string): Promise<SkillGraph> {
  if (!isDatabaseConfigured()) return buildSkillGraph([]);
  try {
    const pool = getPool();
    const [handleResult, userResult] = await Promise.all([
      pool.query<{
        platform: string;
        handle: string;
        rating: number | string | null;
        max_rating: number | string | null;
        contests_count: number | string | null;
        verified_at: Date | string | null;
      }>(
        `SELECT platform, handle, rating, max_rating, contests_count, verified_at
           FROM user_platform_handles
          WHERE user_id = $1
          ORDER BY platform`,
        [userId]
      ),
      pool.query<{ cf_handle: string | null; cf_rating: number | null }>(
        "SELECT cf_handle, cf_rating FROM users WHERE id = $1",
        [userId]
      ),
    ]);

    const handles: SkillHandleInput[] = [];
    for (const row of handleResult.rows) {
      if (!isPerformancePlatform(row.platform)) continue;
      handles.push({
        platform: row.platform,
        handle: row.handle,
        rating: row.rating === null ? null : Number(row.rating),
        maxRating: row.max_rating === null ? null : Number(row.max_rating),
        contestsCount: Number(row.contests_count ?? 0),
        verified: row.verified_at !== null,
      });
    }
    const cfUser = userResult.rows[0];
    if (cfUser?.cf_handle && !handles.some((handle) => handle.platform === "codeforces")) {
      handles.push({
        platform: "codeforces",
        handle: cfUser.cf_handle,
        rating: cfUser.cf_rating,
        maxRating: null,
        contestsCount: 0,
        verified: false,
      });
    }
    return buildSkillGraph(handles);
  } catch (error) {
    console.error("[skillGraph] load failed:", error instanceof Error ? error.message : error);
    return buildSkillGraph([]);
  }
}

export function safePlatformLabel(platform: string): string {
  return isPerformancePlatform(platform)
    ? PERFORMANCE_PLATFORM_META[platform].label
    : platform;
}
