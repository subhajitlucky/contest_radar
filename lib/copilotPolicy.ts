import type { AiPolicy, AiPolicyRow } from "./aiPolicy";
import type { Contest } from "./contestTypes";

export const COPILOT_ACTIONS = [
  "time_check",
  "checklist",
  "ambient_brief",
  "edge_cases",
  "stress_test",
  "complexity_review",
  "solution_help",
] as const;
export type CopilotAction = (typeof COPILOT_ACTIONS)[number];

export type CopilotGuardrails = {
  policy: AiPolicy;
  label: string;
  mode: "human-only" | "limited-ai" | "ai-allowed" | "disclosed-ai" | "unknown";
  allowedActions: CopilotAction[];
  blockedActions: CopilotAction[];
  disclosureRequired: boolean;
  canUseAi: boolean;
  summary: string;
};

export function isCopilotAction(value: unknown): value is CopilotAction {
  return typeof value === "string" && (COPILOT_ACTIONS as readonly string[]).includes(value);
}

export function resolveCopilotGuardrails(policy: AiPolicy): CopilotGuardrails {
  const basic: CopilotAction[] = ["time_check", "checklist", "ambient_brief"];
  if (policy === "human-only") {
    return {
      policy,
      label: "Human-only",
      mode: "human-only",
      allowedActions: basic,
      blockedActions: ["edge_cases", "stress_test", "complexity_review", "solution_help"],
      disclosureRequired: false,
      canUseAi: false,
      summary:
        "Human-only mode: timing, checklists, and ambient reminders only. No solution, algorithm, stress-test, or edge-case help.",
    };
  }
  if (policy === "limited-ai") {
    return {
      policy,
      label: "Limited AI",
      mode: "limited-ai",
      allowedActions: [...basic, "edge_cases", "complexity_review"],
      blockedActions: ["stress_test", "solution_help"],
      disclosureRequired: true,
      canUseAi: true,
      summary:
        "Limited-AI mode: checklists, timing, edge-case prompts, and complexity review are allowed; solution help and full stress-test generation stay blocked.",
    };
  }
  if (policy === "ai-allowed") {
    return {
      policy,
      label: "AI-allowed",
      mode: "ai-allowed",
      allowedActions: [...basic, "edge_cases", "stress_test", "complexity_review", "solution_help"],
      blockedActions: [],
      disclosureRequired: false,
      canUseAi: true,
      summary:
        "AI-allowed mode: timing, checklists, edge cases, stress tests, complexity review, and solution help are permitted by the recorded policy.",
    };
  }
  if (policy === "ai-assisted-disclosure") {
    return {
      policy,
      label: "AI-assisted · disclose",
      mode: "disclosed-ai",
      allowedActions: [...basic, "edge_cases", "stress_test", "complexity_review", "solution_help"],
      blockedActions: [],
      disclosureRequired: true,
      canUseAi: true,
      summary:
        "Disclosed-AI mode: AI help is permitted but must be disclosed. Record an integrity attestation before or after the round.",
    };
  }
  return {
    policy: "unknown",
    label: "Check contest rules",
    mode: "unknown",
    allowedActions: basic,
    blockedActions: ["edge_cases", "stress_test", "complexity_review", "solution_help"],
    disclosureRequired: false,
    canUseAi: false,
    summary:
      "Policy unknown: ContestRadar has not recorded this contest's rules, so only timing, checklist, and ambient reminder tools are enabled.",
  };
}

export function guardrailsForContest(
  policies: readonly AiPolicyRow[],
  platform: string | null,
  contestId: string | number | null | undefined
): CopilotGuardrails {
  if (!platform) return resolveCopilotGuardrails("unknown");
  const normalizedPlatform = platform.toLowerCase();
  const id = contestId === null || contestId === undefined ? "" : String(contestId);
  const exact = id
    ? policies.find((row) => row.platform === normalizedPlatform && row.contestId === id)
    : undefined;
  const fallback = policies.find(
    (row) => row.platform === normalizedPlatform && row.contestId === "*"
  );
  return resolveCopilotGuardrails((exact ?? fallback)?.policy ?? "unknown");
}

export function evaluateCopilotAction(
  guardrails: CopilotGuardrails,
  action: CopilotAction
): { allowed: boolean; disclosureRequired: boolean; reason: string } {
  if (guardrails.allowedActions.includes(action)) {
    return {
      allowed: true,
      disclosureRequired: guardrails.disclosureRequired && action !== "time_check" && action !== "checklist" && action !== "ambient_brief",
      reason: guardrails.disclosureRequired
        ? "Allowed under this policy; remember to disclose AI assistance where required."
        : "Allowed under this policy.",
    };
  }
  return {
    allowed: false,
    disclosureRequired: false,
    reason: `Blocked under ${guardrails.label}: ${guardrails.summary}`,
  };
}

export function buildAmbientBrief(input: {
  contest?: Contest | null;
  guardrails: CopilotGuardrails;
  now?: number;
}): { text: string; lines: string[]; noSpoilers: true } {
  const now = input.now ?? Date.now();
  const lines: string[] = [];
  const contest = input.contest;
  if (!contest) {
    lines.push("No upcoming contest found on the current schedule.");
  } else {
    const start = Date.parse(contest.startTime);
    const end = Date.parse(contest.endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      lines.push(`${contest.name} on ${contest.platform}: start time unavailable.`);
    } else if (now < start) {
      const minutes = Math.max(1, Math.round((start - now) / 60000));
      const hours = Math.floor(minutes / 60);
      const remainder = minutes % 60;
      const countdown = hours > 0 ? `${hours}h ${remainder}m` : `${remainder}m`;
      lines.push(`${contest.name} (${contest.platform}) starts in ${countdown}.`);
    } else if (now <= end) {
      const remaining = Math.max(1, Math.round((end - now) / 60000));
      lines.push(`${contest.name} (${contest.platform}) is LIVE — ${remaining}m remaining.`);
    } else {
      lines.push(`${contest.name} (${contest.platform}) has ended — switch to upsolve mode.`);
    }
    lines.push("Checklist: read all problems first · start with the fastest solve · test samples and one edge case before submitting.");
  }
  lines.push(`Copilot mode: ${input.guardrails.label}. ${input.guardrails.summary}`);
  if (input.guardrails.disclosureRequired) {
    lines.push("Reminder: disclose AI assistance in your integrity attestation after the round.");
  }
  lines.push("Ambient mode never reads problem statements or suggests solutions for human-only rounds.");
  return { text: lines.join(" "), lines, noSpoilers: true };
}
