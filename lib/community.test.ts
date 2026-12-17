import { describe, expect, it } from "vitest";
import {
  COMMUNITY_MODES,
  COMMUNITY_MODERATION_STORAGE_KEY,
  COMMUNITY_REGIONS,
  COMMUNITY_TAG_SUGGESTIONS,
  COMMUNITY_TAGS_MAX,
  VOTER_COOKIE,
  applyCommunityModerationAction,
  applyCommunityVoteState,
  buildAnonVoterKey,
  buildCommunityCalendarPath,
  buildCommunityContestPath,
  buildCommunityGoogleCalendarUrl,
  buildCommunityShareUrl,
  buildUserVoterKey,
  buildValarmLines,
  escapeIcsText,
  filterCommunityContests,
  filterCommunityEventsForWindow,
  isCommunityContestUpcoming,
  isCommunityUuid,
  normalizeCommunityTag,
  normalizeVoteCount,
  normalizeVoterUuid,
  paginateCommunityContests,
  parseCommunityCalendarParams,
  parseCommunityIsoDate,
  parseCommunityModerationQuery,
  parseCommunityModerationRequest,
  parseCommunityModerationStatus,
  parseCommunityQuery,
  resolveVoterIdentity,
  sanitizePlainText,
  sortCommunityContests,
  toIcsUtcTimestamp,
  truncateCommunityText,
  validateCommunitySubmission,
  validateCommunityUrl,
  validateModerationReason,
  type CommunityContestPublic,
} from "./community";

const NOW = new Date("2026-12-17T10:00:00.000Z");
const FUTURE_START = "2026-12-20T09:00:00.000Z";
const FUTURE_END = "2026-12-20T17:00:00.000Z";

function validSubmission(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    title: "Winter Hackathon 2027",
    description:
      "A friendly 24-hour hackathon for college students across the country.",
    url: "https://events.example.com/winter-hack",
    organizer: "Example Coding Club",
    startTime: FUTURE_START,
    endTime: FUTURE_END,
    mode: "online",
    location: "",
    region: "india",
    tags: ["Hackathon", "Open Source"],
    eligibility: "College students",
    prize: "50,000 pool",
    submitterName: "Asha",
    website: "",
    ...overrides,
  };
}

function makeContest(
  overrides: Partial<CommunityContestPublic> = {},
): CommunityContestPublic {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Winter Hackathon",
    description:
      "A community hackathon with mentors, workshops, and demos for students.",
    url: "https://events.example.com/winter",
    organizer: "Example Coding Club",
    startTime: FUTURE_START,
    endTime: FUTURE_END,
    mode: "online",
    location: null,
    region: "india",
    tags: ["hackathon", "ai"],
    eligibility: "Students",
    prize: "Swag",
    status: "approved",
    verified: false,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    upvoteCount: 0,
    hasVoted: false,
    ...overrides,
  };
}

describe("community constants", () => {
  it("exposes regions, modes, tag suggestions, and storage keys", () => {
    expect(COMMUNITY_REGIONS).toContain("global");
    expect(COMMUNITY_REGIONS).toContain("india");
    expect(COMMUNITY_MODES).toEqual(["online", "offline", "hybrid"]);
    expect(COMMUNITY_TAG_SUGGESTIONS.length).toBeGreaterThanOrEqual(8);
    expect(COMMUNITY_TAG_SUGGESTIONS.every((tag) => normalizeCommunityTag(tag) === tag)).toBe(true);
    expect(VOTER_COOKIE).toBe("cr_voter");
    expect(COMMUNITY_MODERATION_STORAGE_KEY).toBe(
      "contestradar:community:moderation:v1",
    );
  });
});

describe("tag and text normalization", () => {
  it("normalizes tags to lowercase kebab-case", () => {
    expect(normalizeCommunityTag("  Open Source  ")).toBe("open-source");
    expect(normalizeCommunityTag("AI_ML")).toBe("ai-ml");
    expect(normalizeCommunityTag("Hackathon!!")).toBe("hackathon");
  });

  it("rejects tags that are too short, too long, or empty after cleanup", () => {
    expect(normalizeCommunityTag("a")).toBeNull();
    expect(normalizeCommunityTag("x".repeat(25))).toBeNull();
    expect(normalizeCommunityTag("!!!")).toBeNull();
    expect(normalizeCommunityTag("---")).toBeNull();
  });

  it("sanitizes control characters and whitespace for single-line text", () => {
    expect(sanitizePlainText(" Hello\u0000  world\n\tnext ")).toBe(
      "Hello world next",
    );
  });

  it("preserves paragraph breaks while sanitizing multiline text", () => {
    expect(
      sanitizePlainText("Line 1\u0007\r\n\r\n\r\n\r\nLine 2\t", {
        multiline: true,
      }),
    ).toBe("Line 1\n\nLine 2");
  });

  it("truncates long text with an ellipsis and collapses whitespace", () => {
    expect(truncateCommunityText("hello   world", 20)).toBe("hello world");
    expect(truncateCommunityText("abcdefghij", 5)).toBe("abcd…");
  });
});

describe("community URL validation", () => {
  it("accepts public https links and normalizes them", () => {
    expect(validateCommunityUrl("https://events.example.com/winter")).toEqual({
      ok: true,
      value: "https://events.example.com/winter",
    });
    expect(validateCommunityUrl("https://example.com")).toEqual({
      ok: true,
      value: "https://example.com/",
    });
  });

  it("rejects non-https, spaces, and overlong links", () => {
    expect(validateCommunityUrl("http://example.com/contest").ok).toBe(false);
    expect(validateCommunityUrl("ftp://example.com/contest").ok).toBe(false);
    expect(validateCommunityUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateCommunityUrl("https://example.com/a b").ok).toBe(false);
    expect(
      validateCommunityUrl(`https://example.com/${"a".repeat(500)}`).ok,
    ).toBe(false);
  });

  it("rejects credentials and local or private hosts", () => {
    for (const url of [
      "https://user:pass@example.com/",
      "https://user@example.com/",
      "https://localhost/contest",
      "https://app.localhost/contest",
      "https://intranet.local/contest",
      "https://service.internal/contest",
      "https://127.0.0.1/contest",
      "https://10.0.0.5/contest",
      "https://172.16.0.2/contest",
      "https://192.168.1.4/contest",
      "https://169.254.169.254/latest",
      "https://[::1]/contest",
      "https://[fc00::1]/contest",
      "https://[fe80::1]/contest",
      "https://2130706433/contest",
      "https://intranet/contest",
    ]) {
      expect(validateCommunityUrl(url).ok, url).toBe(false);
    }
  });

  it("allows public IP literals", () => {
    expect(validateCommunityUrl("https://8.8.8.8/contest").ok).toBe(true);
  });
});

describe("ISO date parsing", () => {
  it("parses valid ISO timestamps with Z or offsets", () => {
    expect(parseCommunityIsoDate(FUTURE_START)).toBe(Date.parse(FUTURE_START));
    expect(parseCommunityIsoDate("2026-12-20T14:30:00+05:30")).toBe(
      Date.parse("2026-12-20T09:00:00.000Z"),
    );
  });

  it("rejects malformed dates and impossible calendar days", () => {
    expect(parseCommunityIsoDate("2026-12-20 09:00")).toBeNull();
    expect(parseCommunityIsoDate("2026-02-30T10:00:00Z")).toBeNull();
    expect(parseCommunityIsoDate("2026-13-01T10:00:00Z")).toBeNull();
    expect(parseCommunityIsoDate("2026-12-20T25:00:00Z")).toBeNull();
    expect(parseCommunityIsoDate("2026-12-20T10:00:00+25:00")).toBeNull();
    expect(parseCommunityIsoDate(123)).toBeNull();
  });
});

describe("community submission validation", () => {
  it("accepts a valid submission and normalizes all fields", () => {
    const result = validateCommunitySubmission(validSubmission(), NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      title: "Winter Hackathon 2027",
      organizer: "Example Coding Club",
      url: "https://events.example.com/winter-hack",
      startTime: FUTURE_START,
      endTime: FUTURE_END,
      mode: "online",
      location: null,
      region: "india",
      tags: ["hackathon", "open-source"],
      eligibility: "College students",
      prize: "50,000 pool",
      submitterName: "Asha",
    });
  });

  it("defaults mode to online and region to global", () => {
    const raw = validSubmission();
    delete raw.mode;
    delete raw.region;
    delete raw.tags;
    delete raw.organizer;
    delete raw.eligibility;
    delete raw.prize;
    delete raw.submitterName;
    const result = validateCommunitySubmission(raw, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.mode).toBe("online");
    expect(result.value.region).toBe("global");
    expect(result.value.tags).toEqual([]);
    expect(result.value.organizer).toBeNull();
    expect(result.value.eligibility).toBeNull();
    expect(result.value.prize).toBeNull();
    expect(result.value.submitterName).toBeNull();
  });

  it("enforces title length bounds", () => {
    for (const title of ["abcd", "a".repeat(121), "   "]) {
      const result = validateCommunitySubmission(
        validSubmission({ title }),
        NOW,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.title).toBeTruthy();
    }
    expect(
      validateCommunitySubmission(validSubmission({ title: "a".repeat(120) }), NOW)
        .ok,
    ).toBe(true);
  });

  it("enforces description length bounds", () => {
    for (const description of ["x".repeat(19), "x".repeat(2001)]) {
      const result = validateCommunitySubmission(
        validSubmission({ description }),
        NOW,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.description).toBeTruthy();
    }
    const exact = validateCommunitySubmission(
      validSubmission({ description: "x".repeat(20) }),
      NOW,
    );
    expect(exact.ok).toBe(true);
  });

  it("rejects invalid URLs and propagates the field error", () => {
    const result = validateCommunitySubmission(
      validSubmission({ url: "http://insecure.example.com" }),
      NOW,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.url).toMatch(/https/i);
  });

  it("validates optional organizer bounds", () => {
    expect(
      validateCommunitySubmission(validSubmission({ organizer: "A" }), NOW).ok,
    ).toBe(false);
    expect(
      validateCommunitySubmission(validSubmission({ organizer: "x".repeat(81) }), NOW)
        .ok,
    ).toBe(false);
    expect(
      validateCommunitySubmission(validSubmission({ organizer: "AB" }), NOW).ok,
    ).toBe(true);
  });

  it("rejects missing, malformed, or reversed start and end times", () => {
    const missing = validateCommunitySubmission(
      validSubmission({ startTime: "", endTime: "" }),
      NOW,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors.startTime).toBeTruthy();
      expect(missing.errors.endTime).toBeTruthy();
    }

    const reversed = validateCommunitySubmission(
      validSubmission({ startTime: FUTURE_END, endTime: FUTURE_START }),
      NOW,
    );
    expect(reversed.ok).toBe(false);
    if (!reversed.ok) expect(reversed.errors.endTime).toMatch(/after/i);

    const bogus = validateCommunitySubmission(
      validSubmission({ startTime: "2026-02-30T10:00:00Z" }),
      NOW,
    );
    expect(bogus.ok).toBe(false);
  });

  it("rejects contests longer than 30 days", () => {
    const start = FUTURE_START;
    const thirtyOneDays = new Date(
      Date.parse(start) + 31 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const result = validateCommunitySubmission(
      validSubmission({ startTime: start, endTime: thirtyOneDays }),
      NOW,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.endTime).toMatch(/30 days/i);

    const thirtyDays = new Date(
      Date.parse(start) + 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    expect(
      validateCommunitySubmission(
        validSubmission({ startTime: start, endTime: thirtyDays }),
        NOW,
      ).ok,
    ).toBe(true);
  });

  it("allows live submissions within the last hour but rejects older starts and past ends", () => {
    const live = validateCommunitySubmission(
      validSubmission({
        startTime: "2026-12-17T09:30:00.000Z",
        endTime: "2026-12-17T12:00:00.000Z",
      }),
      NOW,
    );
    expect(live.ok).toBe(true);

    for (const startTime of [
      "2026-12-17T09:00:00.000Z",
      "2026-12-17T07:00:00.000Z",
    ]) {
      const old = validateCommunitySubmission(
        validSubmission({ startTime }),
        NOW,
      );
      expect(old.ok).toBe(false);
      if (!old.ok) expect(old.errors.startTime).toBeTruthy();
    }

    const ended = validateCommunitySubmission(
      validSubmission({
        startTime: "2026-12-17T09:30:00.000Z",
        endTime: "2026-12-17T09:50:00.000Z",
      }),
      NOW,
    );
    expect(ended.ok).toBe(false);
    if (!ended.ok) expect(ended.errors.endTime).toMatch(/future/i);
  });

  it("normalizes times with UTC offsets to ISO UTC", () => {
    const result = validateCommunitySubmission(
      validSubmission({
        startTime: "2026-12-20T14:30:00+05:30",
        endTime: "2026-12-20T22:30:00+05:30",
      }),
      NOW,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.startTime).toBe("2026-12-20T09:00:00.000Z");
    expect(result.value.endTime).toBe("2026-12-20T17:00:00.000Z");
  });

  it("requires location for offline and hybrid contests but not online", () => {
    for (const mode of ["offline", "hybrid"]) {
      const missing = validateCommunitySubmission(
        validSubmission({ mode, location: "  " }),
        NOW,
      );
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.errors.location).toMatch(/required/i);

      const present = validateCommunitySubmission(
        validSubmission({ mode, location: "Main Auditorium, Campus" }),
        NOW,
      );
      expect(present.ok).toBe(true);
      if (present.ok) expect(present.value.location).toBe("Main Auditorium, Campus");
    }

    const online = validateCommunitySubmission(
      validSubmission({ mode: "online", location: "Optional" }),
      NOW,
    );
    expect(online.ok).toBe(true);
    if (online.ok) expect(online.value.location).toBe("Optional");
  });

  it("rejects unknown mode or region values", () => {
    const badMode = validateCommunitySubmission(
      validSubmission({ mode: "metaverse" }),
      NOW,
    );
    expect(badMode.ok).toBe(false);
    if (!badMode.ok) expect(badMode.errors.mode).toBeTruthy();

    const badRegion = validateCommunitySubmission(
      validSubmission({ region: "mars" }),
      NOW,
    );
    expect(badRegion.ok).toBe(false);
    if (!badRegion.ok) expect(badRegion.errors.region).toBeTruthy();
  });

  it("validates and deduplicates tags with a maximum of eight", () => {
    const deduped = validateCommunitySubmission(
      validSubmission({ tags: ["AI", "ai", "Web Dev"] }),
      NOW,
    );
    expect(deduped.ok).toBe(true);
    if (deduped.ok) expect(deduped.value.tags).toEqual(["ai", "web-dev"]);

    const tooMany = Array.from({ length: COMMUNITY_TAGS_MAX + 1 }, (_, i) => `tag${i + 1}`);
    const result = validateCommunitySubmission(
      validSubmission({ tags: tooMany }),
      NOW,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.tags).toMatch(/at most 8/i);

    const invalid = validateCommunitySubmission(
      validSubmission({ tags: ["a"] }),
      NOW,
    );
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.tags).toBeTruthy();

    const asString = validateCommunitySubmission(
      validSubmission({ tags: "Hackathon, Open Source" }),
      NOW,
    );
    expect(asString.ok).toBe(true);
    if (asString.ok) expect(asString.value.tags).toEqual(["hackathon", "open-source"]);
  });

  it("enforces eligibility, prize, and submitter name bounds", () => {
    const long = validateCommunitySubmission(
      validSubmission({ eligibility: "x".repeat(121), prize: "y".repeat(121) }),
      NOW,
    );
    expect(long.ok).toBe(false);
    if (!long.ok) {
      expect(long.errors.eligibility).toBeTruthy();
      expect(long.errors.prize).toBeTruthy();
    }

    const shortName = validateCommunitySubmission(
      validSubmission({ submitterName: "A" }),
      NOW,
    );
    expect(shortName.ok).toBe(false);
    if (!shortName.ok) expect(shortName.errors.submitterName).toBeTruthy();
  });

  it("rejects submissions with a filled honeypot", () => {
    for (const payload of [
      validSubmission({ website: "https://spam.example" }),
      validSubmission({ honeypot: "bot" }),
    ]) {
      const result = validateCommunitySubmission(payload, NOW);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.honeypot).toBeTruthy();
    }
  });

  it("rejects non-object payloads", () => {
    expect(validateCommunitySubmission(null, NOW).ok).toBe(false);
    expect(validateCommunitySubmission([], NOW).ok).toBe(false);
  });
});

describe("query parsing and filtering", () => {
  it("parses defaults for an empty listing query", () => {
    const filters = parseCommunityQuery(new URLSearchParams());
    expect(filters).toEqual({
      q: "",
      mode: null,
      region: null,
      tag: null,
      timeframe: "upcoming",
      includePast: false,
      status: "all",
      limit: 20,
      offset: 0,
    });
  });

  it("parses filters, includePast, and clamps pagination", () => {
    const filters = parseCommunityQuery(
      new URLSearchParams({
        q: "  winter   hack ",
        mode: "OFFLINE",
        region: "india",
        tag: "Open Source",
        includePast: "1",
        status: "approved",
        limit: "999",
        offset: "-5",
      }),
    );
    expect(filters.q).toBe("winter hack");
    expect(filters.mode).toBe("offline");
    expect(filters.region).toBe("india");
    expect(filters.tag).toBe("open-source");
    expect(filters.includePast).toBe(true);
    expect(filters.timeframe).toBe("all");
    expect(filters.status).toBe("approved");
    expect(filters.limit).toBe(50);
    expect(filters.offset).toBe(0);
  });

  it("ignores invalid filter values", () => {
    const filters = parseCommunityQuery(
      new URLSearchParams({
        mode: "bogus",
        region: "mars",
        tag: "!",
        status: "unknown",
        timeframe: "later",
        limit: "abc",
        offset: "xyz",
      }),
    );
    expect(filters.mode).toBeNull();
    expect(filters.region).toBeNull();
    expect(filters.tag).toBeNull();
    expect(filters.status).toBe("all");
    expect(filters.timeframe).toBe("upcoming");
    expect(filters.limit).toBe(20);
    expect(filters.offset).toBe(0);
  });

  it("treats timeframe=all as include past", () => {
    const filters = parseCommunityQuery(new URLSearchParams({ timeframe: "all" }));
    expect(filters.includePast).toBe(true);
    expect(filters.timeframe).toBe("all");
  });

  it("parses moderation status with pending default and clamps limits", () => {
    expect(parseCommunityModerationQuery(new URLSearchParams())).toEqual({
      status: "pending",
      limit: 50,
      offset: 0,
    });
    expect(
      parseCommunityModerationQuery(
        new URLSearchParams({ status: "all", limit: "500", offset: "10" }),
      ),
    ).toEqual({ status: "all", limit: 100, offset: 10 });
    expect(parseCommunityModerationStatus("rejected")).toBe("rejected");
    expect(parseCommunityModerationStatus("nope")).toBe("pending");
    expect(parseCommunityModerationStatus("nope", "all")).toBe("all");
  });

  it("parses calendar feed params and clamps limit", () => {
    const params = parseCommunityCalendarParams(
      new URLSearchParams({
        contestId: " 11111111-1111-4111-8111-111111111111 ",
        mode: "hybrid",
        region: "europe",
        tag: "AI",
        limit: "999",
      }),
    );
    expect(params).toEqual({
      contestId: "11111111-1111-4111-8111-111111111111",
      mode: "hybrid",
      region: "europe",
      tag: "ai",
      limit: 200,
    });

    expect(parseCommunityCalendarParams(new URLSearchParams()).limit).toBe(200);
  });

  it("filters approved upcoming contests by default", () => {
    const contests = [
      makeContest({ id: "upcoming" }),
      makeContest({
        id: "past",
        startTime: "2026-12-10T09:00:00.000Z",
        endTime: "2026-12-10T17:00:00.000Z",
      }),
      makeContest({ id: "pending", status: "pending" }),
      makeContest({ id: "rejected", status: "rejected" }),
      makeContest({ id: "archived", status: "archived" }),
    ];
    const upcoming = filterCommunityContests(contests, {}, NOW);
    expect(upcoming.map((c) => c.id)).toEqual(["upcoming"]);

    const all = filterCommunityContests(
      contests,
      { includePast: true },
      NOW,
    );
    expect(all.map((c) => c.id)).toEqual(["past", "upcoming"]);
  });

  it("filters by search query across title, organizer, tags, and description", () => {
    const contests = [
      makeContest({ id: "a", title: "Winter Hackathon", organizer: "Coding Club" }),
      makeContest({
        id: "b",
        title: "Robotics Fest",
        organizer: "Robotics Society",
        tags: ["robotics"],
        description: "Build autonomous robots and compete on campus.",
      }),
    ];
    expect(
      filterCommunityContests(contests, { q: "winter club" }, NOW).map((c) => c.id),
    ).toEqual(["a"]);
    expect(
      filterCommunityContests(contests, { q: "robotics" }, NOW).map((c) => c.id),
    ).toEqual(["b"]);
    expect(filterCommunityContests(contests, { q: "blockchain" }, NOW)).toEqual([]);
  });

  it("filters by mode, region, and tag", () => {
    const contests = [
      makeContest({ id: "a", mode: "online", region: "india", tags: ["ai"] }),
      makeContest({ id: "b", mode: "offline", region: "us", tags: ["web", "ai"] }),
    ];
    expect(filterCommunityContests(contests, { mode: "offline" }, NOW).map((c) => c.id)).toEqual(["b"]);
    expect(filterCommunityContests(contests, { region: "india" }, NOW).map((c) => c.id)).toEqual(["a"]);
    expect(filterCommunityContests(contests, { tag: "ai" }, NOW).map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("sorts by start time and paginates with hasMore", () => {
    const contests = [
      makeContest({ id: "c", startTime: "2026-12-25T09:00:00.000Z" }),
      makeContest({ id: "a", startTime: "2026-12-20T09:00:00.000Z" }),
      makeContest({ id: "b", startTime: "2026-12-22T09:00:00.000Z" }),
    ];
    expect(sortCommunityContests(contests).map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(paginateCommunityContests(contests, 2, 0)).toMatchObject({
      total: 3,
      hasMore: true,
    });
    expect(paginateCommunityContests(contests, 2, 1)).toMatchObject({
      total: 3,
      hasMore: false,
    });
    expect(paginateCommunityContests(contests, 2, 1).items.map((c) => c.id)).toEqual(["a", "b"]);
    expect(paginateCommunityContests(contests, 2, 2)).toMatchObject({ hasMore: false });
  });

  it("normalizes vote counts and applies vote state", () => {
    expect(normalizeVoteCount(4)).toBe(4);
    expect(normalizeVoteCount("7")).toBe(7);
    expect(normalizeVoteCount(-3)).toBe(0);
    expect(normalizeVoteCount("abc")).toBe(0);
    expect(normalizeVoteCount(null)).toBe(0);
    const contest = makeContest({ upvoteCount: 1, hasVoted: false });
    expect(applyCommunityVoteState(contest, "5", true)).toMatchObject({
      upvoteCount: 5,
      hasVoted: true,
    });
    expect(applyCommunityVoteState(contest, 5, "yes")).toMatchObject({
      hasVoted: false,
    });
  });

  it("detects upcoming contests by end time", () => {
    expect(isCommunityContestUpcoming({ endTime: FUTURE_END }, NOW)).toBe(true);
    expect(
      isCommunityContestUpcoming({ endTime: "2026-12-17T09:00:00.000Z" }, NOW),
    ).toBe(false);
  });

  it("filters calendar events for a day window", () => {
    const events = [
      { id: "soon", startTime: "2026-12-19T09:00:00.000Z", endTime: "2026-12-19T11:00:00.000Z" },
      { id: "later", startTime: "2027-01-10T09:00:00.000Z", endTime: "2027-01-10T11:00:00.000Z" },
      { id: "live", startTime: "2026-12-17T09:00:00.000Z", endTime: "2026-12-17T11:00:00.000Z" },
      { id: "ended", startTime: "2026-12-16T09:00:00.000Z", endTime: "2026-12-16T11:00:00.000Z" },
    ];
    expect(filterCommunityEventsForWindow(events, null, NOW)).toHaveLength(4);
    expect(filterCommunityEventsForWindow(events, 7, NOW).map((e) => e.id)).toEqual([
      "soon",
      "live",
    ]);
  });
});

describe("voter identity helpers", () => {
  it("builds session and anonymous voter keys", () => {
    expect(buildUserVoterKey("42")).toBe("user:42");
    expect(buildUserVoterKey(7)).toBe("user:7");
    expect(buildAnonVoterKey("AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE")).toBe(
      "anon:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    );
    expect(buildAnonVoterKey("not-a-uuid")).toBeNull();
  });

  it("validates UUIDs and normalizes voter cookies", () => {
    expect(isCommunityUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isCommunityUuid("nope")).toBe(false);
    expect(normalizeVoterUuid(" 11111111-1111-4111-8111-111111111111 ")).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(normalizeVoterUuid(123)).toBeNull();
  });

  it("resolves signed-in users before anonymous cookies", () => {
    const identity = resolveVoterIdentity({
      userId: "99",
      cookieValue: "11111111-1111-4111-8111-111111111111",
      freshUuid: "22222222-2222-4222-8222-222222222222",
    });
    expect(identity).toMatchObject({
      voterKey: "user:99",
      setCookie: false,
      isAnon: false,
      cookieValue: null,
    });
  });

  it("reuses a valid anonymous cookie and issues a fresh UUID when absent", () => {
    const existing = resolveVoterIdentity({
      userId: null,
      cookieValue: "11111111-1111-4111-8111-111111111111",
      freshUuid: "22222222-2222-4222-8222-222222222222",
    });
    expect(existing).toEqual({
      voterKey: "anon:11111111-1111-4111-8111-111111111111",
      cookieValue: null,
      setCookie: false,
      isAnon: true,
    });

    const fresh = resolveVoterIdentity({
      userId: null,
      cookieValue: "invalid",
      freshUuid: "22222222-2222-4222-8222-222222222222",
    });
    expect(fresh).toEqual({
      voterKey: "anon:22222222-2222-4222-8222-222222222222",
      cookieValue: "22222222-2222-4222-8222-222222222222",
      setCookie: true,
      isAnon: true,
    });
  });
});

describe("ICS, share, and calendar helpers", () => {
  it("escapes ICS values and builds the reminder VALARM", () => {
    expect(escapeIcsText("a,b;c\nd")).toBe("a\\,b\\;c\\nd");
    expect(buildValarmLines()).toEqual([
      "BEGIN:VALARM",
      "TRIGGER:-PT60M",
      "ACTION:DISPLAY",
      "DESCRIPTION:Contest starts in 1 hour",
      "END:VALARM",
    ]);
    expect(buildValarmLines({ triggerMinutes: 15, description: "Go, now; live" })).toEqual([
      "BEGIN:VALARM",
      "TRIGGER:-PT15M",
      "ACTION:DISPLAY",
      "DESCRIPTION:Go\\, now\\; live",
      "END:VALARM",
    ]);
    expect(buildValarmLines({ triggerMinutes: -5 }).slice(1, 2)).toEqual([
      "TRIGGER:-PT60M",
    ]);
  });

  it("formats ICS UTC timestamps", () => {
    expect(toIcsUtcTimestamp("2026-12-20T09:00:00.000Z")).toBe(
      "20261220T090000Z",
    );
  });

  it("builds Google Calendar template links", () => {
    const url = buildCommunityGoogleCalendarUrl(makeContest());
    const parsed = new URL(url);
    expect(parsed.origin).toBe("https://calendar.google.com");
    expect(parsed.searchParams.get("action")).toBe("TEMPLATE");
    expect(parsed.searchParams.get("text")).toBe("Winter Hackathon");
    expect(parsed.searchParams.get("dates")).toBe(
      "20261220T090000Z/20261220T170000Z",
    );
    expect(parsed.searchParams.get("details")).toContain("Organizer: Example Coding Club");
    expect(parsed.searchParams.get("details")).toContain("https://events.example.com/winter");
  });

  it("builds community calendar feed paths with sanitized filters", () => {
    expect(buildCommunityCalendarPath()).toBe("/api/community/calendar.ics");
    const path = buildCommunityCalendarPath({
      contestId: "abc",
      mode: "online",
      region: "india",
      tag: "Open Source",
      limit: 999,
    });
    const parsed = new URL(path, "https://contestradar.test");
    expect(parsed.pathname).toBe("/api/community/calendar.ics");
    expect(parsed.searchParams.get("contestId")).toBe("abc");
    expect(parsed.searchParams.get("mode")).toBe("online");
    expect(parsed.searchParams.get("region")).toBe("india");
    expect(parsed.searchParams.get("tag")).toBe("open-source");
    expect(parsed.searchParams.get("limit")).toBe("200");

    const filtered = new URL(
      buildCommunityCalendarPath({ mode: "invalid", region: "mars", tag: "!", limit: 0 }),
      "https://contestradar.test",
    );
    expect(filtered.search).toBe("");
  });

  it("builds contest paths and share URLs", () => {
    expect(buildCommunityContestPath("abc")).toBe("/community/abc");
    expect(buildCommunityShareUrl("https://contestradar.app/", "abc")).toBe(
      "https://contestradar.app/community/abc",
    );
  });
});

describe("moderation helpers", () => {
  it("validates rejection reasons", () => {
    expect(validateModerationReason(undefined, true).ok).toBe(false);
    expect(validateModerationReason("no", true).ok).toBe(false);
    expect(validateModerationReason("x".repeat(301), true).ok).toBe(false);
    expect(validateModerationReason("", false)).toEqual({ ok: true, value: null });
    expect(validateModerationReason("  Duplicate   listing  ", true)).toEqual({
      ok: true,
      value: "Duplicate listing",
    });
  });

  it("parses moderation requests and requires a reason for reject", () => {
    expect(parseCommunityModerationRequest({ action: "approve" })).toEqual({
      ok: true,
      action: "approve",
      reason: null,
    });
    expect(
      parseCommunityModerationRequest({ action: "verify" }),
    ).toEqual({ ok: true, action: "verify", reason: null });
    expect(
      parseCommunityModerationRequest({ action: "archive" }),
    ).toEqual({ ok: true, action: "archive", reason: null });
    expect(parseCommunityModerationRequest({ action: "reject" }).ok).toBe(false);
    expect(
      parseCommunityModerationRequest({
        action: "reject",
        reason: "Spam listing",
      }),
    ).toEqual({ ok: true, action: "reject", reason: "Spam listing" });
    expect(parseCommunityModerationRequest({ action: "delete" }).ok).toBe(false);
    expect(parseCommunityModerationRequest(null).ok).toBe(false);
  });

  it("applies approve, reject, verify, unverify, and archive transitions", () => {
    const base = {
      status: "pending" as const,
      verified: false,
      rejectionReason: null,
    };
    const approved = applyCommunityModerationAction(base, "approve", null, NOW);
    expect(approved).toEqual({
      ok: true,
      state: {
        status: "approved",
        verified: false,
        rejectionReason: null,
        moderatedAt: NOW.toISOString(),
      },
    });

    const rejected = applyCommunityModerationAction(
      { status: "approved", verified: true, rejectionReason: null },
      "reject",
      "Not a real event",
      NOW,
    );
    expect(rejected).toEqual({
      ok: true,
      state: {
        status: "rejected",
        verified: false,
        rejectionReason: "Not a real event",
        moderatedAt: NOW.toISOString(),
      },
    });
    expect(
      applyCommunityModerationAction(base, "reject", "", NOW).ok,
    ).toBe(false);

    const verified = applyCommunityModerationAction(
      { status: "approved", verified: false, rejectionReason: null },
      "verify",
      null,
      NOW,
    );
    expect(verified.ok && verified.state.verified).toBe(true);
    const unverified = applyCommunityModerationAction(
      { status: "approved", verified: true, rejectionReason: null },
      "unverify",
      null,
      NOW,
    );
    expect(unverified.ok && unverified.state.verified).toBe(false);
    const archived = applyCommunityModerationAction(
      { status: "approved", verified: true, rejectionReason: null },
      "archive",
      null,
      NOW,
    );
    expect(archived.ok && archived.state.status).toBe("archived");

    const reapproved = applyCommunityModerationAction(
      { status: "rejected", verified: false, rejectionReason: "Old reason" },
      "approve",
      null,
      NOW,
    );
    expect(reapproved.ok && reapproved.state.rejectionReason).toBeNull();
  });
});
