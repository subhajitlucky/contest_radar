import {
  PLATFORM_META,
  type Contest,
  type PlatformKey,
} from "./contestTypes";
import {
  contestDurationMinutes,
  contestsOverlap,
  detectClashes,
  filterCalendarContests,
  formatMinutesCompact,
  normalizePlatforms,
} from "./calendarPlan";
import { contestKey } from "./favorites";
import {
  DEFAULT_TIME_ZONE,
  isValidTimeZone,
  timeZoneLabel,
} from "./timezone";

export const TIMEFOLD_MIN_DAYS = 1;
export const TIMEFOLD_MAX_DAYS = 30;
export const TIMEFOLD_WINDOW_OPTIONS = [7, 14, 30] as const;
export const TIMEFOLD_PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export interface TimefoldSleepGuard {
  enabled: boolean;
  startHour: number;
  endHour: number;
}

export interface TimefoldOptions {
  timeZone: string;
  days: number;
  platforms: PlatformKey[];
  weeklyCap: number;
  dailyMinutes: number;
  maxPerDay: number;
  upsolveMinutes: number;
  sleepGuard: TimefoldSleepGuard;
  /** ISO weekday (1 = Monday … 7 = Sunday) with no rounds starting, or null. */
  restDay: number | null;
}

export type TimefoldOptionsInput = Partial<
  Omit<TimefoldOptions, "sleepGuard" | "platforms">
> & {
  platforms?: readonly string[];
  sleepGuard?: Partial<TimefoldSleepGuard>;
};

export const DEFAULT_TIMEFOLD_OPTIONS: TimefoldOptions = {
  timeZone: DEFAULT_TIME_ZONE,
  days: 14,
  platforms: [...TIMEFOLD_PLATFORM_KEYS],
  weeklyCap: 4,
  dailyMinutes: 180,
  maxPerDay: 1,
  upsolveMinutes: 30,
  sleepGuard: { enabled: true, startHour: 23, endHour: 7 },
  restDay: null,
};

export const TIMEFOLD_PRESETS = [
  {
    id: "light",
    label: "Light",
    description: "2 rounds / week · 2h/day · 15m upsolve buffer",
    values: { weeklyCap: 2, dailyMinutes: 120, maxPerDay: 1, upsolveMinutes: 15 },
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "4 rounds / week · 3h/day · 30m upsolve buffer",
    values: { weeklyCap: 4, dailyMinutes: 180, maxPerDay: 1, upsolveMinutes: 30 },
  },
  {
    id: "grind",
    label: "Grind",
    description: "7 rounds / week · 6h/day · up to 2 per day",
    values: { weeklyCap: 7, dailyMinutes: 360, maxPerDay: 2, upsolveMinutes: 45 },
  },
] as const;

function clampInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeTimefoldOptions(
  input: TimefoldOptionsInput = {}
): TimefoldOptions {
  const rawTimeZone =
    typeof input.timeZone === "string" ? input.timeZone.trim() : "";
  const timeZone =
    rawTimeZone && isValidTimeZone(rawTimeZone)
      ? rawTimeZone
      : DEFAULT_TIMEFOLD_OPTIONS.timeZone;

  const normalizedPlatforms = normalizePlatforms(input.platforms);
  const platforms =
    normalizedPlatforms.length > 0
      ? normalizedPlatforms
      : [...TIMEFOLD_PLATFORM_KEYS];

  const sleep = input.sleepGuard ?? {};
  const sleepEnabled =
    typeof sleep.enabled === "boolean"
      ? sleep.enabled
      : DEFAULT_TIMEFOLD_OPTIONS.sleepGuard.enabled;
  const sleepStart = clampInt(
    sleep.startHour,
    DEFAULT_TIMEFOLD_OPTIONS.sleepGuard.startHour,
    0,
    23
  );
  const sleepEnd = clampInt(
    sleep.endHour,
    DEFAULT_TIMEFOLD_OPTIONS.sleepGuard.endHour,
    0,
    23
  );

  const rawRestDay = input.restDay;
  const restDay =
    typeof rawRestDay === "number" &&
    Number.isInteger(rawRestDay) &&
    rawRestDay >= 1 &&
    rawRestDay <= 7
      ? rawRestDay
      : null;

  return {
    timeZone,
    days: clampInt(input.days, DEFAULT_TIMEFOLD_OPTIONS.days, TIMEFOLD_MIN_DAYS, TIMEFOLD_MAX_DAYS),
    platforms,
    weeklyCap: clampInt(input.weeklyCap, DEFAULT_TIMEFOLD_OPTIONS.weeklyCap, 1, 14),
    dailyMinutes: clampInt(input.dailyMinutes, DEFAULT_TIMEFOLD_OPTIONS.dailyMinutes, 30, 720),
    maxPerDay: clampInt(input.maxPerDay, DEFAULT_TIMEFOLD_OPTIONS.maxPerDay, 1, 4),
    upsolveMinutes: clampInt(input.upsolveMinutes, DEFAULT_TIMEFOLD_OPTIONS.upsolveMinutes, 0, 120),
    sleepGuard: {
      enabled: sleepEnabled,
      startHour: sleepStart,
      endHour: sleepEnd,
    },
    restDay,
  };
}

/* -------------------------------------------------------------------------- */
/* Local time helpers                                                         */
/* -------------------------------------------------------------------------- */

const WEEKDAY_TO_ISO: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export interface TimefoldLocalParts {
  dayKey: string;
  weekKey: string;
  weekday: number;
  hour: number;
  minute: number;
  minutesOfDay: number;
}

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = partsFormatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  partsFormatterCache.set(timeZone, formatter);
  return formatter;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function weekKeyFromDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - (weekday - 1));
  return date.toISOString().slice(0, 10);
}

export function getTimefoldLocalParts(
  timestamp: string | number,
  timeZone: string
): TimefoldLocalParts | null {
  const ms = typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  if (!Number.isFinite(ms)) return null;

  const parts = getPartsFormatter(timeZone).formatToParts(new Date(ms));
  const lookup = new Map(parts.map((part) => [part.type, part.value]));
  const year = Number(lookup.get("year"));
  const month = Number(lookup.get("month"));
  const day = Number(lookup.get("day"));
  const rawHour = Number(lookup.get("hour"));
  const minute = Number(lookup.get("minute"));
  const weekday = WEEKDAY_TO_ISO[lookup.get("weekday") ?? ""] ?? 1;
  if (![year, month, day, rawHour, minute].every(Number.isFinite)) return null;

  const hour = rawHour === 24 ? 0 : rawHour;
  const dayKey = `${year}-${pad2(month)}-${pad2(day)}`;
  return {
    dayKey,
    weekKey: weekKeyFromDayKey(dayKey),
    weekday,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
  };
}

export function formatTimefoldTime(
  timestamp: string | number,
  timeZone: string
): string {
  const ms = typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  if (!Number.isFinite(ms)) return "Time TBD";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));
}

export function formatTimefoldDay(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return dayKey;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatTimefoldWeek(weekKey: string): string {
  const [year, month, day] = weekKey.split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return weekKey;
  const monday = new Date(Date.UTC(year, month - 1, day));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
  return `${fmt.format(monday)} – ${fmt.format(sunday)}`;
}

export function formatTimefoldDateTime(
  timestamp: string | number,
  timeZone: string
): string {
  const ms = typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  if (!Number.isFinite(ms)) return "Time TBD";
  const parts = getTimefoldLocalParts(ms, timeZone);
  if (!parts) return "Time TBD";
  return `${formatTimefoldDay(parts.dayKey)} · ${formatTimefoldTime(ms, timeZone)}`;
}

/* -------------------------------------------------------------------------- */
/* Planning algorithm                                                         */
/* -------------------------------------------------------------------------- */

export function isHourInSleepGuard(
  hour: number,
  guard: TimefoldSleepGuard
): boolean {
  if (!guard.enabled || guard.startHour === guard.endHour) return false;
  if (guard.startHour < guard.endHour) {
    return hour >= guard.startHour && hour < guard.endHour;
  }
  return hour >= guard.startHour || hour < guard.endHour;
}

export function contestOverlapsSleepGuard(
  contest: Pick<Contest, "startTime" | "endTime">,
  guard: TimefoldSleepGuard,
  timeZone: string
): boolean {
  if (!guard.enabled || guard.startHour === guard.endHour) return false;
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return false;
  }

  // Sample every five minutes across the contest window, including the last
  // minute, so overnight guards and DST transitions are caught reliably.
  const step = 5 * 60_000;
  const maxSamples = 2_000;
  let samples = 0;
  for (let cursor = start; cursor < end && samples < maxSamples; cursor += step) {
    const parts = getTimefoldLocalParts(cursor, timeZone);
    if (parts && isHourInSleepGuard(parts.hour, guard)) return true;
    samples += 1;
  }
  const lastParts = getTimefoldLocalParts(end - 1, timeZone);
  return Boolean(lastParts && isHourInSleepGuard(lastParts.hour, guard));
}

export type TimefoldSkipReason =
  | "overlap"
  | "weekly-cap"
  | "daily-cap"
  | "daily-budget";

export type TimefoldGuardReason = "sleep-window" | "rest-day";

export interface TimefoldGuardedContest {
  contest: Contest;
  key: string;
  score: number;
  reason: TimefoldGuardReason;
  localDate: string;
  weekKey: string;
  localWeekday: number;
}

export interface TimefoldPlannedContest {
  contest: Contest;
  key: string;
  score: number;
  reasons: string[];
  durationMinutes: number;
  budgetMinutes: number;
  localDate: string;
  localDateLabel: string;
  localWeekday: number;
  weekKey: string;
  startLocalTime: string;
  endLocalTime: string;
}

export interface TimefoldSkippedContest {
  contest: Contest;
  key: string;
  score: number;
  reason: TimefoldSkipReason;
  blockedBy: string[];
  localDate: string;
  weekKey: string;
  localWeekday: number;
}

export interface TimefoldWeek {
  weekKey: string;
  weekLabel: string;
  planned: TimefoldPlannedContest[];
  count: number;
  plannedMinutes: number;
  guardedCount: number;
  skippedCount: number;
  eligibleCount: number;
}

export interface TimefoldTotals {
  candidateCount: number;
  eligibleCount: number;
  guardedCount: number;
  selectedCount: number;
  skippedCount: number;
  contestMinutes: number;
  plannedMinutes: number;
  platformsUsed: PlatformKey[];
  platformCounts: Partial<Record<PlatformKey, number>>;
  clashesDodged: number;
  daysCovered: number;
  weeksInWindow: number;
}

export interface TimefoldPlan {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  options: TimefoldOptions;
  timeZoneLabel: string;
  selected: TimefoldPlannedContest[];
  guarded: TimefoldGuardedContest[];
  skipped: TimefoldSkippedContest[];
  weeks: TimefoldWeek[];
  totals: TimefoldTotals;
}

type ScoreResult = { score: number; reasons: string[] };

function scoreContest(
  contest: Contest,
  durationMinutes: number,
  local: TimefoldLocalParts,
  platformCounts: Map<PlatformKey, number>
): ScoreResult {
  let score = 100;
  const reasons = ["core window"];

  if (local.weekday >= 6) {
    score += 10;
    reasons.push("weekend");
  }

  const shortBonus = Math.max(0, Math.round((180 - durationMinutes) / 15));
  if (shortBonus > 0) {
    score += shortBonus;
    reasons.push("short round");
  }

  const count = platformCounts.get(contest.platformKey) ?? 0;
  const scarcityBonus = Math.max(0, 4 - count) * 2;
  if (scarcityBonus > 0) {
    score += scarcityBonus;
    reasons.push("rare platform");
  }

  return { score, reasons };
}

type Candidate = {
  contest: Contest;
  key: string;
  startMs: number;
  endMs: number;
  durationMinutes: number;
  budgetMinutes: number;
  local: TimefoldLocalParts;
  score: number;
  reasons: string[];
};

type Bucket = { count: number; minutes: number };

interface ConstraintContext {
  selected: { contest: Contest }[];
  weekCounts: Map<string, Bucket>;
  dayBuckets: Map<string, Bucket>;
  options: TimefoldOptions;
}

type FitResult =
  | { ok: true }
  | { ok: false; reason: TimefoldSkipReason; blockedBy: string[] };

function checkFit(candidate: Candidate, ctx: ConstraintContext): FitResult {
  const blockers = ctx.selected
    .filter((item) => contestsOverlap(candidate.contest, item.contest))
    .map((item) => contestKey(item.contest));
  if (blockers.length > 0) {
    return { ok: false, reason: "overlap", blockedBy: blockers };
  }

  const week = ctx.weekCounts.get(candidate.local.weekKey);
  if ((week?.count ?? 0) >= ctx.options.weeklyCap) {
    return { ok: false, reason: "weekly-cap", blockedBy: [] };
  }

  const day = ctx.dayBuckets.get(candidate.local.dayKey);
  if ((day?.count ?? 0) >= ctx.options.maxPerDay) {
    return { ok: false, reason: "daily-cap", blockedBy: [] };
  }
  if ((day?.minutes ?? 0) + candidate.budgetMinutes > ctx.options.dailyMinutes) {
    return { ok: false, reason: "daily-budget", blockedBy: [] };
  }

  return { ok: true };
}

function addToPlan(
  candidate: Candidate,
  ctx: ConstraintContext
): void {
  ctx.selected.push({ contest: candidate.contest });
  const week = ctx.weekCounts.get(candidate.local.weekKey) ?? { count: 0, minutes: 0 };
  week.count += 1;
  week.minutes += candidate.budgetMinutes;
  ctx.weekCounts.set(candidate.local.weekKey, week);
  const day = ctx.dayBuckets.get(candidate.local.dayKey) ?? { count: 0, minutes: 0 };
  day.count += 1;
  day.minutes += candidate.budgetMinutes;
  ctx.dayBuckets.set(candidate.local.dayKey, day);
}

function buildContext(options: TimefoldOptions): ConstraintContext {
  return {
    selected: [],
    weekCounts: new Map(),
    dayBuckets: new Map(),
    options,
  };
}

function enumerateWeekKeys(now: number, windowEnd: number, timeZone: string): string[] {
  const startParts = getTimefoldLocalParts(now, timeZone);
  const endParts = getTimefoldLocalParts(windowEnd, timeZone);
  if (!startParts || !endParts) {
    return [weekKeyFromDayKey(new Date(now).toISOString().slice(0, 10))];
  }

  const [sy, sm, sd] = startParts.dayKey.split("-").map(Number);
  const [ey, em, ed] = endParts.dayKey.split("-").map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  const weeks: string[] = [];
  let guard = 0;
  while (cursor <= end && guard < 100) {
    const weekKey = weekKeyFromDayKey(cursor.toISOString().slice(0, 10));
    if (!weeks.includes(weekKey)) weeks.push(weekKey);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return weeks;
}

export function buildTimefoldPlan(
  contests: readonly Contest[],
  rawOptions: TimefoldOptionsInput = {},
  nowInput: Date | number = Date.now()
): TimefoldPlan {
  const options = normalizeTimefoldOptions(rawOptions);
  const now = nowInput instanceof Date ? nowInput.getTime() : nowInput;
  const windowEnd = now + options.days * 24 * 60 * 60 * 1000;

  const normalizedPlatforms =
    options.platforms.length === TIMEFOLD_PLATFORM_KEYS.length
      ? null
      : options.platforms;

  const candidateContests = filterCalendarContests(contests, {
    platforms: normalizedPlatforms,
    days: options.days,
    now,
  }).filter((contest) => {
    const start = Date.parse(contest.startTime);
    const end = Date.parse(contest.endTime);
    return Number.isFinite(start) && Number.isFinite(end) && end > start;
  });

  const countsByPlatform = new Map<PlatformKey, number>();
  for (const contest of candidateContests) {
    countsByPlatform.set(
      contest.platformKey,
      (countsByPlatform.get(contest.platformKey) ?? 0) + 1
    );
  }

  const guarded: TimefoldGuardedContest[] = [];
  const eligible: Candidate[] = [];

  for (const contest of candidateContests) {
    const startMs = Date.parse(contest.startTime);
    const endMs = Date.parse(contest.endTime);
    const local = getTimefoldLocalParts(startMs, options.timeZone);
    if (!local) continue;

    const durationMinutes = contestDurationMinutes(contest);
    const { score, reasons } = scoreContest(
      contest,
      durationMinutes,
      local,
      countsByPlatform
    );

    if (options.restDay !== null && local.weekday === options.restDay) {
      guarded.push({
        contest,
        key: contestKey(contest),
        score,
        reason: "rest-day",
        localDate: local.dayKey,
        weekKey: local.weekKey,
        localWeekday: local.weekday,
      });
      continue;
    }

    if (contestOverlapsSleepGuard(contest, options.sleepGuard, options.timeZone)) {
      guarded.push({
        contest,
        key: contestKey(contest),
        score,
        reason: "sleep-window",
        localDate: local.dayKey,
        weekKey: local.weekKey,
        localWeekday: local.weekday,
      });
      continue;
    }

    eligible.push({
      contest,
      key: contestKey(contest),
      startMs,
      endMs,
      durationMinutes,
      budgetMinutes: durationMinutes + options.upsolveMinutes,
      local,
      score,
      reasons,
    });
  }

  const orderedCandidates = [...eligible].sort(
    (a, b) =>
      b.score - a.score ||
      a.startMs - b.startMs ||
      a.key.localeCompare(b.key)
  );

  const ctx = buildContext(options);
  for (const candidate of orderedCandidates) {
    if (checkFit(candidate, ctx).ok) addToPlan(candidate, ctx);
  }

  const selectedSet = new Set(ctx.selected.map((item) => contestKey(item.contest)));

  const selected: TimefoldPlannedContest[] = eligible
    .filter((candidate) => selectedSet.has(candidate.key))
    .sort((a, b) => a.startMs - b.startMs || a.key.localeCompare(b.key))
    .map((candidate) => ({
      contest: candidate.contest,
      key: candidate.key,
      score: candidate.score,
      reasons: candidate.reasons,
      durationMinutes: candidate.durationMinutes,
      budgetMinutes: candidate.budgetMinutes,
      localDate: candidate.local.dayKey,
      localDateLabel: formatTimefoldDay(candidate.local.dayKey),
      localWeekday: candidate.local.weekday,
      weekKey: candidate.local.weekKey,
      startLocalTime: formatTimefoldTime(candidate.startMs, options.timeZone),
      endLocalTime: formatTimefoldTime(candidate.endMs, options.timeZone),
    }));

  const finalCtx = buildContext(options);
  for (const candidate of eligible.filter((item) => selectedSet.has(item.key))) {
    addToPlan(candidate, finalCtx);
  }

  const skipped: TimefoldSkippedContest[] = eligible
    .filter((candidate) => !selectedSet.has(candidate.key))
    .sort((a, b) => a.startMs - b.startMs || a.key.localeCompare(b.key))
    .map((candidate) => {
      const fit = checkFit(candidate, finalCtx);
      return {
        contest: candidate.contest,
        key: candidate.key,
        score: candidate.score,
        reason: fit.ok ? "weekly-cap" : fit.reason,
        blockedBy: fit.ok ? [] : fit.blockedBy,
        localDate: candidate.local.dayKey,
        weekKey: candidate.local.weekKey,
        localWeekday: candidate.local.weekday,
      };
    });

  const eligibleByWeek = new Map<string, number>();
  for (const candidate of eligible) {
    eligibleByWeek.set(
      candidate.local.weekKey,
      (eligibleByWeek.get(candidate.local.weekKey) ?? 0) + 1
    );
  }

  const weekKeys = enumerateWeekKeys(now, windowEnd, options.timeZone);
  const weeks: TimefoldWeek[] = weekKeys.map((weekKey) => {
    const weekPlanned = selected.filter((item) => item.weekKey === weekKey);
    const guardedInWeek = guarded.filter((item) => item.weekKey === weekKey);
    const skippedInWeek = skipped.filter((item) => item.weekKey === weekKey);
    return {
      weekKey,
      weekLabel: formatTimefoldWeek(weekKey),
      planned: weekPlanned,
      count: weekPlanned.length,
      plannedMinutes: weekPlanned.reduce((sum, item) => sum + item.budgetMinutes, 0),
      guardedCount: guardedInWeek.length,
      skippedCount: skippedInWeek.length,
      eligibleCount: eligibleByWeek.get(weekKey) ?? 0,
    };
  });

  const platformCounts: Partial<Record<PlatformKey, number>> = {};
  let contestMinutes = 0;
  let plannedMinutes = 0;
  const daysCovered = new Set<string>();
  for (const item of selected) {
    platformCounts[item.contest.platformKey] =
      (platformCounts[item.contest.platformKey] ?? 0) + 1;
    contestMinutes += item.durationMinutes;
    plannedMinutes += item.budgetMinutes;
    daysCovered.add(item.localDate);
  }

  const platformsUsed = TIMEFOLD_PLATFORM_KEYS.filter(
    (key) => (platformCounts[key] ?? 0) > 0
  );
  const clashesDodged = detectClashes(eligible.map((item) => item.contest)).length;

  return {
    generatedAt: new Date(now).toISOString(),
    windowStart: new Date(now).toISOString(),
    windowEnd: new Date(windowEnd).toISOString(),
    options,
    timeZoneLabel: timeZoneLabel(options.timeZone),
    selected,
    guarded: guarded.sort(
      (a, b) =>
        Date.parse(a.contest.startTime) - Date.parse(b.contest.startTime) ||
        a.key.localeCompare(b.key)
    ),
    skipped,
    weeks,
    totals: {
      candidateCount: candidateContests.length,
      eligibleCount: eligible.length,
      guardedCount: guarded.length,
      selectedCount: selected.length,
      skippedCount: skipped.length,
      contestMinutes,
      plannedMinutes,
      platformsUsed,
      platformCounts,
      clashesDodged,
      daysCovered: daysCovered.size,
      weeksInWindow: weeks.length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Query helpers                                                              */
/* -------------------------------------------------------------------------- */

export type TimefoldSearchParams = Pick<URLSearchParams, "get" | "getAll">;

function parseBooleanParam(value: string | null, fallback: boolean): boolean {
  if (value === null) return fallback;
  const normalized = value.trim().toLowerCase();
  if (["0", "false", "off", "no"].includes(normalized)) return false;
  if (["1", "true", "on", "yes"].includes(normalized)) return true;
  return fallback;
}

function parseNumberParam(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseTimefoldOptions(
  searchParams: TimefoldSearchParams
): TimefoldOptions {
  const platformValues = [
    ...searchParams.getAll("platform").flatMap((value) => value.split(",")),
    ...searchParams.getAll("platforms").flatMap((value) => value.split(",")),
  ];
  const hasPlatformValues = platformValues.some((value) => value.trim().length > 0);

  const rawRestDay = searchParams.get("restDay");
  const restDayNumber = parseNumberParam(rawRestDay);
  const restDay =
    restDayNumber !== undefined && Number.isInteger(restDayNumber)
      ? restDayNumber
      : null;

  return normalizeTimefoldOptions({
    timeZone: searchParams.get("timeZone") ?? undefined,
    days: parseNumberParam(searchParams.get("days")),
    platforms: hasPlatformValues ? platformValues : undefined,
    weeklyCap: parseNumberParam(searchParams.get("weeklyCap")),
    dailyMinutes: parseNumberParam(searchParams.get("dailyMinutes")),
    maxPerDay: parseNumberParam(searchParams.get("maxPerDay")),
    upsolveMinutes: parseNumberParam(searchParams.get("upsolveMinutes")),
    sleepGuard: {
      enabled: parseBooleanParam(searchParams.get("sleepGuard"), true),
      startHour: parseNumberParam(searchParams.get("sleepStart")),
      endHour: parseNumberParam(searchParams.get("sleepEnd")),
    },
    restDay,
  });
}

export function serializeTimefoldOptions(
  input: TimefoldOptionsInput = {}
): URLSearchParams {
  const options = normalizeTimefoldOptions(input);
  const params = new URLSearchParams();
  params.set("timeZone", options.timeZone);
  params.set("days", String(options.days));
  params.set("platforms", options.platforms.join(","));
  params.set("weeklyCap", String(options.weeklyCap));
  params.set("dailyMinutes", String(options.dailyMinutes));
  params.set("maxPerDay", String(options.maxPerDay));
  params.set("upsolveMinutes", String(options.upsolveMinutes));
  params.set("sleepGuard", options.sleepGuard.enabled ? "1" : "0");
  params.set("sleepStart", String(options.sleepGuard.startHour));
  params.set("sleepEnd", String(options.sleepGuard.endHour));
  if (options.restDay !== null) params.set("restDay", String(options.restDay));
  return params;
}

export function buildTimefoldQuery(input: TimefoldOptionsInput = {}): string {
  return serializeTimefoldOptions(input).toString();
}

export function buildTimefoldApiPath(input: TimefoldOptionsInput = {}): string {
  return `/api/timefold?${buildTimefoldQuery(input)}`;
}

export function buildTimefoldIcsPath(input: TimefoldOptionsInput = {}): string {
  return `/api/timefold.ics?${buildTimefoldQuery(input)}`;
}

export function timefoldIcsFilename(input: TimefoldOptionsInput = {}): string {
  const options = normalizeTimefoldOptions(input);
  return `contestradar-timefold-${options.days}d.ics`;
}

export function formatTimefoldSummary(plan: TimefoldPlan): string {
  const { totals } = plan;
  return `${totals.selectedCount} rounds · ${formatMinutesCompact(totals.plannedMinutes)} planned · ${totals.clashesDodged} clashes dodged`;
}
