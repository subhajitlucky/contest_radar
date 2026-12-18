import { getUpcomingContests } from "@/lib/contestSchedule";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const contests = await getUpcomingContests();
  const site = "https://contestradar.vercel.app";
  const items = contests
    .slice(0, 60)
    .map((contest) => {
      const link = `${site}/contests/${contest.platformKey}/${encodeURIComponent(String(contest.id))}`;
      const description = `${contest.platform} · ${contest.type} · ${new Date(contest.startTime).toUTCString()}`;
      return `    <item>
      <title>${escapeXml(contest.name)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${new Date(contest.startTime).toUTCString()}</pubDate>
      <category>${escapeXml(contest.platform)}</category>
      <description>${escapeXml(description)}</description>
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>ContestRadar — Upcoming programming contests</title>
    <link>${site}/contests</link>
    <description>Normalized upcoming contests across Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank.</description>
    <language>en</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
