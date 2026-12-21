import { contestKey } from "./favorites";
import type { Contest } from "./contestTypes";
import { buildTimefoldPlan, type TimefoldPlan } from "./timefold";
import { DEFAULT_TIME_ZONE, isValidTimeZone } from "./timezone";

export interface AgentProfile {
  goals: string[];
  timeZone: string;
  dailyMinutes: number;
  weeklyCap: number;
  maxPerDay: number;
  upsolveMinutes: number;
  sleepGuard: boolean;
  sleepStart: number;
  sleepEnd: number;
  restDay: number | null;
  autoPlan: boolean;
}

export const DEFAULT_AGENT_PROFILE: AgentProfile = {
  goals: [],
  timeZone: DEFAULT_TIME_ZONE,
  dailyMinutes: 180,
  weeklyCap: 4,
  maxPerDay: 1,
  upsolveMinutes: 30,
  sleepGuard: true,
  sleepStart: 23,
  sleepEnd: 7,
  restDay: null,
  autoPlan: false,
};

export function normalizeAgentGoals(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,\n]/)
      : [];
  const goals: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const goal = item.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!goal || seen.has(goal.toLowerCase())) continue;
    seen.add(goal.toLowerCase());
    goals.push(goal);
    if (goals.length >= 8) break;
  }
  return goals;
}

function boundedInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function validateAgentProfileInput(
  input: unknown,
  base: AgentProfile = DEFAULT_AGENT_PROFILE
): { ok: true; value: AgentProfile } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a profile object." };
  }
  const raw = input as Record<string, unknown>;
  const timeZone =
    typeof raw.timeZone === "string" && isValidTimeZone(raw.timeZone.trim())
      ? raw.timeZone.trim()
      : base.timeZone;
  if (raw.timeZone !== undefined && typeof raw.timeZone === "string" && !isValidTimeZone(raw.timeZone.trim())) {
    return { ok: false, error: "timeZone must be a valid IANA time zone." };
  }

  let restDay: number | null = base.restDay;
  if (raw.restDay === null) {
    restDay = null;
  } else if (raw.restDay !== undefined) {
    if (
      typeof raw.restDay !== "number" ||
      !Number.isInteger(raw.restDay) ||
      raw.restDay < 1 ||
      raw.restDay > 7
    ) {
      return { ok: false, error: "restDay must be an ISO weekday 1–7 or null." };
    }
    restDay = raw.restDay;
  }

  const sleepGuard = typeof raw.sleepGuard === "boolean" ? raw.sleepGuard : base.sleepGuard;
  const autoPlan = typeof raw.autoPlan === "boolean" ? raw.autoPlan : base.autoPlan;

  return {
    ok: true,
    value: {
      goals: raw.goals !== undefined ? normalizeAgentGoals(raw.goals) : base.goals,
      timeZone,
      dailyMinutes: boundedInt(raw.dailyMinutes, base.dailyMinutes, 30, 720),
      weeklyCap: boundedInt(raw.weeklyCap, base.weeklyCap, 1, 14),
      maxPerDay: boundedInt(raw.maxPerDay, base.maxPerDay, 1, 4),
      upsolveMinutes: boundedInt(raw.upsolveMinutes, base.upsolveMinutes, 0, 120),
      sleepGuard,
      sleepStart: boundedInt(raw.sleepStart, base.sleepStart, 0, 23),
      sleepEnd: boundedInt(raw.sleepEnd, base.sleepEnd, 0, 23),
      restDay,
      autoPlan,
    },
  };
}

export function agentProfileFromRow(row: Record<string, unknown> | null | undefined): AgentProfile {
  if (!row) return DEFAULT_AGENT_PROFILE;
  const validated = validateAgentProfileInput(
    {
      goals: row.goals,
      timeZone: row.timezone,
      dailyMinutes: Number(row.daily_minutes),
      weeklyCap: Number(row.weekly_cap),
      maxPerDay: Number(row.max_per_day),
      upsolveMinutes: Number(row.upsolve_minutes),
      sleepGuard: Boolean(row.sleep_guard),
      sleepStart: Number(row.sleep_start),
      sleepEnd: Number(row.sleep_end),
      restDay: row.rest_day === null || row.rest_day === undefined ? null : Number(row.rest_day),
      autoPlan: Boolean(row.auto_plan),
    },
    DEFAULT_AGENT_PROFILE
  );
  return validated.ok ? validated.value : DEFAULT_AGENT_PROFILE;
}

export interface AgentPlanItem {
  key: string;
  contestId: string;
  name: string;
  platform: string;
  platformKey: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  budgetMinutes: number;
  localDate: string;
  localDateLabel: string;
  localStart: string;
  localEnd: string;
  score: number;
  reasons: string[];
  url: string;
}

export interface AgentPlanProposal {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  timeZone: string;
  timeZoneLabel: string;
  goals: string[];
  selected: AgentPlanItem[];
  favoriteKeys: string[];
  skippedCount: number;
  guardedCount: number;
  clashesDodged: number;
  plannedMinutes: number;
  focusTag: string | null;
  recommendedPracticeSetId: string | null;
  steps: string[];
  memorySummary: string[];
}

export function pickFocusTag(tags: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const tag of tags) {
    const normalized = tag.trim().toLowerCase();
    if (!normalized) continue;
    counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
  }
  return (
    Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ??
    null
  );
}

export function buildAgentPlan(input: {
  contests: readonly Contest[];
  profile: AgentProfile;
  now?: number;
  focusTags?: readonly string[];
  recommendedPracticeSetId?: string | null;
}): AgentPlanProposal {
  const now = input.now ?? Date.now();
  const plan: TimefoldPlan = buildTimefoldPlan(
    input.contests,
    {
      timeZone: input.profile.timeZone,
      days: 7,
      weeklyCap: input.profile.weeklyCap,
      dailyMinutes: input.profile.dailyMinutes,
      maxPerDay: input.profile.maxPerDay,
      upsolveMinutes: input.profile.upsolveMinutes,
      sleepGuard: {
        enabled: input.profile.sleepGuard,
        startHour: input.profile.sleepStart,
        endHour: input.profile.sleepEnd,
      },
      restDay: input.profile.restDay,
    },
    now
  );

  const selected: AgentPlanItem[] = plan.selected.map((item) => ({
    key: item.key,
    contestId: String(item.contest.id),
    name: item.contest.name,
    platform: item.contest.platform,
    platformKey: item.contest.platformKey,
    startTime: item.contest.startTime,
    endTime: item.contest.endTime,
    durationMinutes: item.durationMinutes,
    budgetMinutes: item.budgetMinutes,
    localDate: item.localDate,
    localDateLabel: item.localDateLabel,
    localStart: item.startLocalTime,
    localEnd: item.endLocalTime,
    score: item.score,
    reasons: item.reasons,
    url: item.contest.url,
  }));
  const favoriteKeys = Array.from(
    new Set(
      plan.selected
        .map((item) => contestKey(item.contest))
        .filter((key) => key.length > 0)
    )
  );
  const focusTag = pickFocusTag(input.focusTags ?? []);
  const steps = [
    favoriteKeys.length > 0
      ? `Save ${favoriteKeys.length} selected round${favoriteKeys.length === 1 ? "" : "s"} to your favorites so they appear in your saved shortlist.`
      : "No rounds fit this week's guardrails — relax the weekly cap, daily budget, or sleep window.",
    "Open Calendar Autopilot to export prep and upsolve blocks for the selected rounds.",
    focusTag
      ? `Pair one practice block with your focus tag "${focusTag}".`
      : "Run a post-mortem or upsolve sync so the agent can identify a focus tag.",
  ];
  const memorySummary = [
    `Weekly budget: ${input.profile.weeklyCap} rounds, ${input.profile.dailyMinutes} min/day, ${input.profile.maxPerDay}/day.`,
    input.profile.sleepGuard
      ? `Sleep guard protects ${input.profile.sleepStart}:00–${input.profile.sleepEnd}:00 in ${input.profile.timeZone}.`
      : "Sleep guard is off.",
    input.profile.restDay ? `Rest day: ISO weekday ${input.profile.restDay}.` : "No protected rest day.",
    input.profile.goals.length > 0
      ? `Goals: ${input.profile.goals.join("; ")}.`
      : "No goals saved yet — add 1–3 in Agent memory.",
  ];

  return {
    generatedAt: new Date(now).toISOString(),
    windowStart: plan.windowStart,
    windowEnd: plan.windowEnd,
    timeZone: input.profile.timeZone,
    timeZoneLabel: plan.timeZoneLabel,
    goals: input.profile.goals,
    selected,
    favoriteKeys,
    skippedCount: plan.totals.skippedCount,
    guardedCount: plan.totals.guardedCount,
    clashesDodged: plan.totals.clashesDodged,
    plannedMinutes: plan.totals.plannedMinutes,
    focusTag,
    recommendedPracticeSetId: input.recommendedPracticeSetId ?? null,
    steps,
    memorySummary,
  };
}
