import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/calendar.ics/route";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { buildCalendar, escapeICS, toICSDate } from "./ics";
import type { Contest, PlatformKey } from "./contestService";

vi.mock("@/lib/contestSchedule", () => ({
  getUpcomingContests: vi.fn(),
}));

const contest: Contest = {
  id: 1,
  name: "Round, with; punctuation",
  platform: "Codeforces",
  platformKey: "codeforces",
  startTime: "2026-10-24T11:05:00.000Z",
  endTime: "2026-10-24T13:05:00.000Z",
  duration: 120,
  type: "Div. 2",
  description: "Line one\nLine two",
  url: "https://codeforces.com/contest/1",
  phase: "BEFORE",
  isRegistrationOpen: true,
};

describe("ICS generation", () => {
  it("formats UTC timestamps", () => {
    expect(toICSDate("2026-10-24T11:05:00.000Z")).toBe("20261024T110500Z");
  });

  it("escapes commas, semicolons, and newlines", () => {
    expect(escapeICS("a,b;c\nd")).toBe("a\\,b\\;c\\nd");
  });

  it("builds a VCALENDAR with one VEVENT", () => {
    const body = buildCalendar([contest], "20261020T000000Z");
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("BEGIN:VEVENT");
    expect(body).toContain("SUMMARY:Round\\, with\\; punctuation (Codeforces)");
    expect(body).toContain("DTSTART:20261024T110500Z");
    expect(body.match(/BEGIN:VEVENT/g)?.length).toBe(1);
    expect(body).toContain("END:VCALENDAR");
  });
});

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function makeFeedContest(
  id: string,
  name: string,
  platformKey: PlatformKey,
  platform: Contest["platform"],
  startOffsetMs: number,
  endOffsetMs: number
): Contest {
  const now = Date.now();
  return {
    id,
    name,
    platform,
    platformKey,
    startTime: new Date(now + startOffsetMs).toISOString(),
    endTime: new Date(now + endOffsetMs).toISOString(),
    duration: Math.round((endOffsetMs - startOffsetMs) / 60_000),
    type: "Contest",
    url: `https://example.com/${id}`,
    phase: "BEFORE",
    isRegistrationOpen: true,
  };
}

const feedContests: Contest[] = [
  makeFeedContest("cf-live", "Feed Codeforces Live", "codeforces", "Codeforces", -HOUR_MS, HOUR_MS),
  makeFeedContest("lc-soon", "Feed LeetCode Soon", "leetcode", "LeetCode", 2 * DAY_MS, 2 * DAY_MS + 2 * HOUR_MS),
  makeFeedContest("cc-month", "Feed CodeChef Month", "codechef", "CodeChef", 20 * DAY_MS, 20 * DAY_MS + 2 * HOUR_MS),
  makeFeedContest("ac-later", "Feed AtCoder Later", "atcoder", "AtCoder", 70 * DAY_MS, 70 * DAY_MS + 2 * HOUR_MS),
  makeFeedContest("hr-ended", "Feed HackerRank Ended", "hackerrank", "HackerRank", -5 * DAY_MS, -4 * DAY_MS),
];

async function getFeed(query = "") {
  const request = new NextRequest(`http://localhost/api/calendar.ics${query}`);
  const response = await GET(request);
  return {
    response,
    body: await response.text(),
    filename: response.headers.get("content-disposition") ?? "",
  };
}

describe("calendar.ics route", () => {
  beforeEach(() => {
    vi.mocked(getUpcomingContests).mockReset();
    vi.mocked(getUpcomingContests).mockResolvedValue(feedContests);
  });

  it("keeps the legacy single-platform feed and filename", async () => {
    const { response, body, filename } = await getFeed("?platform=codeforces");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(filename).toBe('attachment; filename="contestradar-codeforces.ics"');
    expect(body).toContain("X-WR-CALNAME:ContestRadar Codeforces");
    expect(body).toContain("Feed Codeforces Live");
    expect(body).not.toContain("Feed LeetCode Soon");
    expect(body).not.toContain("Feed HackerRank Ended");
  });

  it("keeps all contests for no params or an invalid platform", async () => {
    for (const query of ["", "?platform=not-a-platform", "?platform=__proto__"]) {
      const { body, filename } = await getFeed(query);
      expect(filename).toBe('attachment; filename="contestradar.ics"');
      expect(body).toContain("X-WR-CALNAME:ContestRadar");
      expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(feedContests.length);
    }
  });

  it("supports repeated platform params and comma-separated platforms", async () => {
    const { body, filename } = await getFeed(
      "?platform=leetcode&platforms=codeforces,atcoder,bogus"
    );

    expect(filename).toBe(
      'attachment; filename="contestradar-codeforces-leetcode-atcoder.ics"'
    );
    expect(body).toContain(
      "X-WR-CALNAME:ContestRadar Codeforces + LeetCode + AtCoder"
    );
    expect(body).toContain("Feed Codeforces Live");
    expect(body).toContain("Feed LeetCode Soon");
    expect(body).toContain("Feed AtCoder Later");
    expect(body).not.toContain("Feed CodeChef Month");
    expect(body).not.toContain("Feed HackerRank Ended");
  });

  it("filters by days window, including live contests and excluding ended ones", async () => {
    const { body, filename } = await getFeed("?days=7");

    expect(filename).toBe('attachment; filename="contestradar-7d.ics"');
    expect(body).toContain("X-WR-CALNAME:ContestRadar (next 7 days)");
    expect(body).toContain("Feed Codeforces Live");
    expect(body).toContain("Feed LeetCode Soon");
    expect(body).not.toContain("Feed CodeChef Month");
    expect(body).not.toContain("Feed HackerRank Ended");
  });

  it("combines multiple platforms with a day window", async () => {
    const { body, filename } = await getFeed("?platforms=codeforces,leetcode&days=30");

    expect(filename).toBe(
      'attachment; filename="contestradar-codeforces-leetcode-30d.ics"'
    );
    expect(body).toContain(
      "X-WR-CALNAME:ContestRadar Codeforces + LeetCode (next 30 days)"
    );
    expect(body).toContain("Feed Codeforces Live");
    expect(body).toContain("Feed LeetCode Soon");
    expect(body).not.toContain("Feed CodeChef Month");
  });

  it("ignores unusable day values and clamps numeric ranges", async () => {
    const unusable = await getFeed("?days=abc");
    expect(unusable.filename).toBe('attachment; filename="contestradar.ics"');
    expect(unusable.body.match(/BEGIN:VEVENT/g)).toHaveLength(feedContests.length);

    const clampedLow = await getFeed("?days=0");
    expect(clampedLow.filename).toBe('attachment; filename="contestradar-1d.ics"');
    expect(clampedLow.body).toContain("Feed Codeforces Live");
    expect(clampedLow.body).not.toContain("Feed LeetCode Soon");

    const clampedHigh = await getFeed("?days=999");
    expect(clampedHigh.filename).toBe('attachment; filename="contestradar-365d.ics"');
    expect(clampedHigh.body).toContain("Feed AtCoder Later");
    expect(clampedHigh.body).not.toContain("Feed HackerRank Ended");
  });
});
