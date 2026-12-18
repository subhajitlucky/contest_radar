import { getPool, isDatabaseConfigured } from "./db";

export const AI_POLICIES = [
  "unknown",
  "human-only",
  "limited-ai",
  "ai-allowed",
  "ai-assisted-disclosure",
] as const;

export type AiPolicy = (typeof AI_POLICIES)[number];

export const AI_POLICY_META: Record<AiPolicy, { label: string; description: string }> = {
  unknown: {
    label: "Check contest rules",
    description:
      "ContestRadar has not recorded a specific AI policy for this contest. Check the official platform rules before competing.",
  },
  "human-only": {
    label: "Human-only",
    description:
      "AI assistance is not allowed during this contest. Use ContestRadar only for preparation and scheduling.",
  },
  "limited-ai": {
    label: "Limited AI",
    description:
      "AI is restricted to narrow uses (such as translation, syntax completion, or pre-written boilerplate) and must not solve the problem. Read the official rules for the exact limits.",
  },
  "ai-allowed": {
    label: "AI-allowed",
    description: "The organizer allows AI tools during this contest.",
  },
  "ai-assisted-disclosure": {
    label: "AI-assisted · disclose",
    description: "AI assistance is allowed if disclosed according to the organizer's rules.",
  },
};

export type AiPolicyRow = {
  platform: string;
  contestId: string;
  policy: AiPolicy;
  sourceUrl: string | null;
  notes: string | null;
  updatedAt: string | null;
};

export function normalizeAiPolicy(value: unknown): AiPolicy | null {
  return typeof value === "string" && (AI_POLICIES as readonly string[]).includes(value)
    ? (value as AiPolicy)
    : null;
}

export function effectiveAiPolicy(
  rows: readonly AiPolicyRow[],
  platform: string,
  contestId: string | number
): AiPolicyRow {
  const id = String(contestId);
  const exact = rows.find((row) => row.platform === platform && row.contestId === id);
  if (exact) return exact;
  const platformDefault = rows.find((row) => row.platform === platform && row.contestId === "*");
  if (platformDefault) return platformDefault;
  return {
    platform,
    contestId: id,
    policy: "unknown",
    sourceUrl: null,
    notes: null,
    updatedAt: null,
  };
}

export async function readAiPolicies(): Promise<AiPolicyRow[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const result = await getPool().query<{
      platform: string;
      contest_id: string;
      policy: string;
      source_url: string | null;
      notes: string | null;
      updated_at: Date | string | null;
    }>(
      `SELECT platform, contest_id, policy, source_url, notes, updated_at
         FROM contest_ai_policies
        ORDER BY platform ASC, contest_id ASC`
    );
    return result.rows
      .map((row) => {
        const policy = normalizeAiPolicy(row.policy);
        if (!policy) return null;
        return {
          platform: row.platform,
          contestId: row.contest_id,
          policy,
          sourceUrl: row.source_url,
          notes: row.notes,
          updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
        };
      })
      .filter((row): row is AiPolicyRow => row !== null);
  } catch (error) {
    console.error("[aiPolicy] read failed:", error instanceof Error ? error.message : error);
    return [];
  }
}

export type AiPolicyUpsertInput = {
  platform: string;
  contestId?: string;
  policy: string;
  sourceUrl?: string | null;
  notes?: string | null;
};

export function validateAiPolicyUpsert(input: unknown):
  | { ok: true; value: AiPolicyRow }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a policy object." };
  }
  const raw = input as Record<string, unknown>;
  const platform = typeof raw.platform === "string" ? raw.platform.trim().toLowerCase() : "";
  if (!platform) return { ok: false, error: "platform is required." };
  const contestId =
    typeof raw.contestId === "string" || typeof raw.contestId === "number"
      ? String(raw.contestId).trim().slice(0, 80) || "*"
      : "*";
  const policy = normalizeAiPolicy(raw.policy);
  if (!policy) {
    return { ok: false, error: `policy must be one of: ${AI_POLICIES.join(", ")}.` };
  }
  let sourceUrl: string | null = null;
  if (typeof raw.sourceUrl === "string" && raw.sourceUrl.trim()) {
    try {
      const parsed = new URL(raw.sourceUrl.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return { ok: false, error: "sourceUrl must be http or https." };
      }
      sourceUrl = parsed.toString().slice(0, 500);
    } catch {
      return { ok: false, error: "sourceUrl must be a valid URL." };
    }
  }
  const notes =
    typeof raw.notes === "string" && raw.notes.trim()
      ? raw.notes.trim().slice(0, 500)
      : null;
  return {
    ok: true,
    value: {
      platform,
      contestId,
      policy,
      sourceUrl,
      notes,
      updatedAt: null,
    },
  };
}

export async function upsertAiPolicy(row: AiPolicyRow): Promise<AiPolicyRow | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const result = await getPool().query<{ updated_at: Date | string }>(
      `INSERT INTO contest_ai_policies (platform, contest_id, policy, source_url, notes, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (platform, contest_id) DO UPDATE SET
         policy = EXCLUDED.policy,
         source_url = EXCLUDED.source_url,
         notes = EXCLUDED.notes,
         updated_at = NOW()
       RETURNING updated_at`,
      [row.platform, row.contestId || "*", row.policy, row.sourceUrl, row.notes]
    );
    return {
      ...row,
      updatedAt: result.rows[0]?.updated_at
        ? new Date(result.rows[0].updated_at).toISOString()
        : new Date().toISOString(),
    };
  } catch (error) {
    console.error("[aiPolicy] upsert failed:", error instanceof Error ? error.message : error);
    return null;
  }
}
