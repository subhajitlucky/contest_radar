export type ActivationStepId =
  | "codeforces-handle"
  | "platform-handles"
  | "alerts"
  | "agent-plan";

export interface ActivationFacts {
  cfHandle: string | null;
  codeforcesPlatformHandle: string | null;
  platformHandleCount: number;
  confirmedAlertSubscriptions: number;
  pushSubscriptions: number;
  agentRuns: number;
}

export const EMPTY_ACTIVATION_FACTS: ActivationFacts = {
  cfHandle: null,
  codeforcesPlatformHandle: null,
  platformHandleCount: 0,
  confirmedAlertSubscriptions: 0,
  pushSubscriptions: 0,
  agentRuns: 0,
};

export interface ActivationStep {
  id: ActivationStepId;
  title: string;
  description: string;
  href: string;
  cta: string;
  done: boolean;
}

export interface ActivationState {
  steps: ActivationStep[];
  completed: number;
  total: number;
  remaining: number;
  percent: number;
  allComplete: boolean;
  hasCodeforcesHandle: boolean;
  hasAnyHandle: boolean;
  needsHandle: boolean;
  alertsEnabled: boolean;
  agentPlanGenerated: boolean;
}

function normalizeHandle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/**
 * Pure first-run activation model for `/dashboard`.
 *
 * A user can link a Codeforces handle either through the dedicated profile
 * section (`users.cf_handle`) or through the performance tracker
 * (`user_platform_handles` with platform `codeforces`). A confirmed email,
 * Telegram, or Discord alert or an active browser push subscription counts as
 * alerts being on. The agent step turns on once at least one plan run exists.
 */
export function computeActivationState(
  facts?: Partial<ActivationFacts> | null
): ActivationState {
  const safe: Partial<ActivationFacts> = facts ?? {};
  const cfHandle = normalizeHandle(safe.cfHandle);
  const codeforcesPlatformHandle = normalizeHandle(safe.codeforcesPlatformHandle);
  const platformHandleCount = normalizeCount(safe.platformHandleCount);
  const confirmedAlertSubscriptions = normalizeCount(safe.confirmedAlertSubscriptions);
  const pushSubscriptions = normalizeCount(safe.pushSubscriptions);
  const agentRuns = normalizeCount(safe.agentRuns);

  const hasCodeforcesHandle = Boolean(cfHandle || codeforcesPlatformHandle);
  const hasAnyHandle = platformHandleCount > 0 || hasCodeforcesHandle;
  const alertsEnabled = confirmedAlertSubscriptions > 0 || pushSubscriptions > 0;
  const agentPlanGenerated = agentRuns > 0;

  const steps: ActivationStep[] = [
    {
      id: "codeforces-handle",
      title: "Link a Codeforces handle",
      description:
        "Unlock rating-matched rounds, contest history, streaks, and post-contest coaching.",
      href: "/profile#link-codeforces",
      cta: hasCodeforcesHandle ? "Review Codeforces handle" : "Link Codeforces handle",
      done: hasCodeforcesHandle,
    },
    {
      id: "platform-handles",
      title: "Add or verify a platform handle",
      description:
        "Save a handle on AtCoder, LeetCode, CodeChef, or HackerRank (or use your Codeforces link) to fill performance tracking and your skill graph.",
      href: "/profile#performance-handles",
      cta: hasAnyHandle ? "Review platform handles" : "Add platform handle",
      done: hasAnyHandle,
    },
    {
      id: "alerts",
      title: "Turn on alerts",
      description:
        "Confirm an email, Telegram, or Discord alert or enable browser push so reminders reach you before a round starts.",
      href: "/alerts",
      cta: alertsEnabled ? "Review alerts" : "Set up alerts",
      done: alertsEnabled,
    },
    {
      id: "agent-plan",
      title: "Generate an agent plan",
      description:
        "Ask Agent Core for a clash-free weekly plan matched to your rating, then approve it.",
      href: "/agent",
      cta: agentPlanGenerated ? "Open Agent Core" : "Generate agent plan",
      done: agentPlanGenerated,
    },
  ];

  const total = steps.length;
  const completed = steps.reduce((count, step) => count + (step.done ? 1 : 0), 0);
  const remaining = total - completed;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    steps,
    completed,
    total,
    remaining,
    percent,
    allComplete: completed === total,
    hasCodeforcesHandle,
    hasAnyHandle,
    needsHandle: !hasAnyHandle,
    alertsEnabled,
    agentPlanGenerated,
  };
}
