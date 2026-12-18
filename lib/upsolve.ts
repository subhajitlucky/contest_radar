import { randomBytes } from "node:crypto";
import { isPerformancePlatform, type PerformancePlatform } from "./performance";

export type UpsolveStatus = "todo" | "doing" | "done";

export type UpsolveItem = {
  id: string;
  platform: PerformancePlatform;
  contestId: string;
  problemKey: string;
  problemName: string;
  url: string | null;
  tags: string[];
  difficulty: number | null;
  status: UpsolveStatus;
  source: string;
  notes: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type UpsolveDraft = {
  platform: PerformancePlatform;
  contestId: string;
  problemKey: string;
  problemName: string;
  url: string | null;
  tags: string[];
  difficulty: number | null;
};

export function normalizeUpsolveTags(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = item.trim().toLowerCase().slice(0, 32);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 8) break;
  }
  return tags;
}

function slugifyProblemName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "problem"
  );
}

export function validateUpsolveInput(
  input: unknown,
  defaultPlatform: PerformancePlatform = "codeforces"
):
  | { ok: true; value: UpsolveDraft }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide an object with problem details." };
  }
  const raw = input as Record<string, unknown>;
  const platformRaw = typeof raw.platform === "string" ? raw.platform.trim().toLowerCase() : defaultPlatform;
  if (!isPerformancePlatform(platformRaw)) {
    return { ok: false, error: "Unsupported platform." };
  }
  const platform = platformRaw;
  const problemName =
    typeof raw.problemName === "string" || typeof raw.name === "string"
      ? String(raw.problemName ?? raw.name).trim()
      : "";
  if (!problemName || problemName.length > 160) {
    return { ok: false, error: "Problem name must be 1–160 characters." };
  }
  const contestId =
    typeof raw.contestId === "string" || typeof raw.contestId === "number"
      ? String(raw.contestId).trim().slice(0, 64)
      : "";
  const problemKeyRaw =
    typeof raw.problemKey === "string" || typeof raw.problemKey === "number"
      ? String(raw.problemKey).trim().slice(0, 80)
      : "";
  const problemKey = problemKeyRaw || slugifyProblemName(problemName);
  let url: string | null = null;
  if (typeof raw.url === "string" && raw.url.trim()) {
    try {
      const parsed = new URL(raw.url.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return { ok: false, error: "Problem URL must be http or https." };
      }
      url = parsed.toString().slice(0, 500);
    } catch {
      return { ok: false, error: "Enter a valid problem URL." };
    }
  }
  let difficulty: number | null = null;
  if (raw.difficulty !== undefined && raw.difficulty !== null && raw.difficulty !== "") {
    const parsed = typeof raw.difficulty === "number" ? raw.difficulty : Number(raw.difficulty);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 5000) {
      return { ok: false, error: "Difficulty must be a number between 1 and 5000." };
    }
    difficulty = Math.round(parsed);
  }
  return {
    ok: true,
    value: {
      platform,
      contestId,
      problemKey,
      problemName,
      url,
      tags: normalizeUpsolveTags(raw.tags),
      difficulty,
    },
  };
}

export function normalizeUpsolveStatus(value: unknown): UpsolveStatus {
  return value === "doing" || value === "done" || value === "todo" ? value : "todo";
}

export function extractUnsolvedFromCodeforcesStatus(
  rows: unknown[],
  limit = 50
): UpsolveDraft[] {
  type Attempt = {
    contestId: string;
    index: string;
    name: string;
    tags: string[];
    difficulty: number | null;
    solved: boolean;
    lastAttempt: number;
  };
  const byKey = new Map<string, Attempt>();

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const contestId =
      typeof item.contestId === "number" || typeof item.contestId === "string"
        ? String(item.contestId)
        : "";
    const problem = item.problem;
    if (!contestId || !problem || typeof problem !== "object") continue;
    const problemRecord = problem as Record<string, unknown>;
    const index = typeof problemRecord.index === "string" ? problemRecord.index.trim() : "";
    const name = typeof problemRecord.name === "string" ? problemRecord.name.trim() : "";
    if (!index || !name) continue;
    const key = `${contestId}:${index}`;
    const verdict = typeof item.verdict === "string" ? item.verdict : "";
    const createdAt =
      typeof item.creationTimeSeconds === "number" ? item.creationTimeSeconds : 0;
    const tags = Array.isArray(problemRecord.tags)
      ? normalizeUpsolveTags(problemRecord.tags)
      : [];
    const rating =
      typeof problemRecord.rating === "number" && Number.isFinite(problemRecord.rating)
        ? Math.round(problemRecord.rating)
        : null;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        contestId,
        index,
        name,
        tags,
        difficulty: rating,
        solved: verdict === "OK",
        lastAttempt: createdAt,
      });
    } else {
      if (verdict === "OK") existing.solved = true;
      existing.lastAttempt = Math.max(existing.lastAttempt, createdAt);
      if (existing.tags.length === 0 && tags.length > 0) existing.tags = tags;
      if (existing.difficulty === null && rating !== null) existing.difficulty = rating;
    }
  }

  return Array.from(byKey.values())
    .filter((attempt) => !attempt.solved)
    .sort((a, b) => b.lastAttempt - a.lastAttempt)
    .slice(0, Math.max(1, limit))
    .map((attempt) => ({
      platform: "codeforces" as const,
      contestId: attempt.contestId,
      problemKey: attempt.index,
      problemName: `${attempt.index}. ${attempt.name}`,
      url: `https://codeforces.com/contest/${attempt.contestId}/problem/${attempt.index}`,
      tags: attempt.tags,
      difficulty: attempt.difficulty,
    }));
}

export function generateHandleVerificationCode(): string {
  return `CR-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function matchesHandleVerificationCode(
  profile: unknown,
  code: string
): boolean {
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode) return false;
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) return false;
  const record = profile as Record<string, unknown>;
  const fields = ["firstName", "lastName", "organization", "city", "country"];
  return fields.some((field) => {
    const value = record[field];
    return (
      typeof value === "string" &&
      value.toUpperCase().includes(normalizedCode)
    );
  });
}
