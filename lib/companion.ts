import { PLATFORM_META, type Contest, type PlatformKey } from "./contestTypes";
import { getGoogleCalendarUrl } from "./contestService";
import { buildCalendar, toICSDate } from "./ics";
import { DEFAULT_TIME_ZONE, isValidTimeZone, timeZoneLabel } from "./timezone";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const COMPANION_CHECKLIST_STORAGE_KEY =
  "contestradar:companion:checklists:v1";
export const COMPANION_SNAPSHOT_STORAGE_KEY =
  "contestradar:companion:schedule:v1";
export const COMPANION_TIMEZONE_COOKIE = "cr_tz";
export const COMPANION_TIMEZONE_EVENT = "cr-timezone-change";
export const COMPANION_DAILY_SCOPE = "daily";
export const COMPANION_WINDOW_DAYS = 7;
export const COMPANION_MAX_AGENDA_ITEMS = 20;
export const COMPANION_MAX_SNAPSHOT_CONTESTS = 30;
export const COMPANION_SNAPSHOT_STALE_MS = 15 * 60 * 1000;
export const MAX_CHECKLIST_ITEMS = 20;
export const MAX_CUSTOM_ITEM_LENGTH = 80;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/* -------------------------------------------------------------------------- */
/* Time zone + date formatting helpers                                        */
/* -------------------------------------------------------------------------- */

export function resolveCompanionTimeZone(timeZone?: string | null): string {
  if (typeof timeZone !== "string") return DEFAULT_TIME_ZONE;
  const trimmed = timeZone.trim();
  if (!trimmed) return DEFAULT_TIME_ZONE;
  return isValidTimeZone(trimmed) ? trimmed : DEFAULT_TIME_ZONE;
}

export function parseTimeZoneCookie(
  cookieHeader: string | null | undefined,
): string | null {
  if (typeof cookieHeader !== "string" || !cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)cr_tz=([^;]+)/);
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded && isValidTimeZone(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function toDate(value: Date | number | string): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string") {
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return null;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function toNowMs(now?: Date | number): number {
  if (typeof now === "number" && Number.isFinite(now)) return now;
  if (now instanceof Date && !Number.isNaN(now.getTime())) return now.getTime();
  return Date.now();
}

function normalizeSpacing(value: string): string {
  return value
    .replace(/[\u00a0\u202f\u2009\u2007]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dayKeyForDate(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  let year = "";
  let month = "";
  let day = "";
  for (const part of parts) {
    if (part.type === "year") year = part.value;
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
  }
  return `${year}-${month}-${day}`;
}

function dayIndexFromKey(dayKey: string): number {
  const [year, month, day] = dayKey.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function companionDayKey(
  value: Date | number | string,
  timeZone?: string,
): string | null {
  const zone = resolveCompanionTimeZone(timeZone);
  const date = toDate(value);
  return date ? dayKeyForDate(date, zone) : null;
}

export function formatCompanionTime(
  value: Date | number | string,
  timeZone?: string,
): string {
  const date = toDate(value);
  if (!date) return "Time TBD";
  const zone = resolveCompanionTimeZone(timeZone);
  try {
    return normalizeSpacing(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(date),
    ).toUpperCase();
  } catch {
    return "Time TBD";
  }
}

export function formatCompanionDate(
  value: Date | number | string,
  timeZone?: string,
): string {
  const date = toDate(value);
  if (!date) return "Date TBD";
  const zone = resolveCompanionTimeZone(timeZone);
  try {
    return normalizeSpacing(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(date),
    );
  } catch {
    return "Date TBD";
  }
}

export function formatTodayLabel(
  value: Date | number | string = Date.now(),
  timeZone?: string,
): string {
  const date = toDate(value);
  if (!date) return "Today";
  const zone = resolveCompanionTimeZone(timeZone);
  try {
    return normalizeSpacing(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(date),
    );
  } catch {
    return "Today";
  }
}

export function formatCompanionTimeRange(
  start: Date | number | string,
  end: Date | number | string,
  timeZone?: string,
): string {
  const zone = resolveCompanionTimeZone(timeZone);
  const startDate = toDate(start);
  const endDate = toDate(end);
  if (!startDate || !endDate) return "Time TBD";

  const startLabel = formatCompanionTime(startDate, zone);
  const endLabel = formatCompanionTime(endDate, zone);
  const sameDay =
    dayKeyForDate(startDate, zone) === dayKeyForDate(endDate, zone);

  if (sameDay) return `${startLabel} – ${endLabel}`;
  return `${startLabel} – ${endLabel} (${formatCompanionDate(endDate, zone)})`;
}

export function formatDurationShort(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  const total = Math.round(minutes);
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/**
 * Human-friendly countdown for a remaining millisecond delta. Clamped at 0,
 * deterministic, and seconds-accurate below the one-day mark.
 */
export function formatTimeRemaining(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds <= 0) return "0s";

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/* -------------------------------------------------------------------------- */
/* Schedule engine                                                            */
/* -------------------------------------------------------------------------- */

export type CompanionStatus = "live" | "today" | "upcoming";
export type CompanionClassification = CompanionStatus | "ended" | "later";

export interface CompanionEntry {
  contest: Contest;
  key: string;
  status: CompanionStatus;
  startMs: number;
  endMs: number;
  /** Local calendar day (YYYY-MM-DD) of the contest start in the schedule zone. */
  dayKey: string;
}

export interface CompanionSchedule {
  timeZone: string;
  nowMs: number;
  live: CompanionEntry[];
  today: CompanionEntry[];
  upcoming: CompanionEntry[];
  /** Live + today + upcoming entries sorted chronologically, capped at the limit. */
  timeline: CompanionEntry[];
  totalCount: number;
  truncated: boolean;
  /** Earliest entry that has not started yet (today or within 7 days). */
  nextUp: CompanionEntry | null;
  /** Live contest first, otherwise nextUp. Used to bind the checklist. */
  primary: CompanionEntry | null;
}

export interface CompanionDayGroup {
  dayKey: string;
  label: string;
  entries: CompanionEntry[];
}

export interface CompanionScheduleOptions {
  now?: Date | number;
  timeZone?: string | null;
  limit?: number;
}

export function companionContestKey(
  contest: Pick<Contest, "platformKey" | "id">,
): string {
  return `${contest.platformKey}:${contest.id}`;
}

export function classifyCompanionStatus(
  contest: Pick<Contest, "startTime" | "endTime">,
  now: Date | number = Date.now(),
  timeZone?: string,
): CompanionClassification | null {
  const nowMs = toNowMs(now);
  const startMs = Date.parse(contest.startTime);
  const endMs = Date.parse(contest.endTime);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }

  if (nowMs >= endMs) return "ended";
  if (startMs <= nowMs) return "live";

  const zone = resolveCompanionTimeZone(timeZone);
  const nowKey = dayKeyForDate(new Date(nowMs), zone);
  const startKey = dayKeyForDate(new Date(startMs), zone);
  if (startKey === nowKey) return "today";
  if (startMs - nowMs <= COMPANION_WINDOW_DAYS * DAY_MS) return "upcoming";
  return "later";
}

function compareEntries(a: CompanionEntry, b: CompanionEntry): number {
  if (a.startMs !== b.startMs) return a.startMs - b.startMs;
  if (a.endMs !== b.endMs) return a.endMs - b.endMs;
  return a.key.localeCompare(b.key);
}

export function buildCompanionSchedule(
  contests: readonly Contest[] | null | undefined,
  options: CompanionScheduleOptions = {},
): CompanionSchedule {
  const nowMs = toNowMs(options.now);
  const timeZone = resolveCompanionTimeZone(options.timeZone);
  const rawLimit = options.limit;
  const limit =
    typeof rawLimit === "number" && Number.isFinite(rawLimit)
      ? Math.min(
          Math.max(Math.trunc(rawLimit), 1),
          COMPANION_MAX_AGENDA_ITEMS,
        )
      : COMPANION_MAX_AGENDA_ITEMS;

  const seen = new Set<string>();
  const eligible: CompanionEntry[] = [];

  for (const contest of contests ?? []) {
    if (!contest) continue;
    const status = classifyCompanionStatus(contest, nowMs, timeZone);
    if (status !== "live" && status !== "today" && status !== "upcoming") {
      continue;
    }
    const key = companionContestKey(contest);
    if (seen.has(key)) continue;
    seen.add(key);

    const startMs = Date.parse(contest.startTime);
    const endMs = Date.parse(contest.endTime);
    eligible.push({
      contest,
      key,
      status,
      startMs,
      endMs,
      dayKey: dayKeyForDate(new Date(startMs), timeZone),
    });
  }

  eligible.sort(compareEntries);

  const live = eligible.filter((entry) => entry.status === "live");
  const today = eligible.filter((entry) => entry.status === "today");
  const upcoming = eligible.filter((entry) => entry.status === "upcoming");
  const timeline = eligible.slice(0, limit);
  const nextUp = eligible.find((entry) => entry.startMs > nowMs) ?? null;
  const primary = live[0] ?? nextUp;

  return {
    timeZone,
    nowMs,
    live,
    today,
    upcoming,
    timeline,
    totalCount: eligible.length,
    truncated: eligible.length > timeline.length,
    nextUp,
    primary,
  };
}

export function formatAgendaDayHeading(
  value: Date | number | string,
  timeZone: string | undefined,
  nowMs: number,
): string {
  const zone = resolveCompanionTimeZone(timeZone);
  const date = toDate(value);
  if (!date) return "Upcoming";
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const entryKey = dayKeyForDate(date, zone);
  const todayKey = dayKeyForDate(new Date(now), zone);
  const diff = dayIndexFromKey(entryKey) - dayIndexFromKey(todayKey);
  const short = formatCompanionDate(date, zone);

  if (diff === 0) return `Today · ${short}`;
  if (diff === 1) return `Tomorrow · ${short}`;
  if (diff === -1) return `Yesterday · ${short}`;
  return short;
}

export function groupCompanionByDay(
  entries: readonly CompanionEntry[],
  timeZone: string | undefined,
  nowMs: number,
): CompanionDayGroup[] {
  const zone = resolveCompanionTimeZone(timeZone);
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const groups: CompanionDayGroup[] = [];
  const byKey = new Map<string, CompanionDayGroup>();

  for (const entry of entries) {
    const key = dayKeyForDate(new Date(entry.startMs), zone);
    let group = byKey.get(key);
    if (!group) {
      group = {
        dayKey: key,
        label: formatAgendaDayHeading(entry.startMs, zone, now),
        entries: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.entries.push(entry);
  }

  return groups;
}

/* -------------------------------------------------------------------------- */
/* Pre-contest checklist                                                      */
/* -------------------------------------------------------------------------- */

export interface ChecklistContestInfo {
  platformKey: PlatformKey;
  type: string;
  name: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
  custom: boolean;
}

export interface ChecklistCustomItem {
  id: string;
  label: string;
}

export interface ChecklistScopeState {
  done: string[];
  custom: ChecklistCustomItem[];
}

export type CompanionChecklistStore = Record<string, ChecklistScopeState>;

interface ChecklistTemplate {
  id: string;
  label: string;
}

const GENERIC_DAILY_ITEMS: readonly ChecklistTemplate[] = [
  { id: "pick", label: "Pick today's practice block or next contest" },
  { id: "setup", label: "Prepare your IDE, templates, and a clean workspace" },
  { id: "internet", label: "Test your internet and set up a backup connection" },
  { id: "water", label: "Keep water and a snack within reach" },
  { id: "warmup", label: "Solve one easy warm-up problem" },
];

const BASE_CONTEST_ITEMS: readonly ChecklistTemplate[] = [
  { id: "rules", label: "Read the rules, scoring, and penalty format" },
  { id: "setup", label: "Prepare IDE, templates, and a clean workspace" },
  { id: "internet", label: "Test internet and set up a backup connection" },
  { id: "water", label: "Keep water and a snack within reach" },
  { id: "warmup", label: "Solve one easy warm-up problem" },
];

function platformChecklistItems(
  contest: ChecklistContestInfo,
): ChecklistTemplate[] {
  const haystack = `${contest.name ?? ""} ${contest.type ?? ""}`.toLowerCase();

  switch (contest.platformKey) {
    case "codeforces": {
      const items: ChecklistTemplate[] = [
        { id: "templates", label: "Pre-write DSU/segment tree templates" },
      ];
      if (/kotlin/.test(haystack)) {
        items.push({
          id: "kotlin",
          label: "Verify Kotlin Multiplatform toolchain and stdin template",
        });
      }
      return items;
    }
    case "atcoder":
      return [{ id: "templates", label: "Pre-write DSU/segment tree templates" }];
    case "leetcode":
      return [
        {
          id: "patterns",
          label: /biweekly/.test(haystack)
            ? "Skim two recent Biweekly problems and the code runner UI"
            : "Skim two recent problems and the code runner UI",
        },
      ];
    case "codechef":
      return [
        {
          id: "io",
          label: /starters/.test(haystack)
            ? "Review Starters patterns and pre-write a fast I/O template"
            : "Check CodeChef input format and pre-write a fast I/O template",
        },
      ];
    case "hackerrank": {
      if (/\bsql\b|database/.test(haystack)) {
        return [{ id: "sql-ml", label: "Check SQL environment and sample query runner" }];
      }
      if (/\bml\b|machine learning|\bai\b|data science/.test(haystack)) {
        return [
          { id: "sql-ml", label: "Check ML/data environment and sample test runner" },
        ];
      }
      return [
        { id: "sql-ml", label: "Check SQL/ML environment and sample test runner" },
      ];
    }
    default:
      return [];
  }
}

function toTemplateItems(items: readonly ChecklistTemplate[]): ChecklistItem[] {
  const seen = new Set<string>();
  const result: ChecklistItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push({ id: item.id, label: item.label, done: false, custom: false });
  }
  return result;
}

/**
 * Default pre-contest checklist tailored by platform and, where useful, by
 * contest name/type. Passing no contest returns the generic daily checklist.
 */
export function buildChecklist(
  contest?: ChecklistContestInfo | null,
): ChecklistItem[] {
  if (!contest) return toTemplateItems(GENERIC_DAILY_ITEMS);
  return toTemplateItems([
    ...BASE_CONTEST_ITEMS,
    ...platformChecklistItems(contest),
  ]);
}

export type CustomChecklistValidation =
  | { ok: true; value: string }
  | { ok: false; error: string };

export function validateCustomChecklistItem(
  raw: string,
): CustomChecklistValidation {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value.length === 0) {
    return { ok: false, error: "Enter a checklist item." };
  }
  if (value.length > MAX_CUSTOM_ITEM_LENGTH) {
    return {
      ok: false,
      error: `Keep it to ${MAX_CUSTOM_ITEM_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, value };
}

function slugifyLabel(label: string): string {
  const slug = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return slug || "item";
}

function createCustomItemId(
  label: string,
  existingIds: readonly string[],
): string {
  const existing = new Set(existingIds);
  const base = `custom-${slugifyLabel(label)}`;
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function uniqueStringList(value: unknown, maxItems = 200): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (result.length >= maxItems) break;
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || trimmed.length > 120 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function parseChecklistStore(
  raw: string | null | undefined,
): CompanionChecklistStore {
  if (typeof raw !== "string" || raw.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};

  const store: CompanionChecklistStore = {};
  for (const [scope, value] of Object.entries(parsed)) {
    if (!scope || scope.length > 160 || !isRecord(value)) continue;
    const done = uniqueStringList(value.done);
    const custom: ChecklistCustomItem[] = [];

    if (Array.isArray(value.custom)) {
      for (const entry of value.custom) {
        if (custom.length >= MAX_CHECKLIST_ITEMS) break;
        if (!isRecord(entry)) continue;
        const label = typeof entry.label === "string" ? entry.label.trim() : "";
        if (!label || label.length > MAX_CUSTOM_ITEM_LENGTH) continue;

        const customIds = custom.map((item) => item.id);
        let id = typeof entry.id === "string" ? entry.id.trim() : "";
        if (!id || id.length > 120) {
          id = createCustomItemId(label, [...done, ...customIds]);
        }
        if (customIds.includes(id)) continue;
        custom.push({ id, label });
      }
    }

    if (done.length > 0 || custom.length > 0) {
      store[scope] = { done, custom };
    }
  }
  return store;
}

export function serializeChecklistStore(
  store: CompanionChecklistStore,
): string {
  return JSON.stringify(store);
}

export function getChecklistScope(
  store: CompanionChecklistStore,
  scope: string,
): ChecklistScopeState {
  const state = store[scope];
  if (!state) return { done: [], custom: [] };
  return {
    done: [...state.done],
    custom: state.custom.map((item) => ({ ...item })),
  };
}

export function setChecklistScope(
  store: CompanionChecklistStore,
  scope: string,
  state: ChecklistScopeState,
): CompanionChecklistStore {
  const next: CompanionChecklistStore = {};
  for (const [key, value] of Object.entries(store)) {
    next[key] = {
      done: [...value.done],
      custom: value.custom.map((item) => ({ ...item })),
    };
  }

  const done = [
    ...new Set(
      state.done.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      ),
    ),
  ].sort();
  const custom = state.custom.map((item) => ({
    id: item.id,
    label: item.label,
  }));

  if (done.length === 0 && custom.length === 0) {
    delete next[scope];
  } else {
    next[scope] = { done, custom };
  }
  return next;
}

export function checklistScopeKey(
  contest?: Pick<Contest, "platformKey" | "id"> | null,
): string {
  return contest ? companionContestKey(contest) : COMPANION_DAILY_SCOPE;
}

export function getChecklistItems(
  defaults: readonly ChecklistItem[],
  state: ChecklistScopeState,
): ChecklistItem[] {
  const done = new Set(state.done);
  const items: ChecklistItem[] = defaults.map((item) => ({
    id: item.id,
    label: item.label,
    done: done.has(item.id),
    custom: false,
  }));
  for (const item of state.custom) {
    items.push({
      id: item.id,
      label: item.label,
      done: done.has(item.id),
      custom: true,
    });
  }
  return items;
}

export function checklistProgress(items: readonly ChecklistItem[]): {
  done: number;
  total: number;
  percent: number;
} {
  const total = items.length;
  const done = items.reduce((count, item) => count + (item.done ? 1 : 0), 0);
  const percent =
    total === 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((done / total) * 100)));
  return { done, total, percent };
}

export function toggleChecklistItemState(
  state: ChecklistScopeState,
  itemId: string,
): ChecklistScopeState {
  const id = typeof itemId === "string" ? itemId.trim() : "";
  if (!id) {
    return {
      done: [...state.done],
      custom: state.custom.map((item) => ({ ...item })),
    };
  }
  const done = new Set(state.done);
  if (done.has(id)) done.delete(id);
  else done.add(id);
  return {
    done: [...done].sort(),
    custom: state.custom.map((item) => ({ ...item })),
  };
}

export function toggleChecklistItem(
  raw: string | null | undefined,
  scope: string,
  itemId: string,
): string {
  const store = parseChecklistStore(raw);
  const state = getChecklistScope(store, scope);
  const next = setChecklistScope(
    store,
    scope,
    toggleChecklistItemState(state, itemId),
  );
  return serializeChecklistStore(next);
}

export type AddCustomChecklistItemResult =
  | {
      ok: true;
      raw: string;
      item: ChecklistItem;
      state: ChecklistScopeState;
    }
  | { ok: false; error: string };

export function addChecklistCustomItem(
  raw: string | null | undefined,
  scope: string,
  baseItemCount: number,
  rawLabel: string,
): AddCustomChecklistItemResult {
  const validation = validateCustomChecklistItem(rawLabel);
  if (!validation.ok) return { ok: false, error: validation.error };

  const store = parseChecklistStore(raw);
  const state = getChecklistScope(store, scope);
  const base =
    typeof baseItemCount === "number" && Number.isFinite(baseItemCount)
      ? Math.max(0, Math.trunc(baseItemCount))
      : 0;
  if (base + state.custom.length >= MAX_CHECKLIST_ITEMS) {
    return {
      ok: false,
      error: `Checklist is full (${MAX_CHECKLIST_ITEMS} items max). Remove one to add another.`,
    };
  }

  const existingIds = [...state.done, ...state.custom.map((item) => item.id)];
  const id = createCustomItemId(validation.value, existingIds);
  const nextState: ChecklistScopeState = {
    done: [...state.done],
    custom: [...state.custom.map((item) => ({ ...item })), { id, label: validation.value }],
  };
  const nextStore = setChecklistScope(store, scope, nextState);

  return {
    ok: true,
    raw: serializeChecklistStore(nextStore),
    item: { id, label: validation.value, done: false, custom: true },
    state: getChecklistScope(nextStore, scope),
  };
}

export function deleteChecklistCustomItem(
  raw: string | null | undefined,
  scope: string,
  itemId: string,
): string {
  const store = parseChecklistStore(raw);
  const state = getChecklistScope(store, scope);
  if (!state.custom.some((item) => item.id === itemId)) {
    return serializeChecklistStore(store);
  }
  const nextState: ChecklistScopeState = {
    done: state.done.filter((id) => id !== itemId),
    custom: state.custom.filter((item) => item.id !== itemId),
  };
  return serializeChecklistStore(setChecklistScope(store, scope, nextState));
}

export function resetChecklistScope(
  raw: string | null | undefined,
  scope: string,
): string {
  const store = parseChecklistStore(raw);
  return serializeChecklistStore(
    setChecklistScope(store, scope, { done: [], custom: [] }),
  );
}

/* -------------------------------------------------------------------------- */
/* Offline schedule snapshot                                                  */
/* -------------------------------------------------------------------------- */

export interface CompanionScheduleSnapshot {
  version: 1;
  savedAt: string;
  contests: Contest[];
}

function isPlatformKey(value: unknown): value is PlatformKey {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(PLATFORM_META, value)
  );
}

function parseUrlValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Validate and trim an unknown contest-shaped record down to the fields the
 * companion needs. Returns null for anything malformed.
 */
export function normalizeCompanionContest(value: unknown): Contest | null {
  if (!isRecord(value)) return null;

  const rawId = value.id;
  let id: string | number;
  if (typeof rawId === "number") {
    if (!Number.isFinite(rawId)) return null;
    id = rawId;
  } else if (typeof rawId === "string") {
    const trimmed = rawId.trim();
    if (!trimmed || trimmed.length > 200) return null;
    id = trimmed;
  } else {
    return null;
  }

  if (
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 300
  ) {
    return null;
  }
  if (!isPlatformKey(value.platformKey)) return null;
  const platformKey = value.platformKey;
  if (value.platform !== PLATFORM_META[platformKey].name) return null;

  if (typeof value.startTime !== "string" || typeof value.endTime !== "string") {
    return null;
  }
  const startMs = Date.parse(value.startTime);
  const endMs = Date.parse(value.endTime);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }

  if (
    typeof value.duration !== "number" ||
    !Number.isFinite(value.duration) ||
    value.duration < 0 ||
    value.duration > 100000
  ) {
    return null;
  }

  if (
    typeof value.type !== "string" ||
    !value.type.trim() ||
    value.type.length > 120
  ) {
    return null;
  }

  const url = parseUrlValue(value.url);
  if (!url) return null;

  const phase =
    typeof value.phase === "string" && value.phase.trim()
      ? value.phase.trim().slice(0, 40)
      : "BEFORE";
  const isRegistrationOpen =
    typeof value.isRegistrationOpen === "boolean"
      ? value.isRegistrationOpen
      : true;
  const description =
    typeof value.description === "string" && value.description
      ? value.description.slice(0, 500)
      : undefined;

  return {
    id,
    name: value.name.trim(),
    platform: PLATFORM_META[platformKey].name,
    platformKey,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    duration: Math.round(value.duration),
    type: value.type.trim(),
    ...(description ? { description } : {}),
    url,
    phase,
    isRegistrationOpen,
  };
}

export function isValidCompanionContest(value: unknown): value is Contest {
  return normalizeCompanionContest(value) !== null;
}

function normalizeSnapshotSavedAt(
  value: Date | number | string | undefined,
): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (typeof value === "string") {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return new Date().toISOString();
}

export function serializeScheduleSnapshot(
  contests: readonly Contest[] | null | undefined,
  savedAt: Date | number | string = Date.now(),
  maxCount = COMPANION_MAX_SNAPSHOT_CONTESTS,
): string {
  const count =
    typeof maxCount === "number" && Number.isFinite(maxCount)
      ? Math.min(
          Math.max(Math.trunc(maxCount), 1),
          COMPANION_MAX_SNAPSHOT_CONTESTS,
        )
      : COMPANION_MAX_SNAPSHOT_CONTESTS;

  const normalized: Contest[] = [];
  for (const contest of contests ?? []) {
    const candidate = normalizeCompanionContest(contest);
    if (candidate) normalized.push(candidate);
  }

  normalized.sort((a, b) => {
    const diff = Date.parse(a.startTime) - Date.parse(b.startTime);
    return diff !== 0 ? diff : companionContestKey(a).localeCompare(companionContestKey(b));
  });

  const unique: Contest[] = [];
  const seen = new Set<string>();
  for (const contest of normalized) {
    const key = companionContestKey(contest);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(contest);
    if (unique.length >= count) break;
  }

  const snapshot: CompanionScheduleSnapshot = {
    version: 1,
    savedAt: normalizeSnapshotSavedAt(savedAt),
    contests: unique,
  };
  return JSON.stringify(snapshot);
}

export function parseScheduleSnapshot(
  raw: string | null | undefined,
): CompanionScheduleSnapshot | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.version !== 1) return null;
  if (typeof parsed.savedAt !== "string") return null;
  const savedMs = Date.parse(parsed.savedAt);
  if (!Number.isFinite(savedMs)) return null;
  if (!Array.isArray(parsed.contests)) return null;

  const limited = parsed.contests.slice(0, COMPANION_MAX_SNAPSHOT_CONTESTS);
  const contests: Contest[] = [];
  for (const item of limited) {
    const contest = normalizeCompanionContest(item);
    if (!contest) return null;
    contests.push(contest);
  }

  return {
    version: 1,
    savedAt: new Date(savedMs).toISOString(),
    contests,
  };
}

export function formatSnapshotSavedAt(
  savedAt: string,
  timeZone?: string,
): string {
  const zone = resolveCompanionTimeZone(timeZone);
  const date = toDate(savedAt);
  if (!date) return "unknown time";
  return `${formatCompanionDate(date, zone)}, ${formatCompanionTime(date, zone)} ${timeZoneLabel(zone)}`;
}

export function formatSnapshotAge(savedAt: string, nowMs: number): string {
  const savedMs = Date.parse(savedAt);
  if (!Number.isFinite(savedMs)) return "unknown";
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const diff = Math.max(0, now - savedMs);
  if (diff < MINUTE_MS) return "just now";
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)}m ago`;
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)}h ago`;
  return `${Math.floor(diff / DAY_MS)}d ago`;
}

export function isSnapshotStale(
  savedAt: string | null | undefined,
  nowMs: number,
  staleAfterMs = COMPANION_SNAPSHOT_STALE_MS,
): boolean {
  if (typeof savedAt !== "string") return true;
  const savedMs = Date.parse(savedAt);
  if (!Number.isFinite(savedMs)) return true;
  if (!Number.isFinite(nowMs)) return false;
  const threshold =
    typeof staleAfterMs === "number" && Number.isFinite(staleAfterMs) && staleAfterMs >= 0
      ? staleAfterMs
      : COMPANION_SNAPSHOT_STALE_MS;
  return nowMs - savedMs > threshold;
}

export interface CompanionScheduleNoticeInput {
  offline: boolean;
  usingSnapshot: boolean;
  savedAt?: string | null;
  nowMs: number;
  timeZone?: string | null;
  staleAfterMs?: number;
}

export interface CompanionScheduleNotice {
  kind: "saved" | "stale" | "offline";
  message: string;
  stale: boolean;
  savedLabel: string | null;
  ageLabel: string | null;
}

export function buildScheduleStatusNotice(
  input: CompanionScheduleNoticeInput,
): CompanionScheduleNotice | null {
  if (input.usingSnapshot) {
    const zone = resolveCompanionTimeZone(input.timeZone);
    const savedAt =
      typeof input.savedAt === "string" &&
      Number.isFinite(Date.parse(input.savedAt))
        ? input.savedAt
        : null;
    const savedLabel = savedAt ? formatSnapshotSavedAt(savedAt, zone) : null;
    const stale = savedAt
      ? isSnapshotStale(savedAt, input.nowMs, input.staleAfterMs)
      : false;
    const ageLabel = savedAt ? formatSnapshotAge(savedAt, input.nowMs) : null;
    const base = savedLabel
      ? `Showing saved schedule from ${savedLabel} — offline or request failed.`
      : "Showing saved schedule — offline or request failed.";
    const message =
      stale && ageLabel
        ? `${base} Saved ${ageLabel}; refresh when you're online.`
        : base;
    return {
      kind: stale ? "stale" : "saved",
      message,
      stale,
      savedLabel,
      ageLabel,
    };
  }

  if (input.offline) {
    return {
      kind: "offline",
      message:
        "You're offline — this schedule was loaded earlier and may be out of date.",
      stale: false,
      savedLabel: null,
      ageLabel: null,
    };
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* PWA install helpers                                                        */
/* -------------------------------------------------------------------------- */

export type InstallUiKind = "installed" | "prompt" | "manual";

export interface InstallUiState {
  kind: InstallUiKind;
  label: string;
  hint: string;
}

export function isStandaloneDisplay(options: {
  mediaMatches: boolean;
  iosStandalone?: boolean;
}): boolean {
  return options.mediaMatches || options.iosStandalone === true;
}

export function getInstallUiState(input: {
  installed: boolean;
  promptAvailable: boolean;
}): InstallUiState {
  if (input.installed) {
    return {
      kind: "installed",
      label: "Installed",
      hint: "ContestRadar is running as an installed app. This companion stays available offline once loaded.",
    };
  }
  if (input.promptAvailable) {
    return {
      kind: "prompt",
      label: "Install app",
      hint: "Add ContestRadar to your home screen for one-tap access on contest day.",
    };
  }
  return {
    kind: "manual",
    label: "Install",
    hint: "Use your browser menu → Add to Home Screen to install ContestRadar.",
  };
}

/* -------------------------------------------------------------------------- */
/* Calendar + share links                                                     */
/* -------------------------------------------------------------------------- */

export function buildCompanionContestHref(
  contest: Pick<Contest, "platformKey" | "id">,
): string {
  return `/contests/${contest.platformKey}/${encodeURIComponent(String(contest.id))}`;
}

export function buildCompanionGoogleCalendarUrl(contest: Contest): string {
  return getGoogleCalendarUrl(contest);
}

export function buildCompanionIcsFilename(
  contest: Pick<Contest, "platformKey" | "id">,
): string {
  const safePlatform = contest.platformKey
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "");
  const safeId =
    String(contest.id)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "contest";
  return `contestradar-${safePlatform || "contest"}-${safeId}.ics`;
}

export function buildCompanionContestIcs(
  contest: Contest,
  stamp?: string,
): string {
  return buildCalendar(
    [contest],
    stamp ?? toICSDate(new Date().toISOString()),
    "ContestRadar Companion",
  );
}
