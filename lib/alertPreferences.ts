import {
  PLATFORM_META,
  formatDuration,
  type Contest,
  type PlatformKey,
} from "@/lib/contestService";
import {
  detectClashes,
  formatMinutesCompact,
  pickConflictFreeContests,
} from "@/lib/calendarPlan";

export type PlatformLeadMinutes = Partial<Record<PlatformKey, number>>;

export const MIN_LEAD_MINUTES = 5;
export const MAX_LEAD_MINUTES = 10080;
export const MAX_BASE_LEAD_MINUTES = 1440;
export const MAX_REMINDER_OFFSETS = 3;

export const SNOOZE_PRESET_MS = {
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
  "1w": 7 * 24 * 60 * 60 * 1000,
} as const;

export type SnoozePreset = keyof typeof SNOOZE_PRESET_MS;

export type SnoozePresetResult =
  | { ok: true; snoozedUntil: Date | null }
  | { ok: false; error: string };

function isAllowedMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_LEAD_MINUTES &&
    value <= MAX_LEAD_MINUTES
  );
}

export function normalizePlatformLeadMinutes(value: unknown): PlatformLeadMinutes {
  let source = value;

  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      return {};
    }
  }

  if (!source || typeof source !== "object" || Array.isArray(source)) return {};

  const normalized: PlatformLeadMinutes = {};
  for (const [key, minutes] of Object.entries(source)) {
    if (!Object.hasOwn(PLATFORM_META, key)) continue;
    if (!isAllowedMinutes(minutes)) continue;
    normalized[key as PlatformKey] = minutes;
  }

  return normalized;
}

export function normalizeReminderOffsetsMinutes(value: unknown): number[] {
  if (!Array.isArray(value)) return [];

  const unique = new Set<number>();
  for (const item of value) {
    if (isAllowedMinutes(item)) unique.add(item);
  }

  return [...unique].sort((a, b) => a - b).slice(0, MAX_REMINDER_OFFSETS);
}

export function normalizeDigestEnabled(value: unknown): boolean {
  return value === true;
}

export function normalizeSnoozePreset(
  value: unknown,
  now: number = Date.now()
): SnoozePresetResult {
  if (typeof value !== "string") {
    return { ok: false, error: "Use a snooze preset: 1h, 1d, 1w, or off." };
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "off" || normalized === "clear") {
    return { ok: true, snoozedUntil: null };
  }

  if (Object.hasOwn(SNOOZE_PRESET_MS, normalized)) {
    const duration = SNOOZE_PRESET_MS[normalized as SnoozePreset];
    return { ok: true, snoozedUntil: new Date(now + duration) };
  }

  return { ok: false, error: "Use a snooze preset: 1h, 1d, 1w, or off." };
}

export function isSnoozed(
  subscription: { snoozed_until?: Date | string | number | null } | null | undefined,
  now: number = Date.now()
): boolean {
  const raw = subscription?.snoozed_until;
  if (raw === null || raw === undefined || raw === "") return false;

  const timestamp =
    raw instanceof Date
      ? raw.getTime()
      : typeof raw === "number"
        ? raw
        : Date.parse(raw);

  return Number.isFinite(timestamp) && timestamp > now;
}

export function parseBaseLeadMinutes(
  value: unknown
): { ok: true; minutes: number } | { ok: false; error: string } {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number(value.trim())
        : Number.NaN;

  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_LEAD_MINUTES ||
    parsed > MAX_BASE_LEAD_MINUTES
  ) {
    return {
      ok: false,
      error: `Lead time must be a whole number between ${MIN_LEAD_MINUTES} and ${MAX_BASE_LEAD_MINUTES} minutes.`,
    };
  }

  return { ok: true, minutes: parsed };
}

function normalizeEffectiveLead(value: unknown): number {
  const fallback = 60;
  if (value === null || value === undefined) return fallback;
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return fallback;
  return Math.min(MAX_LEAD_MINUTES, Math.max(MIN_LEAD_MINUTES, Math.round(minutes)));
}

function normalizeBaseLead(value: unknown): number {
  if (value === null || value === undefined) return 60;
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return 60;
  return Math.min(MAX_BASE_LEAD_MINUTES, Math.max(MIN_LEAD_MINUTES, Math.round(minutes)));
}

export function effectiveLeadMinutes(
  subscription: {
    lead_minutes?: number | string | null;
    platform_lead_minutes?: unknown;
  },
  platform: string
): number {
  const base = normalizeBaseLead(subscription.lead_minutes);

  if (!Object.hasOwn(PLATFORM_META, platform)) return base;

  const overrides = normalizePlatformLeadMinutes(subscription.platform_lead_minutes);
  return overrides[platform as PlatformKey] ?? base;
}

export interface ReminderSlot {
  slot: string;
  minutes: number;
}

export function reminderSlotsFor(
  effectiveLead: number,
  reminderOffsetsMinutes: unknown
): ReminderSlot[] {
  const primary = normalizeEffectiveLead(effectiveLead);
  const slots: ReminderSlot[] = [{ slot: "primary", minutes: primary }];

  for (const offset of normalizeReminderOffsetsMinutes(reminderOffsetsMinutes)) {
    if (offset === primary) continue;
    slots.push({ slot: `offset:${offset}`, minutes: offset });
  }

  return slots;
}

export interface DueReminderSlotOptions {
  startTime: string | number | Date;
  now: number;
  effectiveLeadMinutes: number;
  reminderOffsetsMinutes?: unknown;
}

export function dueReminderSlots(options: DueReminderSlotOptions): ReminderSlot[] {
  const start = new Date(options.startTime).getTime();
  if (!Number.isFinite(start) || start <= options.now) return [];

  return reminderSlotsFor(
    options.effectiveLeadMinutes,
    options.reminderOffsetsMinutes
  ).filter((slot) => start <= options.now + slot.minutes * 60 * 1000);
}

export function digestWeekStart(value: Date | string | number = new Date()): string {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  const safe = Number.isNaN(date.getTime()) ? new Date(0) : date;
  const utcMidnight = Date.UTC(
    safe.getUTCFullYear(),
    safe.getUTCMonth(),
    safe.getUTCDate()
  );
  const day = new Date(utcMidnight).getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  return new Date(utcMidnight - daysSinceMonday * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export interface DigestSelectionOptions {
  platforms?: unknown;
  now?: number;
  windowDays?: number;
}

export function selectDigestContests(
  contests: Contest[],
  options: DigestSelectionOptions = {}
): Contest[] {
  const now = options.now ?? Date.now();
  const rawWindow = options.windowDays;
  const windowDays =
    typeof rawWindow === "number" && Number.isFinite(rawWindow) && rawWindow > 0
      ? rawWindow
      : 7;
  const windowMs = windowDays * 24 * 60 * 60 * 1000;

  const platforms = Array.isArray(options.platforms)
    ? options.platforms.filter(
        (item): item is PlatformKey =>
          typeof item === "string" && Object.hasOwn(PLATFORM_META, item)
      )
    : [];

  return contests
    .filter((contest) => {
      const start = new Date(contest.startTime).getTime();
      if (!Number.isFinite(start) || start <= now || start > now + windowMs) {
        return false;
      }
      return platforms.length === 0 || platforms.includes(contest.platformKey);
    })
    .sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
}

function formatDigestIST(iso: string): string {
  return `${new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

export function buildWeeklyDigestEmail(options: {
  contests: Contest[];
  unsubscribeUrl?: string;
}): { subject: string; text: string } {
  const contests = [...options.contests].sort(
    (a, b) =>
      new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );

  const lines = ["Your ContestRadar weekly digest", ""];

  if (contests.length === 0) {
    lines.push("No upcoming contests match your platforms in the next 7 days.");
  } else {
    lines.push(
      `Upcoming contests in the next 7 days (${contests.length}):`,
      ""
    );

    contests.forEach((contest, index) => {
      lines.push(
        `${index + 1}. ${contest.name} (${contest.platform})`,
        `Starts: ${formatDigestIST(contest.startTime)}`,
        `Duration: ${formatDuration(contest.duration)}`,
        `Contest: ${contest.url}`,
        ""
      );
    });

    const clashes = detectClashes(contests);
    if (clashes.length > 0) {
      lines.push(`Overlapping rounds (${clashes.length}):`);
      for (const clash of clashes.slice(0, 5)) {
        lines.push(
          `- ${clash.a.name} overlaps ${clash.b.name} by ${formatMinutesCompact(clash.overlapMinutes)}`
        );
      }
      const clashFree = pickConflictFreeContests(contests);
      if (clashFree.length < contests.length) {
        lines.push(
          "",
          `Clash-free pick (${clashFree.length} of ${contests.length}): ${clashFree
            .map((contest) => contest.name)
            .join(", ")}`
        );
      }
      lines.push("");
    }
  }

  if (options.unsubscribeUrl) {
    if (lines[lines.length - 1] !== "") lines.push("");
    lines.push(
      "Manage/unsubscribe (opens a confirmation page):",
      options.unsubscribeUrl
    );
  }

  return {
    subject: "Your ContestRadar weekly contest digest",
    text: lines.join("\n").trimEnd(),
  };
}
