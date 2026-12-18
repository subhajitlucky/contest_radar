import { describe, expect, it } from "vitest";
import type { Contest } from "./contestService";
import {
  MAX_BASE_LEAD_MINUTES,
  MAX_LEAD_MINUTES,
  MAX_REMINDER_OFFSETS,
  MIN_LEAD_MINUTES,
  buildWeeklyDigestEmail,
  digestWeekStart,
  dueReminderSlots,
  effectiveLeadMinutes,
  isSnoozed,
  normalizeDigestEnabled,
  normalizePlatformLeadMinutes,
  normalizeReminderOffsetsMinutes,
  normalizeSnoozePreset,
  parseBaseLeadMinutes,
  reminderSlotsFor,
  selectDigestContests,
} from "./alertPreferences";
import { normalizePlatformLeadMinutes as alertsReExport } from "./alerts";

function contest(overrides: Partial<Contest> & { id: string }): Contest {
  return {
    name: `Contest ${overrides.id}`,
    platform: "Codeforces",
    platformKey: "codeforces",
    startTime: "2026-12-16T12:00:00.000Z",
    endTime: "2026-12-16T14:00:00.000Z",
    duration: 120,
    type: "Div. 2",
    difficulty: "Medium",
    participants: 1000,
    description: "A contest",
    url: `https://example.com/contests/${overrides.id}`,
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...overrides,
  };
}

describe("alert preference normalization", () => {
  it("keeps only known platform keys with valid whole-minute lead times", () => {
    expect(
      normalizePlatformLeadMinutes({
        codeforces: 120,
        leetcode: MIN_LEAD_MINUTES,
        hackerrank: MAX_LEAD_MINUTES,
        unknown: 60,
      })
    ).toEqual({
      codeforces: 120,
      leetcode: MIN_LEAD_MINUTES,
      hackerrank: MAX_LEAD_MINUTES,
    });

    expect(
      normalizePlatformLeadMinutes(
        JSON.parse(
          '{"__proto__":30,"constructor":30,"codeforces":60,"leetcode":4,"atcoder":10081,"codechef":30.5,"hackerrank":"60"}'
        )
      )
    ).toEqual({ codeforces: 60 });

    expect(normalizePlatformLeadMinutes('{"leetcode":90}')).toEqual({
      leetcode: 90,
    });
    expect(normalizePlatformLeadMinutes("not json")).toEqual({});
    expect(normalizePlatformLeadMinutes(null)).toEqual({});
    expect(normalizePlatformLeadMinutes(undefined)).toEqual({});
    expect(normalizePlatformLeadMinutes([60])).toEqual({});
    expect(alertsReExport({ codeforces: 45 })).toEqual({ codeforces: 45 });
  });

  it("normalizes reminder offsets to sorted unique valid values capped at three", () => {
    expect(
      normalizeReminderOffsetsMinutes([
        60,
        15,
        5,
        15,
        4,
        10081,
        30.5,
        "30",
        null,
        true,
      ])
    ).toEqual([5, 15, 60]);
    expect(normalizeReminderOffsetsMinutes([60, 30, 15, 5])).toEqual([5, 15, 30]);
    expect(normalizeReminderOffsetsMinutes([5, 10080])).toEqual([5, 10080]);
    expect(normalizeReminderOffsetsMinutes([])).toEqual([]);
    expect(normalizeReminderOffsetsMinutes("15,5")).toEqual([]);
    expect(normalizeReminderOffsetsMinutes(null)).toEqual([]);
    expect(MAX_REMINDER_OFFSETS).toBe(3);
  });

  it("normalizes digest booleans strictly", () => {
    expect(normalizeDigestEnabled(true)).toBe(true);
    expect(normalizeDigestEnabled(false)).toBe(false);
    expect(normalizeDigestEnabled("true")).toBe(false);
    expect(normalizeDigestEnabled(1)).toBe(false);
    expect(normalizeDigestEnabled(null)).toBe(false);
    expect(normalizeDigestEnabled(undefined)).toBe(false);
  });

  it("parses base lead minutes strictly for chat commands", () => {
    expect(parseBaseLeadMinutes("30")).toEqual({ ok: true, minutes: 30 });
    expect(parseBaseLeadMinutes(60)).toEqual({ ok: true, minutes: 60 });
    expect(parseBaseLeadMinutes("5")).toEqual({ ok: true, minutes: 5 });
    expect(parseBaseLeadMinutes(String(MAX_BASE_LEAD_MINUTES))).toEqual({
      ok: true,
      minutes: MAX_BASE_LEAD_MINUTES,
    });

    for (const invalid of ["4", "1441", "30.5", "abc", "", null, undefined, NaN]) {
      const result = parseBaseLeadMinutes(invalid);
      expect(result.ok).toBe(false);
    }
  });
});

describe("snooze presets", () => {
  const now = Date.parse("2026-12-16T00:00:00.000Z");

  it("computes 1h, 1d, and 1w snooze end times", () => {
    const hour = normalizeSnoozePreset("1h", now);
    expect(hour.ok).toBe(true);
    if (hour.ok) {
      expect(hour.snoozedUntil?.toISOString()).toBe("2026-12-16T01:00:00.000Z");
    }

    const day = normalizeSnoozePreset(" 1D ", now);
    expect(day.ok).toBe(true);
    if (day.ok) {
      expect(day.snoozedUntil?.toISOString()).toBe("2026-12-17T00:00:00.000Z");
    }

    const week = normalizeSnoozePreset("1w", now);
    expect(week.ok).toBe(true);
    if (week.ok) {
      expect(week.snoozedUntil?.toISOString()).toBe("2026-12-23T00:00:00.000Z");
    }
  });

  it("clears snooze with clear or off and rejects invalid presets", () => {
    expect(normalizeSnoozePreset("clear", now)).toEqual({
      ok: true,
      snoozedUntil: null,
    });
    expect(normalizeSnoozePreset("off", now)).toEqual({
      ok: true,
      snoozedUntil: null,
    });

    for (const invalid of ["2h", "", "later", null, undefined, 60]) {
      const result = normalizeSnoozePreset(invalid, now);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("1h");
    }
  });

  it("detects active snoozes only while snoozed_until is in the future", () => {
    const future = new Date(now + 60_000).toISOString();
    const past = new Date(now - 60_000).toISOString();

    expect(isSnoozed({ snoozed_until: future }, now)).toBe(true);
    expect(isSnoozed({ snoozed_until: new Date(now + 60_000) }, now)).toBe(true);
    expect(isSnoozed({ snoozed_until: now + 60_000 }, now)).toBe(true);
    expect(isSnoozed({ snoozed_until: past }, now)).toBe(false);
    expect(isSnoozed({ snoozed_until: new Date(now).toISOString() }, now)).toBe(false);
    expect(isSnoozed({ snoozed_until: null }, now)).toBe(false);
    expect(isSnoozed({ snoozed_until: "garbage" }, now)).toBe(false);
    expect(isSnoozed({}, now)).toBe(false);
    expect(isSnoozed(null, now)).toBe(false);
  });
});

describe("effective lead times and reminder slots", () => {
  it("uses a platform override when present and the base lead otherwise", () => {
    const subscription = {
      lead_minutes: 60,
      platform_lead_minutes: { codeforces: 120, leetcode: 5 },
    };

    expect(effectiveLeadMinutes(subscription, "codeforces")).toBe(120);
    expect(effectiveLeadMinutes(subscription, "leetcode")).toBe(5);
    expect(effectiveLeadMinutes(subscription, "atcoder")).toBe(60);
    expect(effectiveLeadMinutes(subscription, "unknown")).toBe(60);
    expect(effectiveLeadMinutes({ lead_minutes: 60 }, "codeforces")).toBe(60);
    expect(
      effectiveLeadMinutes(
        { lead_minutes: 60, platform_lead_minutes: { codeforces: 99999 } },
        "codeforces"
      )
    ).toBe(60);
    expect(effectiveLeadMinutes({ lead_minutes: "nope" }, "codeforces")).toBe(60);
    expect(effectiveLeadMinutes({ lead_minutes: 5000 }, "codeforces")).toBe(1440);
    expect(effectiveLeadMinutes({ lead_minutes: null }, "codeforces")).toBe(60);
  });

  it("builds primary and extra reminder slots with de-duplication", () => {
    expect(reminderSlotsFor(60, [])).toEqual([{ slot: "primary", minutes: 60 }]);
    expect(reminderSlotsFor(60, [15, 5])).toEqual([
      { slot: "primary", minutes: 60 },
      { slot: "offset:5", minutes: 5 },
      { slot: "offset:15", minutes: 15 },
    ]);
    expect(reminderSlotsFor(60, [60, 15, 15])).toEqual([
      { slot: "primary", minutes: 60 },
      { slot: "offset:15", minutes: 15 },
    ]);
    expect(reminderSlotsFor(MAX_LEAD_MINUTES, [])).toEqual([
      { slot: "primary", minutes: MAX_LEAD_MINUTES },
    ]);
  });

  it("returns only reminder slots whose window is currently due", () => {
    const start = "2026-12-16T12:00:00.000Z";
    const startMs = Date.parse(start);
    const minute = 60 * 1000;

    expect(
      dueReminderSlots({
        startTime: start,
        now: startMs - 61 * minute,
        effectiveLeadMinutes: 60,
        reminderOffsetsMinutes: [15, 5],
      })
    ).toEqual([]);

    expect(
      dueReminderSlots({
        startTime: start,
        now: startMs - 60 * minute,
        effectiveLeadMinutes: 60,
        reminderOffsetsMinutes: [15, 5],
      })
    ).toEqual([{ slot: "primary", minutes: 60 }]);

    expect(
      dueReminderSlots({
        startTime: start,
        now: startMs - 10 * minute,
        effectiveLeadMinutes: 60,
        reminderOffsetsMinutes: [15, 5],
      })
    ).toEqual([
      { slot: "primary", minutes: 60 },
      { slot: "offset:15", minutes: 15 },
    ]);

    expect(
      dueReminderSlots({
        startTime: start,
        now: startMs - 3 * minute,
        effectiveLeadMinutes: 60,
        reminderOffsetsMinutes: [15, 5],
      })
    ).toEqual([
      { slot: "primary", minutes: 60 },
      { slot: "offset:5", minutes: 5 },
      { slot: "offset:15", minutes: 15 },
    ]);

    expect(
      dueReminderSlots({
        startTime: start,
        now: startMs,
        effectiveLeadMinutes: 60,
        reminderOffsetsMinutes: [15, 5],
      })
    ).toEqual([]);

    expect(
      dueReminderSlots({
        startTime: start,
        now: startMs - MAX_LEAD_MINUTES * minute,
        effectiveLeadMinutes: MAX_LEAD_MINUTES,
        reminderOffsetsMinutes: [],
      })
    ).toEqual([{ slot: "primary", minutes: MAX_LEAD_MINUTES }]);
  });
});

describe("weekly digest helpers", () => {
  it("computes the UTC Monday that starts the digest week", () => {
    expect(digestWeekStart("2026-12-16T12:00:00.000Z")).toBe("2026-12-14");
    expect(digestWeekStart("2026-12-20T23:59:59.000Z")).toBe("2026-12-14");
    expect(digestWeekStart("2026-12-21T00:00:00.000Z")).toBe("2026-12-21");
    expect(digestWeekStart(new Date("2026-01-01T10:00:00.000Z"))).toBe("2025-12-29");
  });

  it("selects upcoming contests within seven days matching platforms, sorted by start", () => {
    const now = Date.parse("2026-12-16T00:00:00.000Z");
    const contests = [
      contest({
        id: "cf-late",
        startTime: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
      }),
      contest({
        id: "lc-soon",
        platform: "LeetCode",
        platformKey: "leetcode",
        startTime: new Date(now + 60 * 60 * 1000).toISOString(),
      }),
      contest({
        id: "cf-past",
        startTime: new Date(now - 60 * 60 * 1000).toISOString(),
      }),
      contest({
        id: "cf-boundary",
        startTime: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }),
      contest({
        id: "cf-outside",
        startTime: new Date(now + 7 * 24 * 60 * 60 * 1000 + 1000).toISOString(),
      }),
    ];

    expect(
      selectDigestContests(contests, { now }).map((item) => item.id)
    ).toEqual(["lc-soon", "cf-late", "cf-boundary"]);
    expect(
      selectDigestContests(contests, { now, platforms: ["codeforces"] }).map(
        (item) => item.id
      )
    ).toEqual(["cf-late", "cf-boundary"]);
    expect(
      selectDigestContests(contests, { now, windowDays: 0.1 }).map((item) => item.id)
    ).toEqual(["lc-soon"]);
  });

  it("formats a concise plain-text digest with IST times and an unsubscribe link", () => {
    const message = buildWeeklyDigestEmail({
      contests: [
        contest({
          id: "b",
          name: "Late Contest",
          startTime: "2026-12-18T12:00:00.000Z",
          url: "https://example.com/b",
        }),
        contest({
          id: "a",
          name: "Early Contest",
          startTime: "2026-12-16T12:00:00.000Z",
          url: "https://example.com/a",
          duration: 90,
        }),
      ],
      unsubscribeUrl: "https://contestradar.vercel.app/api/alerts/unsubscribe?token=t",
    });

    expect(message.subject).toContain("weekly");
    expect(message.text).toContain("Early Contest (Codeforces)");
    expect(message.text).toContain("Late Contest (Codeforces)");
    expect(message.text).toContain("Starts:");
    expect(message.text).toContain("IST");
    expect(message.text).toContain("1h 30m");
    expect(message.text).toContain("https://example.com/a");
    expect(message.text).toContain(
      "https://contestradar.vercel.app/api/alerts/unsubscribe?token=t"
    );
    expect(message.text.indexOf("Early Contest")).toBeLessThan(
      message.text.indexOf("Late Contest")
    );

    const empty = buildWeeklyDigestEmail({ contests: [] });
    expect(empty.text).toContain("No upcoming contests");
  });

  it("highlights overlapping rounds and a clash-free suggestion in the digest", () => {
    const message = buildWeeklyDigestEmail({
      contests: [
        contest({
          id: "a",
          name: "Round A",
          startTime: "2026-12-16T14:00:00.000Z",
          endTime: "2026-12-16T16:00:00.000Z",
          duration: 120,
        }),
        contest({
          id: "b",
          name: "Round B",
          platform: "LeetCode",
          platformKey: "leetcode",
          startTime: "2026-12-16T15:00:00.000Z",
          endTime: "2026-12-16T16:30:00.000Z",
          duration: 90,
        }),
        contest({
          id: "c",
          name: "Round C",
          startTime: "2026-12-17T14:00:00.000Z",
          endTime: "2026-12-17T16:00:00.000Z",
          duration: 120,
        }),
      ],
    });
    expect(message.text).toContain("Overlapping rounds (1):");
    expect(message.text).toContain("Round A overlaps Round B by 1h");
    expect(message.text).toContain("Clash-free pick (2 of 3)");
  });
});
