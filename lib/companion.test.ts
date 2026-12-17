import { describe, expect, it } from "vitest";
import { PLATFORM_META, type Contest, type PlatformKey } from "./contestTypes";
import {
  COMPANION_CHECKLIST_STORAGE_KEY,
  COMPANION_DAILY_SCOPE,
  COMPANION_MAX_AGENDA_ITEMS,
  COMPANION_MAX_SNAPSHOT_CONTESTS,
  COMPANION_SNAPSHOT_STALE_MS,
  COMPANION_SNAPSHOT_STORAGE_KEY,
  COMPANION_TIMEZONE_COOKIE,
  MAX_CHECKLIST_ITEMS,
  MAX_CUSTOM_ITEM_LENGTH,
  addChecklistCustomItem,
  buildChecklist,
  buildCompanionContestHref,
  buildCompanionContestIcs,
  buildCompanionGoogleCalendarUrl,
  buildCompanionIcsFilename,
  buildCompanionSchedule,
  buildScheduleStatusNotice,
  checklistProgress,
  checklistScopeKey,
  classifyCompanionStatus,
  companionContestKey,
  companionDayKey,
  deleteChecklistCustomItem,
  formatAgendaDayHeading,
  formatCompanionDate,
  formatCompanionTime,
  formatCompanionTimeRange,
  formatDurationShort,
  formatSnapshotAge,
  formatSnapshotSavedAt,
  formatTimeRemaining,
  formatTodayLabel,
  getChecklistItems,
  getChecklistScope,
  getInstallUiState,
  groupCompanionByDay,
  isSnapshotStale,
  isStandaloneDisplay,
  isValidCompanionContest,
  normalizeCompanionContest,
  parseChecklistStore,
  parseScheduleSnapshot,
  parseTimeZoneCookie,
  resetChecklistScope,
  resolveCompanionTimeZone,
  serializeChecklistStore,
  serializeScheduleSnapshot,
  setChecklistScope,
  toggleChecklistItem,
  toggleChecklistItemState,
  validateCustomChecklistItem,
} from "./companion";

const NOW = Date.parse("2026-12-16T10:00:00.000Z"); // 15:30 IST, 10:00 UTC
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const IST = "Asia/Kolkata";
const UTC = "UTC";

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function makeContest(
  platformKey: PlatformKey,
  id: string | number,
  overrides: Partial<Contest> = {},
): Contest {
  const startTime = overrides.startTime ?? iso(NOW + HOUR);
  const endTime =
    overrides.endTime ?? iso(Date.parse(startTime) + HOUR);
  return {
    id,
    name: overrides.name ?? `${PLATFORM_META[platformKey].name} Round ${id}`,
    platform: overrides.platform ?? PLATFORM_META[platformKey].name,
    platformKey,
    startTime,
    endTime,
    duration: overrides.duration ?? 60,
    type: overrides.type ?? "Contest",
    ...(overrides.description ? { description: overrides.description } : {}),
    url: overrides.url ?? "https://example.com/contest",
    phase: overrides.phase ?? "BEFORE",
    isRegistrationOpen: overrides.isRegistrationOpen ?? true,
  };
}

function scheduleContest(
  id: string | number,
  startOffsetMs: number,
  durationMs = 2 * HOUR,
  overrides: Partial<Contest> = {},
): Contest {
  return makeContest("codeforces", id, {
    startTime: iso(NOW + startOffsetMs),
    endTime: iso(NOW + startOffsetMs + durationMs),
    duration: Math.round(durationMs / MINUTE),
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/* Status classification                                                      */
/* -------------------------------------------------------------------------- */

describe("classifyCompanionStatus", () => {
  it("classifies exact start as live", () => {
    const contest = makeContest("codeforces", 1, {
      startTime: iso(NOW),
      endTime: iso(NOW + HOUR),
    });
    expect(classifyCompanionStatus(contest, NOW, IST)).toBe("live");
  });

  it("classifies exact end as ended", () => {
    const contest = makeContest("codeforces", 1, {
      startTime: iso(NOW - HOUR),
      endTime: iso(NOW),
    });
    expect(classifyCompanionStatus(contest, NOW, IST)).toBe("ended");
  });

  it("keeps a contest live right before its end", () => {
    const contest = makeContest("codeforces", 1, {
      startTime: iso(NOW - HOUR),
      endTime: iso(NOW + 1),
    });
    expect(classifyCompanionStatus(contest, NOW, IST)).toBe("live");
  });

  it("classifies a later contest on the same local day as today", () => {
    const contest = makeContest("codeforces", 1, {
      startTime: iso(NOW + 2 * HOUR),
      endTime: iso(NOW + 4 * HOUR),
    });
    expect(classifyCompanionStatus(contest, NOW, IST)).toBe("today");
  });

  it("uses the local timezone day boundary, not UTC", () => {
    // 18:20 UTC is 23:50 IST on Dec 16; +20m crosses IST midnight while
    // remaining the same UTC calendar day.
    const now = Date.parse("2026-12-16T18:20:00.000Z");
    const sameIstDay = makeContest("codeforces", 1, {
      startTime: iso(now + 5 * MINUTE),
      endTime: iso(now + HOUR),
    });
    const nextIstDay = makeContest("codeforces", 2, {
      startTime: iso(now + 20 * MINUTE),
      endTime: iso(now + HOUR),
    });
    expect(classifyCompanionStatus(sameIstDay, now, IST)).toBe("today");
    expect(classifyCompanionStatus(nextIstDay, now, IST)).toBe("upcoming");
  });

  it("classifies a future contest on another day within 7 days as upcoming", () => {
    const contest = makeContest("codeforces", 1, {
      startTime: iso(NOW + 2 * DAY),
      endTime: iso(NOW + 2 * DAY + HOUR),
    });
    expect(classifyCompanionStatus(contest, NOW, IST)).toBe("upcoming");
  });

  it("includes exactly 7 days ahead as upcoming and 1ms beyond as later", () => {
    const boundary = makeContest("codeforces", 1, {
      startTime: iso(NOW + 7 * DAY),
      endTime: iso(NOW + 7 * DAY + HOUR),
    });
    const beyond = makeContest("codeforces", 2, {
      startTime: iso(NOW + 7 * DAY + 1),
      endTime: iso(NOW + 7 * DAY + HOUR),
    });
    expect(classifyCompanionStatus(boundary, NOW, IST)).toBe("upcoming");
    expect(classifyCompanionStatus(beyond, NOW, IST)).toBe("later");
  });

  it("returns null for malformed timestamps or end <= start", () => {
    const bad = makeContest("codeforces", 1, {
      startTime: "not-a-date",
      endTime: iso(NOW + HOUR),
    });
    const reversed = makeContest("codeforces", 2, {
      startTime: iso(NOW + HOUR),
      endTime: iso(NOW),
    });
    const zero = makeContest("codeforces", 3, {
      startTime: iso(NOW),
      endTime: iso(NOW),
    });
    expect(classifyCompanionStatus(bad, NOW, IST)).toBeNull();
    expect(classifyCompanionStatus(reversed, NOW, IST)).toBeNull();
    expect(classifyCompanionStatus(zero, NOW, IST)).toBeNull();
  });

  it("falls back to the default timezone for invalid timezone input", () => {
    const contest = makeContest("codeforces", 1, {
      startTime: iso(NOW + 2 * HOUR),
      endTime: iso(NOW + 4 * HOUR),
    });
    expect(classifyCompanionStatus(contest, NOW, "Mars/Olympus")).toBe("today");
  });
});

/* -------------------------------------------------------------------------- */
/* Schedule building                                                          */
/* -------------------------------------------------------------------------- */

describe("buildCompanionSchedule", () => {
  it("separates live, today, and upcoming and drops ended/later contests", () => {
    const contests = [
      scheduleContest("ended", -4 * HOUR, HOUR),
      scheduleContest("live", -HOUR, 2 * HOUR),
      scheduleContest("today", 3 * HOUR),
      scheduleContest("tomorrow", DAY + HOUR),
      scheduleContest("later", 9 * DAY),
    ];
    const schedule = buildCompanionSchedule(contests, { now: NOW, timeZone: IST });

    expect(schedule.live.map((entry) => entry.key)).toEqual(["codeforces:live"]);
    expect(schedule.today.map((entry) => entry.key)).toEqual(["codeforces:today"]);
    expect(schedule.upcoming.map((entry) => entry.key)).toEqual([
      "codeforces:tomorrow",
    ]);
    expect(schedule.totalCount).toBe(3);
    expect(schedule.timeline.map((entry) => entry.key)).toEqual([
      "codeforces:live",
      "codeforces:today",
      "codeforces:tomorrow",
    ]);
  });

  it("sorts entries chronologically by start time with end/key tie-breakers", () => {
    const contests = [
      scheduleContest("c", DAY + 4 * HOUR),
      makeContest("atcoder", "b", {
        startTime: iso(NOW + DAY + 2 * HOUR),
        endTime: iso(NOW + DAY + 5 * HOUR),
      }),
      scheduleContest("a", DAY + 2 * HOUR),
      scheduleContest("d", DAY + 2 * HOUR, 3 * HOUR),
    ];
    const schedule = buildCompanionSchedule(contests, { now: NOW, timeZone: IST });
    expect(schedule.timeline.map((entry) => entry.key)).toEqual([
      "codeforces:a",
      "atcoder:b",
      "codeforces:d",
      "codeforces:c",
    ]);
  });

  it("caps the timeline at 20 items and reports truncation", () => {
    const contests = Array.from({ length: 25 }, (_, index) =>
      scheduleContest(`c${index}`, DAY + index * HOUR),
    );
    const schedule = buildCompanionSchedule(contests, { now: NOW, timeZone: UTC });
    expect(schedule.timeline).toHaveLength(COMPANION_MAX_AGENDA_ITEMS);
    expect(schedule.totalCount).toBe(25);
    expect(schedule.truncated).toBe(true);
    expect(schedule.timeline[0].key).toBe("codeforces:c0");
    expect(schedule.timeline[19].key).toBe("codeforces:c19");
  });

  it("respects an explicit limit and clamps it", () => {
    const contests = Array.from({ length: 5 }, (_, index) =>
      scheduleContest(`c${index}`, DAY + index * HOUR),
    );
    expect(
      buildCompanionSchedule(contests, { now: NOW, limit: 2 }).timeline,
    ).toHaveLength(2);
    expect(
      buildCompanionSchedule(contests, { now: NOW, limit: 999 }).timeline.length,
    ).toBeLessThanOrEqual(COMPANION_MAX_AGENDA_ITEMS);
  });

  it("computes nextUp as the earliest not-started contest and primary with live priority", () => {
    const contests = [
      scheduleContest("laterToday", 2 * HOUR),
      scheduleContest("live", -HOUR, 2 * HOUR),
      scheduleContest("tomorrow", DAY),
    ];
    const schedule = buildCompanionSchedule(contests, { now: NOW, timeZone: IST });
    expect(schedule.nextUp?.key).toBe("codeforces:laterToday");
    expect(schedule.primary?.key).toBe("codeforces:live");

    const withoutLive = buildCompanionSchedule(
      contests.filter((contest) => contest.id !== "live"),
      { now: NOW, timeZone: IST },
    );
    expect(withoutLive.primary?.key).toBe("codeforces:laterToday");
  });

  it("returns null nextUp and primary when there are no eligible contests", () => {
    const schedule = buildCompanionSchedule(
      [scheduleContest("ended", -3 * HOUR, HOUR), scheduleContest("later", 10 * DAY)],
      { now: NOW, timeZone: IST },
    );
    expect(schedule.timeline).toEqual([]);
    expect(schedule.nextUp).toBeNull();
    expect(schedule.primary).toBeNull();
    expect(schedule.truncated).toBe(false);
    expect(schedule.totalCount).toBe(0);
  });

  it("handles empty, null, and duplicate input safely", () => {
    expect(buildCompanionSchedule(null, { now: NOW }).totalCount).toBe(0);
    const duplicate = scheduleContest("dup", 5 * HOUR);
    const schedule = buildCompanionSchedule([duplicate, duplicate], {
      now: NOW,
      timeZone: IST,
    });
    expect(schedule.totalCount).toBe(1);
  });

  it("normalizes an invalid timezone to the default and stores day keys", () => {
    const schedule = buildCompanionSchedule([scheduleContest("x", 3 * HOUR)], {
      now: NOW,
      timeZone: "Not/AZone",
    });
    expect(schedule.timeZone).toBe("Asia/Kolkata");
    expect(schedule.timeline[0].dayKey).toBe("2026-12-16");
  });
});

/* -------------------------------------------------------------------------- */
/* Formatting + grouping                                                      */
/* -------------------------------------------------------------------------- */

describe("timezone, date, duration, and countdown formatting", () => {
  it("resolves valid and invalid timezones", () => {
    expect(resolveCompanionTimeZone("UTC")).toBe("UTC");
    expect(resolveCompanionTimeZone(" America/New_York ")).toBe(
      "America/New_York",
    );
    expect(resolveCompanionTimeZone("")).toBe("Asia/Kolkata");
    expect(resolveCompanionTimeZone("Invalid/Zone")).toBe("Asia/Kolkata");
    expect(resolveCompanionTimeZone(null)).toBe("Asia/Kolkata");
    expect(resolveCompanionTimeZone(undefined)).toBe("Asia/Kolkata");
  });

  it("parses the timezone cookie and rejects invalid values", () => {
    expect(
      parseTimeZoneCookie(`foo=bar; ${COMPANION_TIMEZONE_COOKIE}=America%2FNew_York; x=1`),
    ).toBe("America/New_York");
    expect(parseTimeZoneCookie(`${COMPANION_TIMEZONE_COOKIE}=UTC`)).toBe("UTC");
    expect(parseTimeZoneCookie(`${COMPANION_TIMEZONE_COOKIE}=Bad%2FZone`)).toBeNull();
    expect(parseTimeZoneCookie(`${COMPANION_TIMEZONE_COOKIE}=%E0%A4%A`)).toBeNull();
    expect(parseTimeZoneCookie("other=1")).toBeNull();
    expect(parseTimeZoneCookie(null)).toBeNull();
  });

  it("formats times in the requested timezone with normalized spacing", () => {
    expect(formatCompanionTime(NOW, IST)).toBe("3:30 PM");
    expect(formatCompanionTime(NOW, UTC)).toBe("10:00 AM");
    expect(formatCompanionTime("2026-07-01T12:00:00.000Z", "America/New_York")).toBe(
      "8:00 AM",
    );
    expect(formatCompanionTime("nope", UTC)).toBe("Time TBD");
  });

  it("formats dates and today labels in the requested timezone", () => {
    expect(formatCompanionDate(NOW, IST)).toBe("Wed, Dec 16");
    expect(formatCompanionDate("2026-12-16T19:00:00.000Z", IST)).toBe(
      "Thu, Dec 17",
    );
    expect(formatTodayLabel(NOW, UTC)).toBe("Wednesday, December 16");
    expect(formatTodayLabel("bad", UTC)).toBe("Today");
  });

  it("formats same-day and cross-day time ranges", () => {
    expect(
      formatCompanionTimeRange(iso(NOW), iso(NOW + 2 * HOUR), IST),
    ).toBe("3:30 PM – 5:30 PM");
    expect(
      formatCompanionTimeRange(
        "2026-12-16T18:00:00.000Z",
        "2026-12-16T20:00:00.000Z",
        IST,
      ),
    ).toBe("11:30 PM – 1:30 AM (Thu, Dec 17)");
    expect(formatCompanionTimeRange("bad", iso(NOW), IST)).toBe("Time TBD");
  });

  it("formats short durations", () => {
    expect(formatDurationShort(45)).toBe("45m");
    expect(formatDurationShort(60)).toBe("1h");
    expect(formatDurationShort(150)).toBe("2h 30m");
    expect(formatDurationShort(0)).toBe("0m");
    expect(formatDurationShort(Number.NaN)).toBe("0m");
  });

  it("computes day keys in a timezone", () => {
    expect(companionDayKey("2026-12-16T18:29:59.000Z", IST)).toBe("2026-12-16");
    expect(companionDayKey("2026-12-16T18:30:00.000Z", IST)).toBe("2026-12-17");
    expect(companionDayKey("bad", IST)).toBeNull();
  });

  it("formats countdowns across boundaries", () => {
    expect(formatTimeRemaining(-5000)).toBe("0s");
    expect(formatTimeRemaining(0)).toBe("0s");
    expect(formatTimeRemaining(999)).toBe("0s");
    expect(formatTimeRemaining(5 * 1000)).toBe("5s");
    expect(formatTimeRemaining(65 * 1000)).toBe("1m 5s");
    expect(formatTimeRemaining(HOUR + 2 * MINUTE + 3 * 1000)).toBe(
      "1h 2m 3s",
    );
    expect(formatTimeRemaining(2 * DAY + 3 * HOUR + 30 * MINUTE)).toBe("2d 3h");
    expect(formatTimeRemaining(Number.NaN)).toBe("0s");
  });

  it("formats agenda day headings relative to today", () => {
    expect(formatAgendaDayHeading(NOW + 2 * HOUR, IST, NOW)).toMatch(
      /^Today · Wed, Dec 16$/,
    );
    expect(formatAgendaDayHeading(NOW + DAY, IST, NOW)).toMatch(
      /^Tomorrow · Thu, Dec 17$/,
    );
    expect(formatAgendaDayHeading(NOW - DAY, IST, NOW)).toMatch(
      /^Yesterday · Tue, Dec 15$/,
    );
    expect(formatAgendaDayHeading(NOW + 3 * DAY, IST, NOW)).toBe("Sat, Dec 19");
    expect(formatAgendaDayHeading("bad", IST, NOW)).toBe("Upcoming");
  });

  it("groups schedule entries by local day, preserving order", () => {
    const contests = [
      scheduleContest("live", -HOUR),
      scheduleContest("today", 3 * HOUR),
      scheduleContest("tomorrowA", DAY),
      scheduleContest("tomorrowB", DAY + 2 * HOUR),
    ];
    const schedule = buildCompanionSchedule(contests, { now: NOW, timeZone: IST });
    const groups = groupCompanionByDay(schedule.timeline, IST, NOW);
    expect(groups).toHaveLength(2);
    expect(groups[0].dayKey).toBe("2026-12-16");
    expect(groups[0].label).toBe("Today · Wed, Dec 16");
    expect(groups[0].entries.map((entry) => entry.key)).toEqual([
      "codeforces:live",
      "codeforces:today",
    ]);
    expect(groups[1].dayKey).toBe("2026-12-17");
    expect(groups[1].label).toBe("Tomorrow · Thu, Dec 17");
    expect(groups[1].entries).toHaveLength(2);
  });
});

/* -------------------------------------------------------------------------- */
/* Checklist                                                                  */
/* -------------------------------------------------------------------------- */

describe("checklist defaults and customization", () => {
  it("builds a generic daily checklist when no contest is provided", () => {
    const items = buildChecklist();
    expect(items).toHaveLength(5);
    expect(items[0]).toMatchObject({ id: "pick", done: false, custom: false });
    expect(items.every((item) => item.done === false && item.custom === false)).toBe(true);
    expect(buildChecklist(null)).toEqual(items);
  });

  it("tails the checklist for Codeforces and AtCoder templates", () => {
    const codeforces = buildChecklist({
      platformKey: "codeforces",
      type: "Div. 2",
      name: "Codeforces Round 1000 (Div. 2)",
    });
    const atcoder = buildChecklist({
      platformKey: "atcoder",
      type: "ABC",
      name: "AtCoder Beginner Contest 410",
    });
    expect(codeforces.map((item) => item.id)).toContain("rules");
    expect(codeforces.find((item) => item.id === "templates")?.label).toBe(
      "Pre-write DSU/segment tree templates",
    );
    expect(atcoder.find((item) => item.id === "templates")?.label).toBe(
      "Pre-write DSU/segment tree templates",
    );
  });

  it("adds a Kotlin-specific item for Kotlin rounds", () => {
    const items = buildChecklist({
      platformKey: "codeforces",
      type: "Kotlin",
      name: "Codeforces Kotlin Heroes",
    });
    expect(items.some((item) => item.id === "kotlin")).toBe(true);
    expect(items).toHaveLength(7);
  });

  it("tailors LeetCode, CodeChef, and HackerRank items from name/type", () => {
    const leetcode = buildChecklist({
      platformKey: "leetcode",
      type: "Biweekly",
      name: "LeetCode Biweekly Contest 150",
    });
    expect(leetcode.find((item) => item.id === "patterns")?.label).toMatch(/Biweekly/);

    const codechef = buildChecklist({
      platformKey: "codechef",
      type: "Starters",
      name: "Starters 200",
    });
    expect(codechef.find((item) => item.id === "io")?.label).toMatch(/Starters/);

    const hackerrank = buildChecklist({
      platformKey: "hackerrank",
      type: "Contest",
      name: "HackerRank December Contest",
    });
    expect(hackerrank.find((item) => item.id === "sql-ml")?.label).toBe(
      "Check SQL/ML environment and sample test runner",
    );

    const sql = buildChecklist({
      platformKey: "hackerrank",
      type: "Rated",
      name: "SQL Advanced Challenge",
    });
    expect(sql.find((item) => item.id === "sql-ml")?.label).toMatch(/SQL environment/);
  });

  it("validates custom item labels", () => {
    expect(validateCustomChecklistItem("  Charge headphones  ")).toEqual({
      ok: true,
      value: "Charge headphones",
    });
    expect(validateCustomChecklistItem("")).toEqual({
      ok: false,
      error: "Enter a checklist item.",
    });
    expect(validateCustomChecklistItem("   ")).toEqual({
      ok: false,
      error: "Enter a checklist item.",
    });
    expect(validateCustomChecklistItem("a".repeat(MAX_CUSTOM_ITEM_LENGTH))).toEqual({
      ok: true,
      value: "a".repeat(MAX_CUSTOM_ITEM_LENGTH),
    });
    expect(
      validateCustomChecklistItem("a".repeat(MAX_CUSTOM_ITEM_LENGTH + 1)),
    ).toEqual({
      ok: false,
      error: `Keep it to ${MAX_CUSTOM_ITEM_LENGTH} characters or fewer.`,
    });
  });

  it("toggles item state purely and keeps done sorted", () => {
    const initial = { done: [], custom: [] };
    const afterA = toggleChecklistItemState(initial, "rules");
    expect(afterA.done).toEqual(["rules"]);
    const afterB = toggleChecklistItemState(afterA, "setup");
    expect(afterB.done).toEqual(["rules", "setup"]);
    const toggledOff = toggleChecklistItemState(afterB, "rules");
    expect(toggledOff.done).toEqual(["setup"]);
    expect(initial.done).toEqual([]);
  });

  it("adds, deduplicates IDs for, and deletes custom items", () => {
    const baseCount = 6;
    let raw = "{}";
    const first = addChecklistCustomItem(raw, "codeforces:1", baseCount, "Charge headphones");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    raw = first.raw;
    expect(first.item).toMatchObject({
      id: "custom-charge-headphones",
      label: "Charge headphones",
      done: false,
      custom: true,
    });

    const second = addChecklistCustomItem(raw, "codeforces:1", baseCount, "Charge headphones");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.item.id).toBe("custom-charge-headphones-2");
    raw = second.raw;

    raw = toggleChecklistItem(raw, "codeforces:1", first.item.id);
    let state = getChecklistScope(parseChecklistStore(raw), "codeforces:1");
    expect(state.done).toContain(first.item.id);
    expect(state.custom).toHaveLength(2);

    raw = deleteChecklistCustomItem(raw, "codeforces:1", first.item.id);
    state = getChecklistScope(parseChecklistStore(raw), "codeforces:1");
    expect(state.custom.map((item) => item.id)).toEqual([second.item.id]);
    expect(state.done).not.toContain(first.item.id);
  });

  it("rejects invalid custom items and enforces the 20-item cap", () => {
    const empty = addChecklistCustomItem("{}", "daily", 5, "   ");
    expect(empty).toEqual({ ok: false, error: "Enter a checklist item." });

    let raw = "{}";
    for (let index = 0; index < MAX_CHECKLIST_ITEMS - 5; index += 1) {
      const result = addChecklistCustomItem(raw, "daily", 5, `Item ${index}`);
      expect(result.ok).toBe(true);
      if (result.ok) raw = result.raw;
    }
    const overflow = addChecklistCustomItem(raw, "daily", 5, "One too many");
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) expect(overflow.error).toMatch(/Checklist is full/);

    const parsed = parseChecklistStore(raw);
    const defaults = buildChecklist();
    const items = getChecklistItems(defaults, getChecklistScope(parsed, "daily"));
    expect(items).toHaveLength(MAX_CHECKLIST_ITEMS);
  });

  it("resets only the target scope", () => {
    let raw = toggleChecklistItem("{}", "daily", "pick");
    raw = toggleChecklistItem(raw, "codeforces:1", "rules");
    const reset = resetChecklistScope(raw, "codeforces:1");
    const store = parseChecklistStore(reset);
    expect(store["codeforces:1"]).toBeUndefined();
    expect(store.daily.done).toEqual(["pick"]);
    expect(resetChecklistScope("not json", "daily")).toBe("{}");
  });

  it("computes scope keys and progress percentages", () => {
    expect(checklistScopeKey()).toBe(COMPANION_DAILY_SCOPE);
    expect(checklistScopeKey(null)).toBe("daily");
    expect(checklistScopeKey({ platformKey: "codeforces", id: 42 })).toBe(
      "codeforces:42",
    );
    expect(
      checklistProgress([
        { id: "a", label: "A", done: true, custom: false },
        { id: "b", label: "B", done: false, custom: false },
      ]),
    ).toEqual({ done: 1, total: 2, percent: 50 });
    expect(checklistProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
    expect(
      checklistProgress([
        { id: "a", label: "A", done: true, custom: false },
        { id: "b", label: "B", done: true, custom: false },
        { id: "c", label: "C", done: true, custom: false },
      ]),
    ).toEqual({ done: 3, total: 3, percent: 100 });
  });

  it("parses malformed checklist storage safely", () => {
    expect(parseChecklistStore(null)).toEqual({});
    expect(parseChecklistStore("")).toEqual({});
    expect(parseChecklistStore("{bad json")).toEqual({});
    expect(parseChecklistStore("[]")).toEqual({});
    expect(parseChecklistStore('"text"')).toEqual({});
    expect(parseChecklistStore('{"daily": 5}')).toEqual({});
    expect(
      parseChecklistStore(
        JSON.stringify({
          "codeforces:1": {
            done: ["rules", "rules", 5, ""],
            custom: [
              { id: "c1", label: "  Custom one  " },
              { id: "c1", label: "Duplicate id" },
              { id: "", label: "   " },
              { id: "bad", label: "x".repeat(MAX_CUSTOM_ITEM_LENGTH + 1) },
              "not an object",
            ],
          },
          badScope: { done: "nope", custom: "nope" },
        }),
      ),
    ).toEqual({
      "codeforces:1": {
        done: ["rules"],
        custom: [{ id: "c1", label: "Custom one" }],
      },
    });
  });

  it("round-trips storage and supports raw toggle/add/delete helpers", () => {
    expect(COMPANION_CHECKLIST_STORAGE_KEY).toBe(
      "contestradar:companion:checklists:v1",
    );
    let raw = toggleChecklistItem("malformed", "daily", "rules");
    expect(raw).toBe('{"daily":{"done":["rules"],"custom":[]}}');
    raw = toggleChecklistItem(raw, "daily", "rules");
    expect(raw).toBe("{}");

    const added = addChecklistCustomItem("{}", "daily", 5, "Stretch wrists");
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.raw).toContain("custom-stretch-wrists");
    expect(added.state.done).toEqual([]);
    expect(added.state.custom).toEqual([
      { id: "custom-stretch-wrists", label: "Stretch wrists" },
    ]);

    const removedMissing = deleteChecklistCustomItem(added.raw, "daily", "nope");
    expect(parseChecklistStore(removedMissing).daily.custom).toHaveLength(1);
  });

  it("merges defaults with custom items and done flags via getChecklistItems/setChecklistScope", () => {
    const defaults = buildChecklist();
    let store = setChecklistScope({}, "daily", {
      done: ["warmup", "custom-x"],
      custom: [{ id: "custom-x", label: "Custom X" }],
    });
    const items = getChecklistItems(defaults, getChecklistScope(store, "daily"));
    expect(items.find((item) => item.id === "warmup")?.done).toBe(true);
    expect(items.find((item) => item.id === "custom-x")).toEqual({
      id: "custom-x",
      label: "Custom X",
      done: true,
      custom: true,
    });
    expect(items.find((item) => item.id === "pick")?.done).toBe(false);

    store = setChecklistScope(store, "daily", { done: [], custom: [] });
    expect(store).toEqual({});
    expect(serializeChecklistStore(parseChecklistStore(serializeChecklistStore(store)))).toBe(
      "{}",
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Snapshot                                                                   */
/* -------------------------------------------------------------------------- */

describe("offline schedule snapshot", () => {
  it("serializes only trimmed, valid, sorted contests and caps at 30", () => {
    expect(COMPANION_SNAPSHOT_STORAGE_KEY).toBe(
      "contestradar:companion:schedule:v1",
    );
    const contests = Array.from({ length: 35 }, (_, index) =>
      makeContest("codeforces", `c${index}`, {
        startTime: iso(NOW + (40 - index) * HOUR),
        endTime: iso(NOW + (41 - index) * HOUR),
        description: "Round description",
      }),
    );
    const raw = serializeScheduleSnapshot(contests, NOW);
    const parsed = JSON.parse(raw) as {
      version: number;
      savedAt: string;
      contests: Array<Record<string, unknown>>;
    };
    expect(parsed.version).toBe(1);
    expect(parsed.savedAt).toBe(iso(NOW));
    expect(parsed.contests).toHaveLength(COMPANION_MAX_SNAPSHOT_CONTESTS);
    expect(parsed.contests[0].id).toBe("c34");
    expect(parsed.contests[0]).toMatchObject({
      platform: "Codeforces",
      platformKey: "codeforces",
      description: "Round description",
      phase: "BEFORE",
      isRegistrationOpen: true,
    });
    expect(parsed.contests[0]).not.toHaveProperty("difficulty");
    expect(parsed.contests[0]).not.toHaveProperty("participants");
  });

  it("round-trips a snapshot through parse", () => {
    const contest = makeContest("leetcode", "weekly-450", {
      name: "Weekly Contest 450",
      type: "Weekly",
    });
    const raw = serializeScheduleSnapshot([contest], NOW, 5);
    const parsed = parseScheduleSnapshot(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.savedAt).toBe(iso(NOW));
    expect(parsed?.contests).toHaveLength(1);
    expect(parsed?.contests[0]).toMatchObject({
      id: "weekly-450",
      name: "Weekly Contest 450",
      platformKey: "leetcode",
      platform: "LeetCode",
      type: "Weekly",
      phase: "BEFORE",
      isRegistrationOpen: true,
    });
  });

  it("allows a valid empty snapshot", () => {
    const raw = serializeScheduleSnapshot([], NOW);
    expect(parseScheduleSnapshot(raw)).toEqual({
      version: 1,
      savedAt: iso(NOW),
      contests: [],
    });
  });

  it("returns null for malformed JSON, wrong version, or bad structure", () => {
    expect(parseScheduleSnapshot(null)).toBeNull();
    expect(parseScheduleSnapshot("")).toBeNull();
    expect(parseScheduleSnapshot("{oops")).toBeNull();
    expect(parseScheduleSnapshot("[]")).toBeNull();
    expect(parseScheduleSnapshot("null")).toBeNull();
    expect(
      parseScheduleSnapshot(
        JSON.stringify({ version: 2, savedAt: iso(NOW), contests: [] }),
      ),
    ).toBeNull();
    expect(
      parseScheduleSnapshot(
        JSON.stringify({ version: 1, savedAt: "not-a-date", contests: [] }),
      ),
    ).toBeNull();
    expect(
      parseScheduleSnapshot(
        JSON.stringify({ version: 1, savedAt: iso(NOW), contests: "nope" }),
      ),
    ).toBeNull();
  });

  it("rejects snapshots containing malformed contest entries", () => {
    const valid = normalizeCompanionContest(makeContest("codeforces", 1, {
      startTime: iso(NOW + HOUR),
      endTime: iso(NOW + 2 * HOUR),
    }));
    expect(valid).not.toBeNull();
    if (!valid) return;
    const badEntries: unknown[] = [
      { ...valid, endTime: valid.startTime },
      { ...valid, platformKey: "unknown" },
      { ...valid, platform: "LeetCode" },
      { ...valid, url: "javascript:alert(1)" },
      { ...valid, startTime: "bad" },
      { ...valid, name: "" },
      { ...valid, id: "" },
      "not-an-object",
    ];
    for (const entry of badEntries) {
      const raw = JSON.stringify({
        version: 1,
        savedAt: iso(NOW),
        contests: [entry],
      });
      expect(parseScheduleSnapshot(raw)).toBeNull();
    }
  });

  it("caps parsed stored contests at 30 and defaults optional fields", () => {
    const stored = Array.from({ length: 32 }, (_, index) => ({
      id: index,
      name: `Round ${index}`,
      platform: "Codeforces",
      platformKey: "codeforces",
      startTime: iso(NOW + index * HOUR),
      endTime: iso(NOW + (index + 1) * HOUR),
      duration: 60,
      type: "Div. 2",
      url: "https://codeforces.com/contest/1",
    }));
    const parsed = parseScheduleSnapshot(
      JSON.stringify({ version: 1, savedAt: iso(NOW), contests: stored }),
    );
    expect(parsed?.contests).toHaveLength(30);
    expect(parsed?.contests[0].phase).toBe("BEFORE");
    expect(parsed?.contests[0].isRegistrationOpen).toBe(true);
  });

  it("normalizes and validates contest-like values", () => {
    const candidate = {
      id: "  abc  ",
      name: "  Round  ",
      platform: "Codeforces",
      platformKey: "codeforces",
      startTime: "2026-12-16T11:00:00+00:00",
      endTime: "2026-12-16T13:00:00+00:00",
      duration: 120.4,
      type: " Div. 2 ",
      url: "https://example.com/c",
      extra: "ignored",
    };
    expect(normalizeCompanionContest(candidate)).toMatchObject({
      id: "abc",
      name: "Round",
      platform: "Codeforces",
      platformKey: "codeforces",
      startTime: "2026-12-16T11:00:00.000Z",
      endTime: "2026-12-16T13:00:00.000Z",
      duration: 120,
      type: "Div. 2",
    });
    expect(isValidCompanionContest(candidate)).toBe(true);
    expect(isValidCompanionContest({ ...candidate, duration: -1 })).toBe(false);
    expect(isValidCompanionContest({ ...candidate, url: "ftp://x" })).toBe(false);
    expect(isValidCompanionContest(null)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Stale + notices                                                            */
/* -------------------------------------------------------------------------- */

describe("snapshot freshness and notices", () => {
  it("detects stale snapshots around the threshold", () => {
    expect(COMPANION_SNAPSHOT_STALE_MS).toBe(15 * MINUTE);
    const saved = iso(NOW);
    expect(isSnapshotStale(saved, NOW)).toBe(false);
    expect(isSnapshotStale(saved, NOW + 15 * MINUTE)).toBe(false);
    expect(isSnapshotStale(saved, NOW + 15 * MINUTE + 1)).toBe(true);
    expect(isSnapshotStale(saved, NOW + 10 * MINUTE, 5 * MINUTE)).toBe(true);
    expect(isSnapshotStale("bad", NOW)).toBe(true);
    expect(isSnapshotStale(null, NOW)).toBe(true);
  });

  it("formats snapshot age and saved timestamp", () => {
    const saved = iso(NOW);
    expect(formatSnapshotAge(saved, NOW + 30 * 1000)).toBe("just now");
    expect(formatSnapshotAge(saved, NOW + 5 * MINUTE)).toBe("5m ago");
    expect(formatSnapshotAge(saved, NOW + 2 * HOUR)).toBe("2h ago");
    expect(formatSnapshotAge(saved, NOW + 3 * DAY)).toBe("3d ago");
    expect(formatSnapshotAge("bad", NOW)).toBe("unknown");
    expect(formatSnapshotSavedAt(saved, IST)).toBe("Wed, Dec 16, 3:30 PM IST");
    expect(formatSnapshotSavedAt("bad", IST)).toBe("unknown time");
  });

  it("builds saved, stale, and offline schedule notices", () => {
    const fresh = buildScheduleStatusNotice({
      offline: false,
      usingSnapshot: true,
      savedAt: iso(NOW - 5 * MINUTE),
      nowMs: NOW,
      timeZone: IST,
    });
    expect(fresh?.kind).toBe("saved");
    expect(fresh?.stale).toBe(false);
    expect(fresh?.message).toContain("Showing saved schedule from");
    expect(fresh?.message).toContain("offline or request failed");

    const stale = buildScheduleStatusNotice({
      offline: true,
      usingSnapshot: true,
      savedAt: iso(NOW - HOUR),
      nowMs: NOW,
      timeZone: IST,
    });
    expect(stale?.kind).toBe("stale");
    expect(stale?.stale).toBe(true);
    expect(stale?.message).toContain("Saved 1h ago");

    const offlineLive = buildScheduleStatusNotice({
      offline: true,
      usingSnapshot: false,
      nowMs: NOW,
    });
    expect(offlineLive?.kind).toBe("offline");
    expect(offlineLive?.message).toContain("You're offline");

    expect(
      buildScheduleStatusNotice({
        offline: false,
        usingSnapshot: false,
        nowMs: NOW,
      }),
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* PWA + calendar helpers                                                     */
/* -------------------------------------------------------------------------- */

describe("install prompt helpers", () => {
  it("returns installed, prompt, or manual UI state honestly", () => {
    const installed = getInstallUiState({ installed: true, promptAvailable: true });
    expect(installed.kind).toBe("installed");
    expect(installed.label).toBe("Installed");

    const prompt = getInstallUiState({ installed: false, promptAvailable: true });
    expect(prompt.kind).toBe("prompt");
    expect(prompt.label).toBe("Install app");

    const manual = getInstallUiState({ installed: false, promptAvailable: false });
    expect(manual.kind).toBe("manual");
    expect(manual.hint).toContain("Use your browser menu → Add to Home Screen");
  });

  it("detects standalone display mode from media or iOS flags", () => {
    expect(isStandaloneDisplay({ mediaMatches: true })).toBe(true);
    expect(isStandaloneDisplay({ mediaMatches: false, iosStandalone: true })).toBe(
      true,
    );
    expect(isStandaloneDisplay({ mediaMatches: false })).toBe(false);
  });
});

describe("calendar and link helpers", () => {
  it("builds contest detail paths and keys", () => {
    const contest = makeContest("codeforces", 1000);
    expect(companionContestKey(contest)).toBe("codeforces:1000");
    expect(buildCompanionContestHref(contest)).toBe("/contests/codeforces/1000");
    expect(
      buildCompanionContestHref({ platformKey: "leetcode", id: "weekly-450" }),
    ).toBe("/contests/leetcode/weekly-450");
    expect(
      buildCompanionContestHref({ platformKey: "leetcode", id: "a b/c" }),
    ).toBe("/contests/leetcode/a%20b%2Fc");
  });

  it("builds Google Calendar and .ics helpers from a contest", () => {
    const contest = makeContest("atcoder", "abc410", {
      name: "AtCoder Beginner Contest 410",
      startTime: iso(NOW),
      endTime: iso(NOW + 2 * HOUR),
      url: "https://atcoder.jp/contests/abc410",
    });
    expect(buildCompanionGoogleCalendarUrl(contest)).toContain(
      "https://calendar.google.com/calendar/render?",
    );
    expect(buildCompanionGoogleCalendarUrl(contest)).toContain("AtCoder");
    expect(buildCompanionIcsFilename(contest)).toBe(
      "contestradar-atcoder-abc410.ics",
    );
    expect(buildCompanionIcsFilename({ platformKey: "codechef", id: "a/b c" })).toBe(
      "contestradar-codechef-a-b-c.ics",
    );

    const ics = buildCompanionContestIcs(contest, "20261216T100000Z");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("AtCoder Beginner Contest 410 (AtCoder)");
    expect(ics).toContain("DTSTART:20261216T100000Z");
    expect(ics).toContain("END:VCALENDAR");
  });
});
