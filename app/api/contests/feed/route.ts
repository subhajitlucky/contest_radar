import { NextRequest, NextResponse } from "next/server";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import { getUpcomingContests } from "@/lib/contestSchedule";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const platformParam = request.nextUrl.searchParams.get("platform");
  const platform =
    platformParam && Object.hasOwn(PLATFORM_META, platformParam)
      ? (platformParam as PlatformKey)
      : null;
  const contests = await getUpcomingContests();
  const filtered = (platform
    ? contests.filter((contest) => contest.platformKey === platform)
    : contests
  ).slice(0, 100);
  const site = "https://contestradar.vercel.app";
  const items = filtered.map((contest) => ({
    id: `${contest.platformKey}:${contest.id}`,
    url: `${site}/contests/${contest.platformKey}/${encodeURIComponent(String(contest.id))}`,
    external_url: contest.url,
    title: contest.name,
    content_text: `${contest.platform} · ${contest.type} · starts ${contest.startTime}`,
    date_published: contest.startTime,
    tags: [contest.platformKey, contest.type].filter(Boolean),
    _contest: {
      platform: contest.platform,
      platformKey: contest.platformKey,
      id: contest.id,
      startTime: contest.startTime,
      endTime: contest.endTime,
      durationMinutes: contest.duration,
    },
  }));
  return NextResponse.json(
    {
      version: "https://jsonfeed.org/version/1.1",
      title: "ContestRadar — Upcoming programming contests",
      home_page_url: `${site}/contests`,
      feed_url: `${site}/api/contests/feed`,
      description:
        "Normalized upcoming contests across Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank.",
      language: "en",
      items,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}
