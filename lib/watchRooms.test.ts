import { describe, expect, it } from "vitest";
import {
  CF_HANDLE_ERROR,
  DUPLICATE_HANDLE_ERROR,
  MAX_OWNED_ACTIVE_WATCH_ROOMS,
  MAX_WATCH_ROOM_MEMBERS,
  POLL_INTERVAL_LIVE_MS,
  POLL_INTERVAL_UPCOMING_MS,
  WATCH_ROOM_CODE_ALPHABET,
  WATCH_ROOM_CODE_LENGTH,
  WATCH_ROOM_TITLE_MAX_LENGTH,
  addRecentRoomCode,
  canLeaveRoom,
  canManageRoom,
  checkJoinEligibility,
  computeRoomExpiresAt,
  defaultRoomTitle,
  extractRoomCode,
  formatCountdown,
  formatPoints,
  formatProblemTime,
  generateRoomCode,
  getPollIntervalMs,
  getWatchRoomStatus,
  handlesMatch,
  hasReachedOwnedRoomLimit,
  isRoomFull,
  isRoomOwner,
  isValidCfHandle,
  isValidRoomCode,
  isWatchRoomRole,
  normalizeCfHandle,
  normalizeContestId,
  normalizeHandleList,
  normalizeRoomCode,
  parseRecentRoomCodes,
  projectPublicRoomSummary,
  resolveRoomTitle,
  roomCountdownLabel,
  roomStatusLabel,
  sanitizeRoomMemberRow,
  serializeRecentRoomCodes,
  shouldPausePolling,
  sortWatchRoomsByActivity,
  toTimestampMs,
  validateCfHandle,
  validateRoomTitle,
  watchRoomInvitePath,
  watchRoomInviteUrl,
  watchRoomPath,
} from "./watchRooms";

describe("watch room constants", () => {
  it("defines the documented limits and unambiguous alphabet", () => {
    expect(WATCH_ROOM_TITLE_MAX_LENGTH).toBe(60);
    expect(MAX_WATCH_ROOM_MEMBERS).toBe(20);
    expect(MAX_OWNED_ACTIVE_WATCH_ROOMS).toBe(10);
    expect(WATCH_ROOM_CODE_LENGTH).toBe(9);
    expect(WATCH_ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
  });
});

describe("room codes", () => {
  it("generates 9-character uppercase unambiguous codes by default", () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(9);
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{9}$/);
      expect(isValidRoomCode(code)).toBe(true);
    }
  });

  it("supports 8 and 10 character lengths and rejects invalid lengths", () => {
    expect(generateRoomCode(8)).toHaveLength(8);
    expect(generateRoomCode(10)).toHaveLength(10);
    expect(() => generateRoomCode(7)).toThrow(RangeError);
    expect(() => generateRoomCode(11)).toThrow(RangeError);
    expect(() => generateRoomCode(9.5)).toThrow(RangeError);
  });

  it("generates unique codes across a batch", () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateRoomCode()));
    expect(codes.size).toBeGreaterThan(195);
  });

  it("validates 8-10 uppercase unambiguous characters only", () => {
    expect(isValidRoomCode("ABCDEFGH")).toBe(true);
    expect(isValidRoomCode("ABCDEFGHJK")).toBe(true);
    expect(isValidRoomCode("ABCDEFG2")).toBe(true);
    expect(isValidRoomCode("abcdefgh")).toBe(false);
    expect(isValidRoomCode("ABCDEFG0")).toBe(false);
    expect(isValidRoomCode("ABCDEFGO")).toBe(false);
    expect(isValidRoomCode("ABCDEFGI")).toBe(false);
    expect(isValidRoomCode("ABCDEFG1")).toBe(false);
    expect(isValidRoomCode("ABCDEFG")).toBe(false);
    expect(isValidRoomCode("ABCDEFGHJKL")).toBe(false);
    expect(isValidRoomCode("ABCD-FGH")).toBe(false);
    expect(isValidRoomCode(null)).toBe(false);
    expect(isValidRoomCode(12345678)).toBe(false);
  });

  it("normalizes lowercase and padded codes, rejecting malformed input", () => {
    expect(normalizeRoomCode("  abcdefgh2 ")).toBe("ABCDEFGH2");
    expect(normalizeRoomCode("ABCDEFG0")).toBeNull();
    expect(normalizeRoomCode("")).toBeNull();
    expect(normalizeRoomCode(undefined)).toBeNull();
  });

  it("extracts codes from raw values and invite links", () => {
    expect(extractRoomCode("abcdefgh2")).toBe("ABCDEFGH2");
    expect(extractRoomCode("/watch/ABCDEFGH2")).toBe("ABCDEFGH2");
    expect(extractRoomCode("/watch/join/abcdefgh2/")).toBe("ABCDEFGH2");
    expect(
      extractRoomCode("https://contestradar.vercel.app/watch/join/ABCDEFGH2?x=1"),
    ).toBe("ABCDEFGH2");
    expect(extractRoomCode("https://example.com/other/ABCDEFGH2")).toBeNull();
    expect(extractRoomCode("not a code")).toBeNull();
    expect(extractRoomCode(42)).toBeNull();
  });
});

describe("room titles", () => {
  it("validates required titles with trim and bounds", () => {
    expect(validateRoomTitle("  Friday Div. 2  ")).toEqual({
      ok: true,
      value: "Friday Div. 2",
    });
    expect(validateRoomTitle("x".repeat(60))).toEqual({
      ok: true,
      value: "x".repeat(60),
    });
    expect(validateRoomTitle("x".repeat(61))).toMatchObject({ ok: false });
    expect(validateRoomTitle("   ")).toMatchObject({ ok: false });
    expect(validateRoomTitle("")).toMatchObject({ ok: false });
    expect(validateRoomTitle(123)).toMatchObject({ ok: false });
  });

  it("strips control characters before validating", () => {
    expect(validateRoomTitle("Watch\u0000 room\nnight")).toEqual({
      ok: true,
      value: "Watch roomnight",
    });
    expect(validateRoomTitle("\u0000\u0007\n")).toEqual({
      ok: false,
      error: "Room title is required.",
    });
  });

  it("derives bounded default titles from contest names", () => {
    expect(defaultRoomTitle("Codeforces Round 1000 (Div. 2)")).toBe(
      "Codeforces Round 1000 (Div. 2)",
    );
    expect(defaultRoomTitle("  Spaced\n\nname  ")).toBe("Spaced name");
    expect(defaultRoomTitle("   ")).toBe("Watch room");
    const long = defaultRoomTitle("x".repeat(80));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("…")).toBe(true);
  });

  it("resolves optional titles to defaults or validated custom values", () => {
    expect(resolveRoomTitle(undefined, "Round 99")).toEqual({
      ok: true,
      value: "Round 99",
    });
    expect(resolveRoomTitle(null, "Round 99")).toEqual({
      ok: true,
      value: "Round 99",
    });
    expect(resolveRoomTitle("   ", "Round 99")).toEqual({
      ok: true,
      value: "Round 99",
    });
    expect(resolveRoomTitle("  Squad night ", "Round 99")).toEqual({
      ok: true,
      value: "Squad night",
    });
    expect(resolveRoomTitle(42, "Round 99")).toMatchObject({ ok: false });
    expect(resolveRoomTitle("x".repeat(61), "Round 99")).toMatchObject({
      ok: false,
    });
  });
});

describe("Codeforces handles", () => {
  it("validates handle format consistently with the repo", () => {
    expect(isValidCfHandle("tourist")).toBe(true);
    expect(isValidCfHandle("Fefer_Ivan")).toBe(true);
    expect(isValidCfHandle("a.b-c_1")).toBe(true);
    expect(isValidCfHandle("  tourist  ")).toBe(true);
    expect(isValidCfHandle("")).toBe(false);
    expect(isValidCfHandle("a".repeat(33))).toBe(false);
    expect(isValidCfHandle("bad handle")).toBe(false);
    expect(isValidCfHandle("bad/handle")).toBe(false);
    expect(isValidCfHandle(null)).toBe(false);
    expect(validateCfHandle("  Tourist ")).toEqual({
      ok: true,
      value: "Tourist",
    });
    expect(validateCfHandle("bad handle")).toEqual({
      ok: false,
      error: CF_HANDLE_ERROR,
    });
    expect(validateCfHandle(12)).toEqual({ ok: false, error: CF_HANDLE_ERROR });
  });

  it("normalizes matching handles to lowercase and nulls invalid ones", () => {
    expect(normalizeCfHandle("  Fefer_Ivan ")).toBe("fefer_ivan");
    expect(normalizeCfHandle("bad handle")).toBeNull();
    expect(normalizeCfHandle(undefined)).toBeNull();
    expect(handlesMatch("Tourist", "tourist")).toBe(true);
    expect(handlesMatch("tourist", "another")).toBe(false);
    expect(handlesMatch("bad handle", "bad handle")).toBe(false);
  });

  it("normalizes handle lists for deterministic queries", () => {
    expect(
      normalizeHandleList(["Tourist", "tourist", "  Alice ", "bad handle", 7, "bob"]),
    ).toEqual(["alice", "bob", "tourist"]);
    expect(normalizeHandleList([])).toEqual([]);
  });
});

describe("contest id normalization", () => {
  it("accepts positive 32-bit integers as numbers or digit strings", () => {
    expect(normalizeContestId(1900)).toBe(1900);
    expect(normalizeContestId(" 1900 ")).toBe(1900);
    expect(normalizeContestId(2_147_483_647)).toBe(2_147_483_647);
  });

  it("rejects zero, negatives, floats, overflow, and junk", () => {
    expect(normalizeContestId(0)).toBeNull();
    expect(normalizeContestId(-5)).toBeNull();
    expect(normalizeContestId(12.5)).toBeNull();
    expect(normalizeContestId("0123")).toBeNull();
    expect(normalizeContestId("abc")).toBeNull();
    expect(normalizeContestId(2_147_483_648)).toBeNull();
    expect(normalizeContestId(Number.NaN)).toBeNull();
    expect(normalizeContestId(null)).toBeNull();
  });
});

describe("permissions and limits", () => {
  it("checks roles and owner-only management/leave rules", () => {
    expect(isWatchRoomRole("owner")).toBe(true);
    expect(isWatchRoomRole("member")).toBe(true);
    expect(isWatchRoomRole("admin")).toBe(false);
    expect(isRoomOwner("owner")).toBe(true);
    expect(isRoomOwner("member")).toBe(false);
    expect(canManageRoom("owner")).toBe(true);
    expect(canManageRoom("member")).toBe(false);
    expect(canManageRoom(null)).toBe(false);
    expect(canLeaveRoom("member")).toBe(true);
    expect(canLeaveRoom("owner")).toBe(false);
  });

  it("enforces member and owned-room caps", () => {
    expect(isRoomFull(19)).toBe(false);
    expect(isRoomFull(20)).toBe(true);
    expect(isRoomFull(Number.NaN)).toBe(false);
    expect(hasReachedOwnedRoomLimit(9)).toBe(false);
    expect(hasReachedOwnedRoomLimit(10)).toBe(true);
    expect(hasReachedOwnedRoomLimit(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("evaluates join eligibility with idempotent rejoin, capacity, and handle dedupe", () => {
    expect(
      checkJoinEligibility({
        memberCount: 20,
        alreadyMember: true,
        duplicateHandle: true,
      }),
    ).toEqual({ ok: true });
    expect(
      checkJoinEligibility({
        memberCount: 5,
        alreadyMember: false,
        duplicateHandle: false,
      }),
    ).toEqual({ ok: true });
    expect(
      checkJoinEligibility({
        memberCount: 20,
        alreadyMember: false,
        duplicateHandle: false,
      }),
    ).toMatchObject({ ok: false, code: "room_full" });
    expect(
      checkJoinEligibility({
        memberCount: 5,
        alreadyMember: false,
        duplicateHandle: true,
      }),
    ).toEqual({
      ok: false,
      code: "handle_taken",
      error: DUPLICATE_HANDLE_ERROR,
    });
    expect(DUPLICATE_HANDLE_ERROR).toBe(
      "This Codeforces handle is already in the room",
    );
  });
});

describe("URL helpers", () => {
  it("builds room and invite paths and absolute invite URLs", () => {
    expect(watchRoomPath("ABCDEFGH2")).toBe("/watch/ABCDEFGH2");
    expect(watchRoomInvitePath("ABCDEFGH2")).toBe("/watch/join/ABCDEFGH2");
    expect(watchRoomInviteUrl("ABCDEFGH2", "https://contestradar.vercel.app/")).toBe(
      "https://contestradar.vercel.app/watch/join/ABCDEFGH2",
    );
    expect(watchRoomInviteUrl("ABCDEFGH2", "")).toBe(
      "/watch/join/ABCDEFGH2",
    );
    expect(watchRoomInviteUrl("ABCDEFGH2", null)).toBe(
      "/watch/join/ABCDEFGH2",
    );
  });
});

describe("timestamps and room status", () => {
  const start = "2026-12-17T14:00:00.000Z";
  const end = "2026-12-17T16:00:00.000Z";

  it("parses timestamps defensively", () => {
    expect(toTimestampMs(start)).toBe(Date.parse(start));
    expect(toTimestampMs(new Date(start))).toBe(Date.parse(start));
    expect(toTimestampMs(1000)).toBe(1000);
    expect(toTimestampMs("not a date")).toBeNull();
    expect(toTimestampMs(new Date("invalid"))).toBeNull();
    expect(toTimestampMs(null)).toBeNull();
  });

  it("derives upcoming/live/ended from contest start and end", () => {
    expect(getWatchRoomStatus(start, end, new Date("2026-12-17T13:59:59Z"))).toBe(
      "upcoming",
    );
    expect(getWatchRoomStatus(start, end, new Date("2026-12-17T14:00:00Z"))).toBe(
      "live",
    );
    expect(getWatchRoomStatus(start, end, new Date("2026-12-17T15:30:00Z"))).toBe(
      "live",
    );
    expect(getWatchRoomStatus(start, end, new Date("2026-12-17T16:00:00Z"))).toBe(
      "ended",
    );
    expect(getWatchRoomStatus(start, end, new Date("2026-12-18T00:00:00Z"))).toBe(
      "ended",
    );
  });

  it("handles missing or malformed contest times", () => {
    expect(getWatchRoomStatus(null, end, new Date("2026-12-17T13:00:00Z"))).toBe(
      "upcoming",
    );
    expect(getWatchRoomStatus(null, end, new Date("2026-12-17T17:00:00Z"))).toBe(
      "ended",
    );
    expect(getWatchRoomStatus(null, null, new Date(start))).toBe("upcoming");
    expect(getWatchRoomStatus(start, null, new Date("2026-12-17T17:00:00Z"))).toBe(
      "live",
    );
  });

  it("provides status labels", () => {
    expect(roomStatusLabel("upcoming")).toBe("Upcoming");
    expect(roomStatusLabel("live")).toBe("Live");
    expect(roomStatusLabel("ended")).toBe("Ended");
  });
});

describe("countdown and formatting helpers", () => {
  it("formats countdowns from milliseconds", () => {
    expect(formatCountdown(0)).toBe("0s");
    expect(formatCountdown(-5000)).toBe("0s");
    expect(formatCountdown(Number.NaN)).toBe("0s");
    expect(formatCountdown(999)).toBe("0s");
    expect(formatCountdown(45_000)).toBe("45s");
    expect(formatCountdown(65_000)).toBe("1m 05s");
    expect(formatCountdown(3_661_000)).toBe("1h 01m 01s");
    expect(formatCountdown(90_061_000)).toBe("1d 1h 1m");
  });

  it("builds room countdown labels for each status", () => {
    const now = new Date("2026-12-17T13:00:00Z");
    const start = "2026-12-17T14:00:00Z";
    const end = "2026-12-17T16:00:00Z";
    expect(roomCountdownLabel("upcoming", start, end, now)).toBe(
      "Starts in 1h 00m 00s",
    );
    expect(
      roomCountdownLabel("live", start, end, new Date("2026-12-17T15:30:00Z")),
    ).toBe("Live now — ends in 30m 00s");
    expect(roomCountdownLabel("ended", start, end, now)).toBe("Contest ended");
    expect(roomCountdownLabel("live", start, null, now)).toBe("Live now");
    expect(roomCountdownLabel("upcoming", null, end, now)).toBe("Starts soon");
  });

  it("formats problem solve times and points", () => {
    expect(formatProblemTime(0)).toBe("0:00");
    expect(formatProblemTime(83)).toBe("1:23");
    expect(formatProblemTime(3661)).toBe("1:01:01");
    expect(formatProblemTime(null)).toBe("—");
    expect(formatProblemTime(-4)).toBe("—");
    expect(formatProblemTime(Number.NaN)).toBe("—");
    expect(formatPoints(500)).toBe("500");
    expect(formatPoints(123.456)).toBe("123.46");
    expect(formatPoints(Number.POSITIVE_INFINITY)).toBe("0");
    expect(formatPoints(null)).toBe("0");
  });
});

describe("room expiry", () => {
  it("expires 24 hours after the contest ends", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const end = "2026-12-17T12:00:00Z";
    expect(computeRoomExpiresAt(end, now).toISOString()).toBe(
      "2026-12-18T12:00:00.000Z",
    );
  });

  it("keeps recently created rooms alive for at least an hour", () => {
    const now = new Date("2026-12-20T10:00:00Z");
    const oldEnd = "2026-12-01T12:00:00Z";
    expect(computeRoomExpiresAt(oldEnd, now).toISOString()).toBe(
      "2026-12-20T11:00:00.000Z",
    );
  });

  it("falls back to 24 hours when the contest end is missing", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    expect(computeRoomExpiresAt(null, now).toISOString()).toBe(
      "2026-12-18T10:00:00.000Z",
    );
  });
});

describe("polling helpers", () => {
  it("polls live and upcoming rooms every 15 seconds and pauses ended rooms", () => {
    expect(POLL_INTERVAL_LIVE_MS).toBe(15_000);
    expect(POLL_INTERVAL_UPCOMING_MS).toBe(15_000);
    expect(getPollIntervalMs("live")).toBe(15_000);
    expect(getPollIntervalMs("upcoming")).toBe(15_000);
    expect(getPollIntervalMs("ended")).toBeNull();
  });

  it("pauses polling for hidden tabs and ended rooms", () => {
    expect(shouldPausePolling("live", true)).toBe(true);
    expect(shouldPausePolling("live", false)).toBe(false);
    expect(shouldPausePolling("upcoming", false)).toBe(false);
    expect(shouldPausePolling("ended", false)).toBe(true);
  });
});

describe("recent room code storage helpers", () => {
  it("parses stored codes defensively", () => {
    expect(parseRecentRoomCodes(null)).toEqual([]);
    expect(parseRecentRoomCodes("not json")).toEqual([]);
    expect(parseRecentRoomCodes('{"code":"ABCDEFGH2"}')).toEqual([]);
    expect(
      parseRecentRoomCodes('["abcdefgh2","ABCDEFGH2","bad",42,"JKLMNPQRS"]'),
    ).toEqual(["ABCDEFGH2", "JKLMNPQRS"]);
    expect(
      parseRecentRoomCodes('["ABCDEFGH2","JKLMNPQRS"]', 1),
    ).toEqual(["ABCDEFGH2"]);
    expect(parseRecentRoomCodes('["ABCDEFGH2"]', 0)).toEqual([]);
  });

  it("serializes normalized, deduped, bounded lists", () => {
    expect(
      serializeRecentRoomCodes(["abcdefgh2", "ABCDEFGH2", "bad", "jklmnpqrs"], 1),
    ).toBe('["ABCDEFGH2"]');
    expect(serializeRecentRoomCodes(["ABCDEFGH2"], 0)).toBe("[]");
    expect(
      parseRecentRoomCodes(
        serializeRecentRoomCodes(["ABCDEFGH2", "JKLMNPQRS", "PQRSTUVWX"]),
      ),
    ).toEqual(["ABCDEFGH2", "JKLMNPQRS", "PQRSTUVWX"]);
  });

  it("adds codes to the front, dedupes, and ignores invalid values", () => {
    expect(addRecentRoomCode(["JKLMNPQRS", "ABCDEFGH2"], "jklmnpqrs", 2)).toEqual([
      "JKLMNPQRS",
      "ABCDEFGH2",
    ]);
    expect(addRecentRoomCode(["JKLMNPQRS"], "ABCDEFGH2", 2)).toEqual([
      "ABCDEFGH2",
      "JKLMNPQRS",
    ]);
    expect(addRecentRoomCode(["JKLMNPQRS"], "bad", 5)).toEqual(["JKLMNPQRS"]);
  });
});

describe("privacy projections", () => {
  it("projects only public room summary fields", () => {
    const summary = projectPublicRoomSummary({
      title: "  Friday watch party  ",
      contestName: "Codeforces Round 1000",
      contestStart: new Date("2026-12-17T14:00:00.000Z"),
      contestEnd: "2026-12-17T16:00:00.000Z",
      memberCount: "3",
      owner_user_id: 9,
      ownerEmail: "owner@example.com",
      members: [{ cfHandle: "tourist", email: "t@example.com" }],
      code: "ABCDEFGH2",
    });
    expect(summary).toEqual({
      title: "Friday watch party",
      contestName: "Codeforces Round 1000",
      contestStart: "2026-12-17T14:00:00.000Z",
      contestEnd: "2026-12-17T16:00:00.000Z",
      memberCount: 3,
    });
    expect(Object.keys(summary).sort()).toEqual([
      "contestEnd",
      "contestName",
      "contestStart",
      "memberCount",
      "title",
    ]);
    expect(JSON.stringify(summary)).not.toContain("example.com");
    expect(JSON.stringify(summary)).not.toContain("tourist");
  });

  it("uses safe defaults for missing or malformed summary fields", () => {
    expect(projectPublicRoomSummary({})).toEqual({
      title: "Watch room",
      contestName: "Codeforces contest",
      contestStart: null,
      contestEnd: null,
      memberCount: 0,
    });
    expect(
      projectPublicRoomSummary({
        title: " ",
        contest_name: "Round",
        contest_start: "not a date",
        member_count: -2,
      }),
    ).toMatchObject({
      title: "Watch room",
      contestName: "Round",
      contestStart: null,
      memberCount: 0,
    });
  });

  it("sanitizes member rows without leaking emails or user ids", () => {
    const row = sanitizeRoomMemberRow(
      {
        user_id: 77,
        cf_handle: "  Tourist ",
        email: "secret@example.com",
        role: "owner",
        joined_at: new Date("2026-12-17T10:00:00.000Z"),
        extra: "drop me",
      },
      { isSelf: true },
    );
    expect(row).toEqual({
      cfHandle: "tourist",
      role: "owner",
      joinedAt: "2026-12-17T10:00:00.000Z",
      isSelf: true,
    });
    expect(Object.keys(row).sort()).toEqual([
      "cfHandle",
      "isSelf",
      "joinedAt",
      "role",
    ]);
    expect(JSON.stringify(row)).not.toContain("secret@example.com");
    expect(JSON.stringify(row)).not.toContain("77");
  });

  it("defaults unknown roles and malformed dates safely", () => {
    expect(
      sanitizeRoomMemberRow({
        cfHandle: "Alice",
        role: "admin",
        joinedAt: "bogus",
        isSelf: true,
      }),
    ).toEqual({
      cfHandle: "alice",
      role: "member",
      joinedAt: null,
      isSelf: true,
    });
  });
});

describe("hub room ordering", () => {
  const now = new Date("2026-12-17T15:00:00Z");

  it("orders live, then upcoming, then ended rooms", () => {
    const rooms = [
      {
        id: "ended-old",
        contestStart: "2026-12-15T14:00:00Z",
        contestEnd: "2026-12-15T16:00:00Z",
      },
      {
        id: "upcoming-later",
        contestStart: "2026-12-19T14:00:00Z",
        contestEnd: "2026-12-19T16:00:00Z",
      },
      {
        id: "live",
        contestStart: "2026-12-17T14:00:00Z",
        contestEnd: "2026-12-17T16:00:00Z",
      },
      {
        id: "upcoming-sooner",
        contestStart: "2026-12-18T14:00:00Z",
        contestEnd: "2026-12-18T16:00:00Z",
      },
      {
        id: "ended-recent",
        contestStart: "2026-12-16T14:00:00Z",
        contestEnd: "2026-12-16T16:00:00Z",
      },
    ];
    expect(sortWatchRoomsByActivity(rooms, now).map((room) => room.id)).toEqual([
      "live",
      "upcoming-sooner",
      "upcoming-later",
      "ended-recent",
      "ended-old",
    ]);
  });
});
