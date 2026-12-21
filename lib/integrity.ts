import type { AiPolicy, AiPolicyRow } from "./aiPolicy";
import { hashUserId } from "./credentials";
import { normalizePlatforms } from "./calendarPlan";
import type { PlatformKey } from "./contestTypes";

export const AI_USE_MODES = ["none", "limited", "assisted", "agent-allowed"] as const;
export type AiUseMode = (typeof AI_USE_MODES)[number];

export const AI_USE_LABELS: Record<AiUseMode, string> = {
  none: "No AI used",
  limited: "Limited AI use",
  assisted: "AI-assisted",
  "agent-allowed": "Agent allowed / used",
};

export function isAiUseMode(value: unknown): value is AiUseMode {
  return typeof value === "string" && (AI_USE_MODES as readonly string[]).includes(value);
}

export function checkPolicyCompatibility(
  policy: AiPolicy,
  aiUse: AiUseMode
): { ok: true; note: string } | { ok: false; error: string } {
  if (aiUse === "none") {
    return { ok: true, note: "No-AI declaration is compatible with every policy." };
  }
  if (policy === "human-only") {
    return { ok: false, error: "This contest is human-only; only a no-AI declaration can be attested." };
  }
  if (policy === "unknown") {
    return {
      ok: false,
      error: "The contest policy is unknown — confirm the official rules before attesting AI use.",
    };
  }
  if (policy === "limited-ai") {
    if (aiUse === "limited") {
      return { ok: true, note: "Limited AI use matches the limited-ai policy." };
    }
    return {
      ok: false,
      error: "This contest allows only limited AI use (for example translation or syntax help).",
    };
  }
  if (policy === "ai-allowed") {
    return { ok: true, note: "AI use is allowed by this contest policy." };
  }
  // ai-assisted-disclosure
  if (aiUse === "assisted" || aiUse === "agent-allowed") {
    return { ok: true, note: "AI assistance is allowed when disclosed." };
  }
  return { ok: true, note: "Limited AI is compatible with the disclosure policy." };
}

export function validateAttestationInput(input: unknown): {
  ok: true;
  value: {
    platform: PlatformKey;
    contestId: string;
    contestName: string;
    aiUse: AiUseMode;
    toolsUsed: string[];
    declaration: string;
  };
} | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide an attestation object." };
  }
  const raw = input as Record<string, unknown>;
  const platformRaw = typeof raw.platform === "string" ? raw.platform.trim().toLowerCase() : "";
  const [platform] = normalizePlatforms([platformRaw]);
  if (!platform) return { ok: false, error: "Unsupported platform." };
  const contestId =
    typeof raw.contestId === "string" || typeof raw.contestId === "number"
      ? String(raw.contestId).trim().slice(0, 80)
      : "";
  if (!contestId) return { ok: false, error: "contestId is required." };
  const contestName =
    typeof raw.contestName === "string" ? raw.contestName.trim().slice(0, 200) : "";
  if (!contestName) return { ok: false, error: "contestName is required." };
  if (!isAiUseMode(raw.aiUse)) {
    return { ok: false, error: `aiUse must be one of: ${AI_USE_MODES.join(", ")}.` };
  }
  const rawTools = Array.isArray(raw.toolsUsed)
    ? raw.toolsUsed
    : typeof raw.toolsUsed === "string"
      ? raw.toolsUsed.split(",")
      : [];
  const toolsUsed: string[] = [];
  const seen = new Set<string>();
  for (const item of rawTools) {
    if (typeof item !== "string") continue;
    const tool = item.trim().slice(0, 40);
    if (!tool || seen.has(tool.toLowerCase())) continue;
    seen.add(tool.toLowerCase());
    toolsUsed.push(tool);
    if (toolsUsed.length >= 8) break;
  }
  if (raw.aiUse !== "none" && toolsUsed.length === 0) {
    return { ok: false, error: "List at least one AI tool or assistant used." };
  }
  const declarationRaw = typeof raw.declaration === "string" ? raw.declaration.trim() : "";
  const declaration =
    declarationRaw.length > 0
      ? declarationRaw.slice(0, 300)
      : "I declare I followed the contest's stated rules and AI-use policy.";
  if (declaration.length < 10) {
    return { ok: false, error: "Declaration must be at least 10 characters." };
  }
  return {
    ok: true,
    value: { platform, contestId, contestName, aiUse: raw.aiUse, toolsUsed, declaration },
  };
}

export interface StoredAttestation {
  id: string;
  platform: string;
  contestId: string;
  contestName: string;
  aiUse: AiUseMode;
  toolsUsed: string[];
  policy: AiPolicy;
  policySourceUrl: string | null;
  declaration: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface IntegrityCredential {
  "@context": string[];
  type: string[];
  version: 1;
  issuer: string;
  issuedAt: string;
  subject: {
    userIdHash: string;
    attestationId: string;
    contest: { platform: string; contestId: string; name: string };
    aiUse: AiUseMode;
    toolsUsed: string[];
    policy: AiPolicy;
    policySourceUrl: string | null;
    declaration: string;
  };
}

export function buildIntegrityCredential(
  userId: string,
  attestation: StoredAttestation,
  now: number | Date = Date.now()
): IntegrityCredential {
  const issuedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  return {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://contestradar.vercel.app/context/integrity/v1",
    ],
    type: ["VerifiableCredential", "ContestRadarIntegrityAttestation"],
    version: 1,
    issuer: "https://contestradar.vercel.app",
    issuedAt,
    subject: {
      userIdHash: hashUserId(userId),
      attestationId: attestation.id,
      contest: {
        platform: attestation.platform,
        contestId: attestation.contestId,
        name: attestation.contestName,
      },
      aiUse: attestation.aiUse,
      toolsUsed: attestation.toolsUsed,
      policy: attestation.policy,
      policySourceUrl: attestation.policySourceUrl,
      declaration: attestation.declaration,
    },
  };
}

export function attestationFromRow(row: Record<string, unknown>): StoredAttestation {
  const aiUse = isAiUseMode(row.ai_use) ? row.ai_use : "none";
  const policy = typeof row.policy === "string" ? (row.policy as AiPolicy) : "unknown";
  return {
    id: String(row.id),
    platform: String(row.platform),
    contestId: String(row.contest_id),
    contestName: String(row.contest_name),
    aiUse,
    toolsUsed: Array.isArray(row.tools_used)
      ? row.tools_used.filter((item): item is string => typeof item === "string")
      : [],
    policy,
    policySourceUrl: typeof row.policy_source_url === "string" ? row.policy_source_url : null,
    declaration: String(row.declaration ?? ""),
    createdAt: row.created_at ? new Date(row.created_at as string).toISOString() : new Date().toISOString(),
    revokedAt: row.revoked_at ? new Date(row.revoked_at as string).toISOString() : null,
  };
}

export function policyForAttestation(row: AiPolicyRow | null | undefined): AiPolicy {
  return row?.policy ?? "unknown";
}
