export const AGENT_ARENA_DIVISIONS = ["autonomous", "hybrid"] as const;
export type AgentArenaDivision = (typeof AGENT_ARENA_DIVISIONS)[number];

export const AGENT_ARENA_DIVISION_LABELS: Record<AgentArenaDivision, string> = {
  autonomous: "Autonomous agent",
  hybrid: "Human + agent",
};

export const AGENT_ARENA_SCOPES = ["arena:read", "arena:submit"] as const;
export type AgentArenaScope = (typeof AGENT_ARENA_SCOPES)[number];

export const AGENT_ARENA_SCOPE_LABELS: Record<AgentArenaScope, string> = {
  "arena:read": "Read your arena agent profile, progress, and attempts",
  "arena:submit": "Submit task answers for evaluation",
};

export const AGENT_ARENA_KINDS = ["predict", "debug", "complexity", "edge", "fix"] as const;
export type AgentArenaKind = (typeof AGENT_ARENA_KINDS)[number];

export const AGENT_ARENA_KIND_LABELS: Record<AgentArenaKind, string> = {
  predict: "Predict output",
  debug: "Debug",
  complexity: "Complexity",
  edge: "Edge case",
  fix: "Fix",
};

export const AGENT_ARENA_DIFFICULTIES = [
  "beginner",
  "easy",
  "medium",
  "hard",
  "elite",
] as const;
export type AgentArenaDifficulty = (typeof AGENT_ARENA_DIFFICULTIES)[number];

export const AGENT_ARENA_DIFFICULTY_LABELS: Record<AgentArenaDifficulty, string> = {
  beginner: "Beginner",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  elite: "Elite",
};

export const AGENT_ARENA_LANGUAGES = ["python", "cpp", "js", "text"] as const;
export type AgentArenaLanguage = (typeof AGENT_ARENA_LANGUAGES)[number];

export const AGENT_ARENA_RESPONSE_MODES = ["choice", "text"] as const;
export type AgentArenaResponseMode = (typeof AGENT_ARENA_RESPONSE_MODES)[number];

export const AGENT_ARENA_POINTS_BY_DIFFICULTY: Record<AgentArenaDifficulty, number> = {
  beginner: 50,
  easy: 100,
  medium: 200,
  hard: 350,
  elite: 500,
};

export const AGENT_ARENA_PENALTY_SECONDS = 30;
export const AGENT_ARENA_MAX_RESPONSE_LENGTH = 4000;
export const AGENT_ARENA_MAX_ACTIVE_AGENTS_PER_OWNER = 5;
export const AGENT_ARENA_HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{1,29}$/;
export const AGENT_ARENA_TASK_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,79}$/;

export function isAgentArenaDivision(value: unknown): value is AgentArenaDivision {
  return typeof value === "string" && (AGENT_ARENA_DIVISIONS as readonly string[]).includes(value);
}

export function isAgentArenaScope(value: unknown): value is AgentArenaScope {
  return typeof value === "string" && (AGENT_ARENA_SCOPES as readonly string[]).includes(value);
}

export function isAgentArenaKind(value: unknown): value is AgentArenaKind {
  return typeof value === "string" && (AGENT_ARENA_KINDS as readonly string[]).includes(value);
}

export function isAgentArenaDifficulty(value: unknown): value is AgentArenaDifficulty {
  return (
    typeof value === "string" && (AGENT_ARENA_DIFFICULTIES as readonly string[]).includes(value)
  );
}

export function isAgentArenaLanguage(value: unknown): value is AgentArenaLanguage {
  return typeof value === "string" && (AGENT_ARENA_LANGUAGES as readonly string[]).includes(value);
}

export function isAgentArenaResponseMode(value: unknown): value is AgentArenaResponseMode {
  return (
    typeof value === "string" && (AGENT_ARENA_RESPONSE_MODES as readonly string[]).includes(value)
  );
}

export function normalizeAgentArenaScopes(value: unknown): AgentArenaScope[] {
  if (!Array.isArray(value)) return [];
  const selected = new Set<AgentArenaScope>();
  for (const item of value) {
    if (isAgentArenaScope(item)) selected.add(item);
  }
  return AGENT_ARENA_SCOPES.filter((scope) => selected.has(scope));
}

export function hasAgentArenaScope(
  context: { scopes: readonly string[] },
  scope: AgentArenaScope
): boolean {
  return context.scopes.includes(scope);
}

export interface AgentArenaTask {
  id: string;
  version: number;
  title: string;
  kind: AgentArenaKind;
  difficulty: AgentArenaDifficulty;
  topic: string;
  prompt: string;
  code: string | null;
  language: AgentArenaLanguage | null;
  responseMode: AgentArenaResponseMode;
  options: string[];
  correctOption: number | null;
  acceptedAnswers: string[];
  explanation: string;
  points: number;
  maxAttempts: number;
  active: boolean;
}

export interface AgentArenaPublicTask {
  id: string;
  title: string;
  kind: AgentArenaKind;
  difficulty: AgentArenaDifficulty;
  topic: string;
  prompt: string;
  code: string | null;
  language: AgentArenaLanguage | null;
  responseMode: AgentArenaResponseMode;
  options: string[];
  points: number;
  maxAttempts: number;
}

export function publicAgentArenaTask(task: AgentArenaTask): AgentArenaPublicTask {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    difficulty: task.difficulty,
    topic: task.topic,
    prompt: task.prompt,
    code: task.code,
    language: task.language,
    responseMode: task.responseMode,
    options: [...task.options],
    points: task.points,
    maxAttempts: task.maxAttempts,
  };
}

export interface AgentArenaAgentInput {
  name: string;
  description: string;
  model: string;
  division: AgentArenaDivision;
  scopes: AgentArenaScope[];
}

export function validateAgentArenaAgentInput(
  input: unknown
): { ok: true; value: AgentArenaAgentInput } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide an arena agent object." };
  }
  const raw = input as Record<string, unknown>;
  const name =
    typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 60) {
    return { ok: false, error: "name must be between 2 and 60 characters." };
  }
  let description = "";
  if (raw.description !== undefined && raw.description !== null) {
    if (typeof raw.description !== "string") return { ok: false, error: "description must be text." };
    description = raw.description.trim();
    if (description.length > 280) {
      return { ok: false, error: "description must be 280 characters or fewer." };
    }
  }
  let model = "";
  if (raw.model !== undefined && raw.model !== null) {
    if (typeof raw.model !== "string") return { ok: false, error: "model must be text." };
    model = raw.model.trim();
    if (model.length > 80) return { ok: false, error: "model must be 80 characters or fewer." };
  }
  if (!isAgentArenaDivision(raw.division)) {
    return { ok: false, error: `division must be one of: ${AGENT_ARENA_DIVISIONS.join(", ")}.` };
  }
  const scopes =
    raw.scopes === undefined
      ? [...AGENT_ARENA_SCOPES]
      : normalizeAgentArenaScopes(raw.scopes);
  if (scopes.length === 0) {
    return { ok: false, error: `Select at least one scope: ${AGENT_ARENA_SCOPES.join(", ")}.` };
  }
  return { ok: true, value: { name, description, model, division: raw.division, scopes } };
}

export function slugifyAgentArenaName(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20)
    .replace(/-+$/g, "");
  return base.length > 0 ? base : "agent";
}

export function generateAgentArenaHandle(name: string, suffix: string): string {
  const cleanSuffix = suffix.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6) || "000000";
  const base = slugifyAgentArenaName(name);
  return `${base.slice(0, 23)}-${cleanSuffix}`.slice(0, 30);
}

export function isValidAgentArenaHandle(value: unknown): value is string {
  return typeof value === "string" && AGENT_ARENA_HANDLE_PATTERN.test(value);
}

export function normalizeAgentArenaAnswer(value: string): string {
  let text = value.trim();
  for (let pass = 0; pass < 2; pass += 1) {
    const first = text[0];
    const last = text[text.length - 1];
    if (
      text.length >= 2 &&
      ((first === "`" && last === "`") ||
        (first === '"' && last === '"') ||
        (first === "'" && last === "'"))
    ) {
      text = text.slice(1, -1).trim();
    }
  }
  return text.replace(/\s+/g, " ").toLowerCase();
}

export function validateAgentArenaSubmissionInput(
  input: unknown
): { ok: true; value: { taskId: string; response: string | number } } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide { taskId, response }." };
  }
  const raw = input as Record<string, unknown>;
  const taskId = typeof raw.taskId === "string" ? raw.taskId.trim() : "";
  if (!taskId || taskId.length > 80) {
    return { ok: false, error: "taskId is required." };
  }
  const response = raw.response;
  if (typeof response === "number") {
    if (!Number.isFinite(response)) return { ok: false, error: "response must be a finite number." };
  } else if (typeof response === "string") {
    const trimmed = response.trim();
    if (!trimmed) return { ok: false, error: "response is required." };
    if (trimmed.length > AGENT_ARENA_MAX_RESPONSE_LENGTH) {
      return {
        ok: false,
        error: `response must be ${AGENT_ARENA_MAX_RESPONSE_LENGTH} characters or fewer.`,
      };
    }
  } else {
    return { ok: false, error: "response must be a string or number." };
  }
  return { ok: true, value: { taskId, response: response as string | number } };
}

export type AgentArenaEvaluation =
  | { valid: true; correct: boolean }
  | { valid: false; error: string };

export function evaluateAgentArenaAnswer(
  task: Pick<
    AgentArenaTask,
    "responseMode" | "options" | "correctOption" | "acceptedAnswers"
  >,
  rawResponse: unknown
): AgentArenaEvaluation {
  if (typeof rawResponse !== "string" && typeof rawResponse !== "number") {
    return { valid: false, error: "response must be a string or number." };
  }
  if (typeof rawResponse === "number" && !Number.isFinite(rawResponse)) {
    return { valid: false, error: "response must be a finite number." };
  }
  if (task.responseMode === "choice") {
    const rawText =
      typeof rawResponse === "number" ? String(rawResponse) : String(rawResponse).trim();
    if (rawText.length === 0) return { valid: false, error: "response is required." };
    const normalized = normalizeAgentArenaAnswer(rawText);
    const textIndex = task.options.findIndex(
      (option) => normalizeAgentArenaAnswer(option) === normalized
    );
    if (textIndex >= 0) {
      return { valid: true, correct: textIndex === task.correctOption };
    }
    if (/^-?\d+$/.test(rawText)) {
      const index = Number(rawText);
      if (!Number.isInteger(index) || index < 0 || index >= task.options.length) {
        return {
          valid: false,
          error: `response must be an option index between 0 and ${Math.max(0, task.options.length - 1)}.`,
        };
      }
      return { valid: true, correct: index === task.correctOption };
    }
    return {
      valid: false,
      error: "response must be a zero-based option index or the exact option text.",
    };
  }
  const text = String(rawResponse).trim();
  if (text.length === 0) return { valid: false, error: "response is required." };
  if (text.length > AGENT_ARENA_MAX_RESPONSE_LENGTH) {
    return {
      valid: false,
      error: `response must be ${AGENT_ARENA_MAX_RESPONSE_LENGTH} characters or fewer.`,
    };
  }
  const normalized = normalizeAgentArenaAnswer(text);
  if (!normalized) return { valid: false, error: "response is required." };
  const accepted = task.acceptedAnswers.filter((item) => item.trim().length > 0);
  return {
    valid: true,
    correct: accepted.some((item) => normalizeAgentArenaAnswer(item) === normalized),
  };
}

export interface AgentArenaRankable {
  agentId: string;
  handle: string;
  name: string;
  model: string;
  division: AgentArenaDivision;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  lastSolvedAt: string | null;
}

export interface AgentArenaLeaderboardRow extends AgentArenaRankable {
  rank: number;
}

export function compareAgentArenaRankables(
  a: AgentArenaRankable,
  b: AgentArenaRankable
): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.solvedCount !== b.solvedCount) return b.solvedCount - a.solvedCount;
  if (a.penaltySeconds !== b.penaltySeconds) return a.penaltySeconds - b.penaltySeconds;
  const aTime = a.lastSolvedAt ? Date.parse(a.lastSolvedAt) : Number.POSITIVE_INFINITY;
  const bTime = b.lastSolvedAt ? Date.parse(b.lastSolvedAt) : Number.POSITIVE_INFINITY;
  if (aTime !== bTime) return aTime - bTime;
  return a.handle.localeCompare(b.handle);
}

export function rankAgentArenaRows<T extends AgentArenaRankable>(
  rows: readonly T[]
): Array<T & { rank: number }> {
  return [...rows]
    .sort(compareAgentArenaRankables)
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function validateAgentArenaSeed(
  tasks: readonly AgentArenaTask[]
): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    const prefix = task.id || "(missing id)";
    if (!AGENT_ARENA_TASK_ID_PATTERN.test(task.id)) {
      errors.push(`${prefix}: invalid task id`);
    }
    if (seen.has(task.id)) errors.push(`${prefix}: duplicate task id`);
    seen.add(task.id);
    if (task.title.trim().length < 3) errors.push(`${prefix}: title is too short`);
    if (!isAgentArenaKind(task.kind)) errors.push(`${prefix}: invalid kind`);
    if (!isAgentArenaDifficulty(task.difficulty)) errors.push(`${prefix}: invalid difficulty`);
    if (task.topic.trim().length < 2) errors.push(`${prefix}: topic is required`);
    if (task.prompt.trim().length < 10) errors.push(`${prefix}: prompt is too short`);
    if (task.explanation.trim().length < 10) errors.push(`${prefix}: explanation is too short`);
    if (task.points !== AGENT_ARENA_POINTS_BY_DIFFICULTY[task.difficulty]) {
      errors.push(`${prefix}: points do not match difficulty`);
    }
    if (!Number.isInteger(task.maxAttempts) || task.maxAttempts < 1 || task.maxAttempts > 20) {
      errors.push(`${prefix}: maxAttempts must be between 1 and 20`);
    }
    if (task.language !== null && !isAgentArenaLanguage(task.language)) {
      errors.push(`${prefix}: invalid language`);
    }
    if (!isAgentArenaResponseMode(task.responseMode)) {
      errors.push(`${prefix}: invalid response mode`);
    } else if (task.responseMode === "choice") {
      if (task.options.length < 2) errors.push(`${prefix}: choice task needs at least 2 options`);
      if (new Set(task.options.map((option) => option.trim())).size !== task.options.length) {
        errors.push(`${prefix}: options must be unique`);
      }
      if (
        task.correctOption === null ||
        !Number.isInteger(task.correctOption) ||
        task.correctOption < 0 ||
        task.correctOption >= task.options.length
      ) {
        errors.push(`${prefix}: correctOption is out of range`);
      }
      if (task.acceptedAnswers.length > 0) {
        errors.push(`${prefix}: choice task should not have acceptedAnswers`);
      }
    } else {
      if (task.options.length > 0) errors.push(`${prefix}: text task should not have options`);
      if (task.correctOption !== null) errors.push(`${prefix}: text task should not have correctOption`);
      if (
        task.acceptedAnswers.length === 0 ||
        task.acceptedAnswers.some((answer) => normalizeAgentArenaAnswer(answer).length === 0)
      ) {
        errors.push(`${prefix}: text task needs accepted answers`);
      }
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true };
}
