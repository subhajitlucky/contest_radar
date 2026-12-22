import {
  ARENA_CODE_LANGUAGES,
  ARENA_CODE_MAX_SOURCE_CHARS,
  isArenaCodeLanguage,
  validateCodeSubmissionInput,
  type ArenaCodeLanguage,
} from "./arenaCode";

export const ARENA_RUN_MODES = ["sample", "custom"] as const;
export type ArenaCodeRunMode = (typeof ARENA_RUN_MODES)[number];

export const ARENA_RUN_STATUSES = ["queued", "judging", "completed"] as const;
export type ArenaCodeRunStatus = (typeof ARENA_RUN_STATUSES)[number];

export const ARENA_RUN_VERDICTS = [
  "ok",
  "wrong_answer",
  "compile_error",
  "runtime_error",
  "time_limit_exceeded",
  "memory_limit_exceeded",
  "internal_error",
] as const;
export type ArenaCodeRunVerdict = (typeof ARENA_RUN_VERDICTS)[number];

export const ARENA_RUN_VERDICT_LABELS: Record<ArenaCodeRunVerdict, string> = {
  ok: "Passed",
  wrong_answer: "Wrong answer",
  compile_error: "Compile error",
  runtime_error: "Runtime error",
  time_limit_exceeded: "Time limit exceeded",
  memory_limit_exceeded: "Memory limit exceeded",
  internal_error: "Judge internal error",
};

export const ARENA_CODE_MAX_CUSTOM_INPUT_CHARS = 10_000;
export const ARENA_CODE_MAX_RUN_OUTPUT_CHARS = 65_536;
export const ARENA_CODE_MAX_PENDING_RUNS = 1;

export function isArenaCodeRunMode(value: unknown): value is ArenaCodeRunMode {
  return typeof value === "string" && (ARENA_RUN_MODES as readonly string[]).includes(value);
}

export function isArenaCodeRunVerdict(value: unknown): value is ArenaCodeRunVerdict {
  return typeof value === "string" && (ARENA_RUN_VERDICTS as readonly string[]).includes(value);
}

export function normalizeRunOutput(value: string): string {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "");
}

export function outputsMatch(actual: string, expected: string): boolean {
  return normalizeRunOutput(actual) === normalizeRunOutput(expected);
}

export function truncateRunOutput(value: string, max = ARENA_CODE_MAX_RUN_OUTPUT_CHARS): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export interface ArenaCodeRunView {
  id: string;
  problemId: string;
  language: ArenaCodeLanguage;
  mode: ArenaCodeRunMode;
  sampleIndex: number | null;
  status: ArenaCodeRunStatus;
  verdict: ArenaCodeRunVerdict | null;
  output: string | null;
  message: string | null;
  runtimeMs: number | null;
  createdAt: string;
  judgedAt: string | null;
}

export type ArenaCodeRunInput = {
  problemId: string;
  language: ArenaCodeLanguage;
  sourceCode: string;
  mode: ArenaCodeRunMode;
  sampleIndex: number | null;
  customInput: string | null;
};

export function validateArenaCodeRunInput(
  input: unknown
): { ok: true; value: ArenaCodeRunInput } | { ok: false; error: string } {
  const base = validateCodeSubmissionInput(input);
  if (!base.ok) return base;
  const raw = input as Record<string, unknown>;
  if (!isArenaCodeRunMode(raw.mode)) {
    return { ok: false, error: "mode must be sample or custom." };
  }
  if (raw.mode === "sample") {
    let sampleIndex = 0;
    if (raw.sampleIndex !== undefined && raw.sampleIndex !== null) {
      if (
        typeof raw.sampleIndex !== "number" ||
        !Number.isInteger(raw.sampleIndex) ||
        raw.sampleIndex < 0 ||
        raw.sampleIndex > 100
      ) {
        return { ok: false, error: "sampleIndex must be a non-negative integer." };
      }
      sampleIndex = raw.sampleIndex;
    }
    return {
      ok: true,
      value: { ...base.value, mode: "sample", sampleIndex, customInput: null },
    };
  }
  let customInput = "";
  if (raw.customInput !== undefined && raw.customInput !== null) {
    if (typeof raw.customInput !== "string") {
      return { ok: false, error: "customInput must be text." };
    }
    if (raw.customInput.length > ARENA_CODE_MAX_CUSTOM_INPUT_CHARS) {
      return {
        ok: false,
        error: `customInput must be ${ARENA_CODE_MAX_CUSTOM_INPUT_CHARS} characters or fewer.`,
      };
    }
    customInput = raw.customInput;
  }
  return {
    ok: true,
    value: { ...base.value, mode: "custom", sampleIndex: null, customInput },
  };
}

export function validateArenaJudgeRunCompleteInput(input: unknown):
  | {
      ok: true;
      value: {
        runId: number;
        verdict: ArenaCodeRunVerdict;
        output: string | null;
        message: string | null;
        runtimeMs: number;
        workerId: string;
      };
    }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a run completion object." };
  }
  const raw = input as Record<string, unknown>;
  const runId = typeof raw.runId === "number" ? raw.runId : Number.NaN;
  if (!Number.isInteger(runId) || runId <= 0) {
    return { ok: false, error: "runId must be a positive integer." };
  }
  if (!isArenaCodeRunVerdict(raw.verdict)) {
    return { ok: false, error: "Invalid run verdict." };
  }
  let output: string | null = null;
  if (raw.output !== undefined && raw.output !== null) {
    if (typeof raw.output !== "string") return { ok: false, error: "output must be text." };
    if (raw.output.length > 262_144) return { ok: false, error: "output is too large." };
    output = raw.output;
  }
  let message: string | null = null;
  if (raw.message !== undefined && raw.message !== null) {
    if (typeof raw.message !== "string") return { ok: false, error: "message must be text." };
    message = raw.message.trim().slice(0, 500) || null;
  }
  const runtimeMs =
    typeof raw.runtimeMs === "number" && Number.isFinite(raw.runtimeMs) && raw.runtimeMs >= 0
      ? Math.round(raw.runtimeMs)
      : Number.NaN;
  if (!Number.isFinite(runtimeMs) || runtimeMs > 600_000) {
    return { ok: false, error: "runtimeMs must be a non-negative number." };
  }
  const workerId = typeof raw.workerId === "string" ? raw.workerId.trim().slice(0, 120) : "";
  if (!workerId) return { ok: false, error: "workerId is required." };
  return { ok: true, value: { runId, verdict: raw.verdict, output, message, runtimeMs, workerId } };
}

export function canAgentBridgeSubmit(policy: string): boolean {
  return policy === "agent-allowed";
}

export const ARENA_STUDIO_LANGUAGES = ARENA_CODE_LANGUAGES;
export const ARENA_STUDIO_MAX_SOURCE_CHARS = ARENA_CODE_MAX_SOURCE_CHARS;
export { isArenaCodeLanguage };
