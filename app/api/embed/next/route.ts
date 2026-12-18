import { NextRequest, NextResponse } from "next/server";
import { PLATFORM_META, formatDate, formatTime, type PlatformKey } from "@/lib/contestService";
import { getUpcomingContests } from "@/lib/contestSchedule";

export const revalidate = 300;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const platformParam = params.get("platform");
  const platform =
    platformParam && Object.hasOwn(PLATFORM_META, platformParam)
      ? (platformParam as PlatformKey)
      : null;
  const light = params.get("theme") === "light";
  const contests = await getUpcomingContests();
  const contest = contests.find(
    (item) =>
      (!platform || item.platformKey === platform) &&
      !/weekday|beta|trial|practice/i.test(item.name),
  ) ?? contests.find((item) => !platform || item.platformKey === platform) ?? null;

  const bg = light ? "#f7f5ef" : "#0c0c0f";
  const fg = light ? "#141414" : "#f5f2ea";
  const muted = light ? "#6b675f" : "#a7a49d";
  const accent = light ? "#c2410c" : "#ff7a45";
  const border = light ? "#dedad0" : "#2a2a30";
  const title = contest ? truncate(contest.name, 42) : "No upcoming contests";
  const meta = contest
    ? `${contest.platform} · ${formatDate(contest.startTime, "UTC")} · ${formatTime(contest.startTime, "UTC")} UTC`
    : "Check the live schedule";
  const label = platform ? `${PLATFORM_META[platform].name} next up` : "Next up on ContestRadar";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="112" viewBox="0 0 420 112" role="img" aria-label="${escapeXml(`${label}: ${title}`)}">
  <rect x="0.5" y="0.5" width="419" height="111" rx="14" fill="${bg}" stroke="${border}"/>
  <circle cx="26" cy="30" r="4" fill="${accent}"/>
  <text x="40" y="34" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.4" fill="${muted}">${escapeXml(label.toUpperCase())}</text>
  <text x="20" y="64" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="16" font-weight="600" fill="${fg}">${escapeXml(title)}</text>
  <text x="20" y="88" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="${accent}">${escapeXml(meta)}</text>
  <text x="400" y="88" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9" fill="${muted}">contestradar.vercel.app</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
