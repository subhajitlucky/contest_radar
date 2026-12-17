import { PLATFORM_META, type Contest, type PlatformKey } from "./contestTypes";
import { contestKey } from "./favorites";

export const CALENDAR_DAY_MS = 24 * 60 * 60 * 1000;
export const CALENDAR_WINDOWS = [7, 30, 90] as const;
export type CalendarWindowDays = (typeof CALENDAR_WINDOWS)[number];
export const DEFAULT_CALENDAR_WINDOW: CalendarWindowDays = 30;
export const MIN_FEED_DAYS = 1;
export const MAX_FEED_DAYS = 365;
export const CALENDAR_PREFS_KEY = "cr-calendar-prefs:v1";

export const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export function isPlatformKey(value: string): value is PlatformKey {
  return Object.hasOwn(PLATFORM_META, value);
}

/**
 * Trims, lowercases, validates and dedupes platform identifiers. Invalid
 * values (including prototype keys) are dropped. The result is always in the
 * canonical `PLATFORM_META` order so URLs, filenames and chips are stable.
 */
export function normalizePlatforms(
  values: readonly string[] | null | undefined
): PlatformKey[] {
  if (!values || values.length === 0) return [];
  const selected = new Set<PlatformKey>();
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const candidate = raw.trim().toLowerCase();
    if (isPlatformKey(candidate)) selected.add(candidate);
  }
  return PLATFORM_KEYS.filter((key) => selected.has(key));
}

export type FeedSearchParamsLike = Pick<URLSearchParams, "getAll" | "get">;

export function parseFeedPlatforms(
  searchParams: Pick<URLSearchParams, "getAll">
): PlatformKey[] {
  const candidates = [
    ...searchParams.getAll("platform").flatMap((value) => value.split(",")),
    ...searchParams.getAll("platforms").flatMap((value) => value.split(",")),
  ];
  return normalizePlatforms(candidates);
}

export function clampFeedDays(value: number): number {
  return Math.min(MAX_FEED_DAYS, Math.max(MIN_FEED_DAYS, Math.floor(value)));
}

/**
 * Parses the optional `days` feed parameter. Missing, blank or non-numeric
 * values return `null` (no window, preserving legacy behaviour). Numeric
 * values are clamped to 1-365 days.
 */
export function parseFeedDays(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return clampFeedDays(parsed);
}

export interface CalendarFeedParams {
  /** `null` means no platform restriction (all platforms). */
  platforms: PlatformKey[] | null;
  /** `null` means no date window (all upcoming contests). */
  days: number | null;
}

export function parseCalendarFeedParams(
  searchParams: FeedSearchParamsLike
): CalendarFeedParams {
  const platforms = parseFeedPlatforms(searchParams);
  return {
    platforms: platforms.length > 0 ? platforms : null,
    days: parseFeedDays(searchParams.get("days")),
  };
}

function nowMs(now: Date | number): number {
  return now instanceof Date ? now.getTime() : now;
}

function startMs(contest: Pick<Contest, "startTime">): number {
  const value = Date.parse(contest.startTime);
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

function endMs(contest: Pick<Contest, "endTime">): number {
  const value = Date.parse(contest.endTime);
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

function compareNumbers(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareByStart(a: Contest, b: Contest): number {
  return (
    compareNumbers(startMs(a), startMs(b)) ||
    compareNumbers(endMs(a), endMs(b)) ||
    contestKey(a).localeCompare(contestKey(b))
  );
}

/**
 * A contest belongs to a window when it has not ended yet (`end >= now`) and
 * starts before the window closes (`start <= now + days`). Live contests are
 * therefore included, and contests that already ended are excluded.
 */
export function isContestInWindow(
  contest: Pick<Contest, "startTime" | "endTime">,
  days: number,
  now: Date | number
): boolean {
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  const current = nowMs(now);
  const windowEnd = current + Math.max(0, days) * CALENDAR_DAY_MS;
  return end >= current && start <= windowEnd;
}

export interface CalendarFilterOptions {
  /**
   * Selected platform keys. `null`/`undefined` means all platforms; an empty
   * (or all-invalid) array matches nothing.
   */
  platforms?: readonly string[] | null;
  /**
   * Rolling window in days from `now`. Defaults to 30. `null` disables the
   * date filter entirely (used by the feed when `days` is omitted).
   */
  days?: number | null;
  favoritesOnly?: boolean;
  favoriteKeys?: readonly string[];
  now?: Date | number;
}

export function filterCalendarContests(
  contests: readonly Contest[],
  options: CalendarFilterOptions = {}
): Contest[] {
  const {
    platforms = null,
    days = DEFAULT_CALENDAR_WINDOW,
    favoritesOnly = false,
    favoriteKeys = [],
    now = Date.now(),
  } = options;

  let allowedPlatforms: Set<PlatformKey> | null = null;
  if (platforms !== null) {
    const normalized = normalizePlatforms(platforms);
    if (normalized.length === 0) return [];
    allowedPlatforms = new Set(normalized);
  }

  const favoriteSet = favoritesOnly ? new Set(favoriteKeys) : null;

  return contests
    .filter((contest) => {
      if (allowedPlatforms && !allowedPlatforms.has(contest.platformKey)) {
        return false;
      }
      if (favoriteSet && !favoriteSet.has(contestKey(contest))) {
        return false;
      }
      if (days !== null && !isContestInWindow(contest, days, now)) {
        return false;
      }
      return true;
    })
    .sort(compareByStart);
}

export interface Interval {
  startMs: number;
  endMs: number;
}

function contestInterval(
  contest: Pick<Contest, "startTime" | "endTime">
): Interval | null {
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }
  return { startMs: start, endMs: end };
}

/** Half-open interval overlap: `startA < endB && startB < endA`. */
export function intervalsOverlap(a: Interval, b: Interval): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

export function contestsOverlap(
  a: Pick<Contest, "startTime" | "endTime">,
  b: Pick<Contest, "startTime" | "endTime">
): boolean {
  const intervalA = contestInterval(a);
  const intervalB = contestInterval(b);
  return Boolean(intervalA && intervalB && intervalsOverlap(intervalA, intervalB));
}

export interface Clash {
  aKey: string;
  bKey: string;
  a: Contest;
  b: Contest;
  overlapMinutes: number;
}

/**
 * Reports every pair of contests whose half-open intervals overlap. Contests
 * that only touch (one ends exactly when the next starts) do not clash, and
 * zero- or negative-length intervals are ignored. Pairs are deterministic:
 * `a` starts no later than `b`.
 */
export function detectClashes(contests: readonly Contest[]): Clash[] {
  const sorted = [...contests].sort(compareByStart);
  const clashes: Clash[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i];
    const intervalA = contestInterval(a);
    if (!intervalA) continue;
    const aKey = contestKey(a);

    for (let j = i + 1; j < sorted.length; j += 1) {
      const b = sorted[j];
      if (startMs(b) >= intervalA.endMs) break;
      if (aKey === contestKey(b)) continue;
      const intervalB = contestInterval(b);
      if (!intervalB || !intervalsOverlap(intervalA, intervalB)) continue;

      const overlapMs =
        Math.min(intervalA.endMs, intervalB.endMs) -
        Math.max(intervalA.startMs, intervalB.startMs);
      if (overlapMs <= 0) continue;

      clashes.push({
        aKey,
        bKey: contestKey(b),
        a,
        b,
        overlapMinutes: Math.max(1, Math.ceil(overlapMs / 60_000)),
      });
    }
  }

  return clashes;
}

export interface ContestOverlap {
  contest: Contest;
  overlapMinutes: number;
}

export function buildClashMap(
  clashes: readonly Clash[]
): Map<string, ContestOverlap[]> {
  const map = new Map<string, ContestOverlap[]>();
  const add = (key: string, contest: Contest, overlapMinutes: number) => {
    const list = map.get(key) ?? [];
    list.push({ contest, overlapMinutes });
    map.set(key, list);
  };

  for (const clash of clashes) {
    add(clash.aKey, clash.b, clash.overlapMinutes);
    add(clash.bKey, clash.a, clash.overlapMinutes);
  }

  return map;
}

/**
 * Scheduled duration in minutes, preferring the actual start/end timestamps
 * and falling back to the declared `duration` when timestamps are unusable.
 */
export function contestDurationMinutes(
  contest: Pick<Contest, "startTime" | "endTime" | "duration">
): number {
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    return Math.round((end - start) / 60_000);
  }
  return Number.isFinite(contest.duration) && contest.duration > 0
    ? Math.round(contest.duration)
    : 0;
}

export interface CalendarMetrics {
  count: number;
  totalMinutes: number;
  totalHours: number;
  platforms: PlatformKey[];
  platformCounts: Partial<Record<PlatformKey, number>>;
}

export function summarizeContests(contests: readonly Contest[]): CalendarMetrics {
  let totalMinutes = 0;
  const counts = new Map<PlatformKey, number>();

  for (const contest of contests) {
    totalMinutes += contestDurationMinutes(contest);
    if (isPlatformKey(contest.platformKey)) {
      counts.set(contest.platformKey, (counts.get(contest.platformKey) ?? 0) + 1);
    }
  }

  const platforms: PlatformKey[] = [];
  const platformCounts: Partial<Record<PlatformKey, number>> = {};
  for (const key of PLATFORM_KEYS) {
    const count = counts.get(key) ?? 0;
    if (count > 0) {
      platforms.push(key);
      platformCounts[key] = count;
    }
  }

  return {
    count: contests.length,
    totalMinutes,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    platforms,
    platformCounts,
  };
}

export interface CalendarSelection {
  included: Contest[];
  excluded: Contest[];
  clashes: Clash[];
  metrics: CalendarMetrics;
}

/**
 * Splits a filtered list into included/excluded using the caller's excluded
 * keys (default: keep everything) and recomputes clashes and metrics for the
 * included set only.
 */
export function computeCalendarSelection(
  contests: readonly Contest[],
  excludedKeys: Iterable<string> = []
): CalendarSelection {
  const excludedSet = new Set(excludedKeys);
  const included: Contest[] = [];
  const excluded: Contest[] = [];

  for (const contest of contests) {
    if (excludedSet.has(contestKey(contest))) excluded.push(contest);
    else included.push(contest);
  }

  return {
    included,
    excluded,
    clashes: detectClashes(included),
    metrics: summarizeContests(included),
  };
}

/**
 * Classic interval scheduling: keeps the largest number of non-overlapping
 * contests (earliest finish first). Contests with unusable or empty intervals
 * cannot clash and are always kept.
 */
export function pickConflictFreeContests(contests: readonly Contest[]): Contest[] {
  const valid: Contest[] = [];
  const nonClashing: Contest[] = [];

  for (const contest of contests) {
    if (contestInterval(contest)) valid.push(contest);
    else nonClashing.push(contest);
  }

  valid.sort((a, b) => {
    const endDiff = compareNumbers(endMs(a), endMs(b));
    if (endDiff !== 0) return endDiff;
    const startDiff = compareNumbers(startMs(a), startMs(b));
    if (startDiff !== 0) return startDiff;
    return contestKey(a).localeCompare(contestKey(b));
  });

  const kept = new Set<Contest>(nonClashing);
  let lastEnd = Number.NEGATIVE_INFINITY;
  for (const contest of valid) {
    const interval = contestInterval(contest);
    if (!interval) continue;
    if (interval.startMs >= lastEnd) {
      kept.add(contest);
      lastEnd = interval.endMs;
    }
  }

  return contests.filter((contest) => kept.has(contest));
}

/**
 * Returns the keys that should be excluded so the remaining contests do not
 * clash. When there are no clashes, nothing is excluded.
 */
export function suggestConflictFreeExclusions(contests: readonly Contest[]): string[] {
  if (detectClashes(contests).length === 0) return [];
  const kept = new Set(pickConflictFreeContests(contests));
  return contests
    .filter((contest) => !kept.has(contest))
    .map((contest) => contestKey(contest));
}

export function formatMinutesCompact(minutes: number): string {
  const safe = Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0;
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export interface CalendarFeedMeta {
  filename: string;
  calendarName: string;
}

/**
 * Builds the download filename and calendar name for a feed. With a single
 * platform and no window this matches the original
 * `contestradar-<platform>.ics` / `ContestRadar <Platform>` output.
 */
export function buildCalendarFeedMeta(
  platforms: readonly string[] | null | undefined,
  days: number | null | undefined
): CalendarFeedMeta {
  const validPlatforms = normalizePlatforms(platforms);
  const windowDays =
    typeof days === "number" && Number.isFinite(days) ? clampFeedDays(days) : null;

  const platformSlug =
    validPlatforms.length > 0 ? `-${validPlatforms.join("-")}` : "";
  const daySlug = windowDays !== null ? `-${windowDays}d` : "";
  const names = validPlatforms
    .map((key) => PLATFORM_META[key].name)
    .join(" + ");

  const nameParts = ["ContestRadar"];
  if (names) nameParts.push(names);
  if (windowDays !== null) {
    nameParts.push(`(next ${windowDays} ${windowDays === 1 ? "day" : "days"})`);
  }

  return {
    filename: `contestradar${platformSlug}${daySlug}.ics`,
    calendarName: nameParts.join(" "),
  };
}

/**
 * Query string for the subscribe feed, e.g. `platforms=codeforces,leetcode&days=30`.
 * With no valid platforms the `platforms` parameter is omitted (the API then
 * serves all platforms), so callers that need "none" should disable sharing.
 */
export function buildCalendarFeedQuery(
  platforms: readonly string[] | null | undefined,
  days: number
): string {
  const validPlatforms = normalizePlatforms(platforms);
  const windowDays = clampFeedDays(days);
  const parts: string[] = [];
  if (validPlatforms.length > 0) {
    parts.push(`platforms=${validPlatforms.join(",")}`);
  }
  parts.push(`days=${windowDays}`);
  return parts.join("&");
}

export function buildCalendarFeedPath(
  platforms: readonly string[] | null | undefined,
  days: number
): string {
  return `/api/calendar.ics?${buildCalendarFeedQuery(platforms, days)}`;
}

export interface CalendarPrefs {
  platforms: PlatformKey[];
  days: CalendarWindowDays;
}

export const DEFAULT_CALENDAR_PREFS: CalendarPrefs = {
  platforms: [...PLATFORM_KEYS],
  days: DEFAULT_CALENDAR_WINDOW,
};

function isCalendarWindowDays(value: unknown): value is CalendarWindowDays {
  return value === 7 || value === 30 || value === 90;
}

export function normalizeCalendarPrefs(raw: unknown): CalendarPrefs {
  if (!raw || typeof raw !== "object") {
    return { platforms: [...PLATFORM_KEYS], days: DEFAULT_CALENDAR_WINDOW };
  }

  const candidate = raw as { platforms?: unknown; days?: unknown };
  const platforms = Array.isArray(candidate.platforms)
    ? normalizePlatforms(
        candidate.platforms.filter((item): item is string => typeof item === "string")
      )
    : [...PLATFORM_KEYS];
  const days = isCalendarWindowDays(candidate.days)
    ? candidate.days
    : DEFAULT_CALENDAR_WINDOW;

  return { platforms, days };
}

export function parseCalendarPrefs(raw: string | null | undefined): CalendarPrefs {
  if (!raw) return normalizeCalendarPrefs(null);
  try {
    return normalizeCalendarPrefs(JSON.parse(raw));
  } catch {
    return normalizeCalendarPrefs(null);
  }
}

export function serializeCalendarPrefs(prefs: CalendarPrefs): string {
  const normalized = normalizeCalendarPrefs(prefs);
  return JSON.stringify({ platforms: normalized.platforms, days: normalized.days });
}
