import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/calendar.ics/route";
import { getUpcomingContests } from "@/lib/contestSchedule";
import { listApprovedCommunityContestsForCalendar } from "@/lib/communityStore";
import {
  buildCalendar,
  buildCalendarWithCommunity,
  buildCommunityContestCalendar,
  escapeICS,
  toICSDate,
} from "./ics";
import type { Contest, PlatformKey } from "./contestService";
import type { CommunityCalendarEvent } from "./community";

vi.mock("@/lib/contestSchedule", () => ({
  getUpcomingContests: vi.fn(),
}));

vi.mock("@/lib/communityStore", () => ({
  listApprovedCommunityContestsForCalendar: vi.fn(),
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

const communityEvent: CommunityCalendarEvent = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Campus Hackathon, 2027",
  description: "Build something fun; ship it.",
  url: "https://events.example.com/hack",
  organizer: "Example Club",
  startTime: "2026-10-25T09:00:00.000Z",
  endTime: "2026-10-25T17:00:00.000Z",
  mode: "offline",
  location: "Main Hall, Campus",
  region: "india",
  tags: ["hackathon", "ai"],
};

describe("community ICS generation", () => {
  it("builds a community VCALENDAR with event fields and a 60 minute VALARM", () => {
    const body = buildCommunityContestCalendar(
      [communityEvent],
      "20261020T000000Z",
    );
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("PRODID:-//ContestRadar//Community Contests Calendar//EN");
    expect(body).toContain(
      "UID:community-11111111-1111-4111-8111-111111111111@contestradar",
    );
    expect(body).toContain("DTSTAMP:20261020T000000Z");
    expect(body).toContain("DTSTART:20261025T090000Z");
    expect(body).toContain("DTEND:20261025T170000Z");
    expect(body).toContain("SUMMARY:Campus Hackathon\\, 2027");
    expect(body).toContain(
      "DESCRIPTION:Organizer: Example Club\\nBuild something fun\\; ship it.\\nhttps://events.example.com/hack",
    );
    expect(body).toContain("URL:https://events.example.com/hack");
    expect(body).toContain("LOCATION:Main Hall\\, Campus");
    expect(body).toContain("CATEGORIES:hackathon,ai");
    expect(body).toContain("BEGIN:VALARM");
    expect(body).toContain("TRIGGER:-PT60M");
    expect(body).toContain("ACTION:DISPLAY");
    expect(body).toContain("DESCRIPTION:Contest starts in 1 hour");
    expect(body).toContain("END:VALARM");
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(body.match(/BEGIN:VALARM/g)).toHaveLength(1);
    expect(body).toContain("END:VCALENDAR");
  });

  it("returns a valid empty community calendar when there are no events", () => {
    const body = buildCommunityContestCalendar([], "20261020T000000Z");
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("END:VCALENDAR");
    expect(body).not.toContain("BEGIN:VEVENT");
  });

  it("merges community events with platform contests without duplicating the calendar wrapper", () => {
    const body = buildCalendarWithCommunity(
      [contest],
      [communityEvent],
      "20261020T000000Z",
    );
    expect(body.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(body.match(/END:VCALENDAR/g)).toHaveLength(1);
    expect(body).toContain("UID:codeforces-1@contestradar");
    expect(body).toContain(
      "UID:community-11111111-1111-4111-8111-111111111111@contestradar",
    );
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("matches buildCalendar exactly when no community events are merged", () => {
    expect(
      buildCalendarWithCommunity(
        [contest],
        [],
        "20261020T000000Z",
        "ContestRadar",
      ),
    ).toBe(buildCalendar([contest], "20261020T000000Z", "ContestRadar"));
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
    vi.mocked(listApprovedCommunityContestsForCalendar).mockReset();
    vi.mocked(listApprovedCommunityContestsForCalendar).mockResolvedValue([]);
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

  it("merges community events into the unfiltered feed by default", async () => {
    vi.mocked(listApprovedCommunityContestsForCalendar).mockResolvedValue([
      communityEvent,
    ]);
    const { response, body, filename } = await getFeed("");

    expect(response.status).toBe(200);
    expect(filename).toBe('attachment; filename="contestradar.ics"');
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(feedContests.length + 1);
    expect(body).toContain(
      "UID:community-11111111-1111-4111-8111-111111111111@contestradar",
    );
    expect(body).toContain("BEGIN:VALARM");
    expect(body.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  });

  it("excludes community events when includeCommunity=0", async () => {
    vi.mocked(listApprovedCommunityContestsForCalendar).mockResolvedValue([
      communityEvent,
    ]);
    const { body } = await getFeed("?includeCommunity=0");

    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(feedContests.length);
    expect(body).not.toContain("UID:community-");
    expect(listApprovedCommunityContestsForCalendar).not.toHaveBeenCalled();
  });

  it("excludes community events from platform feeds unless includeCommunity=1", async () => {
    vi.mocked(listApprovedCommunityContestsForCalendar).mockResolvedValue([
      communityEvent,
    ]);

    const filtered = await getFeed("?platform=codeforces");
    expect(filtered.body).not.toContain("UID:community-");
    expect(filtered.body.match(/BEGIN:VEVENT/g)).toHaveLength(1);

    const withCommunity = await getFeed(
      "?platform=codeforces&includeCommunity=1",
    );
    expect(withCommunity.body).toContain("UID:community-");
    expect(withCommunity.body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(withCommunity.body).toContain("Feed Codeforces Live");
    expect(withCommunity.body).not.toContain("Feed LeetCode Soon");
    expect(withCommunity.filename).toBe(
      'attachment; filename="contestradar-codeforces.ics"',
    );
  });

  it("filters merged community events by the day window", async () => {
    const now = Date.now();
    const near: CommunityCalendarEvent = {
      ...communityEvent,
      id: "22222222-2222-4222-8222-222222222222",
      title: "Near Community Event",
      startTime: new Date(now + 2 * DAY_MS).toISOString(),
      endTime: new Date(now + 2 * DAY_MS + 2 * HOUR_MS).toISOString(),
    };
    const far: CommunityCalendarEvent = {
      ...communityEvent,
      id: "33333333-3333-4333-8333-333333333333",
      title: "Far Community Event",
      startTime: new Date(now + 20 * DAY_MS).toISOString(),
      endTime: new Date(now + 20 * DAY_MS + 2 * HOUR_MS).toISOString(),
    };
    vi.mocked(listApprovedCommunityContestsForCalendar).mockResolvedValue([
      near,
      far,
    ]);

    const { body } = await getFeed("?days=7");
    expect(body).toContain("Near Community Event");
    expect(body).not.toContain("Far Community Event");
  });

  it("keeps the platform feed identical when the community store is unavailable", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(listApprovedCommunityContestsForCalendar).mockRejectedValue(
      new Error("community database down"),
    );
    try {
      const { response, body } = await getFeed("");
      expect(response.status).toBe(200);
      expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(feedContests.length);
      expect(body).not.toContain("UID:community-");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
