import {
  ARENA_POINTS_BY_DIFFICULTY,
  type ArenaMix,
} from "./arena";
import type { GymDifficulty } from "./gym";

export const ARENA_CODE_LANGUAGES = ["cpp", "python", "javascript"] as const;
export type ArenaCodeLanguage = (typeof ARENA_CODE_LANGUAGES)[number];

export const ARENA_CODE_LANGUAGE_LABELS: Record<ArenaCodeLanguage, string> = {
  cpp: "C++17",
  python: "Python 3",
  javascript: "JavaScript (Node)",
};

export const ARENA_CODE_VERDICTS = [
  "accepted",
  "wrong_answer",
  "compile_error",
  "runtime_error",
  "time_limit_exceeded",
  "memory_limit_exceeded",
  "internal_error",
] as const;
export type ArenaCodeVerdict = (typeof ARENA_CODE_VERDICTS)[number];

export const ARENA_CODE_VERDICT_LABELS: Record<ArenaCodeVerdict, string> = {
  accepted: "Accepted",
  wrong_answer: "Wrong answer",
  compile_error: "Compile error",
  runtime_error: "Runtime error",
  time_limit_exceeded: "Time limit exceeded",
  memory_limit_exceeded: "Memory limit exceeded",
  internal_error: "Judge internal error",
};

export const ARENA_CODE_SUBMISSION_STATUSES = ["queued", "judging", "completed"] as const;
export type ArenaCodeSubmissionStatus = (typeof ARENA_CODE_SUBMISSION_STATUSES)[number];

export const ARENA_CODE_MAX_SOURCE_CHARS = 65_536;
export const ARENA_CODE_MAX_MESSAGE_CHARS = 500;
export const ARENA_CODE_MAX_PENDING_PER_CONTEST = 3;
export const ARENA_CODE_MIN_TESTS = 1;

export interface ArenaCodeProblem {
  id: string;
  title: string;
  version: number;
  difficulty: GymDifficulty;
  topic: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  starterCode: Record<string, string>;
  active: boolean;
}

export interface ArenaProblemTest {
  id?: number | string;
  problemId: string;
  position: number;
  input: string;
  expectedOutput: string;
  isSample: boolean;
}

export interface ArenaProblemSample {
  input: string;
  output: string;
}

export interface ArenaProblemPublicView {
  id: string;
  title: string;
  difficulty: GymDifficulty;
  topic: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  samples: ArenaProblemSample[];
  starterCode: Record<string, string>;
  points: number;
  position: number;
}

export interface ArenaCodeSubmissionView {
  id: string;
  problemId: string;
  language: ArenaCodeLanguage;
  status: ArenaCodeSubmissionStatus;
  verdict: ArenaCodeVerdict | null;
  passedTests: number;
  totalTests: number;
  runtimeMs: number | null;
  message: string | null;
  createdAt: string;
  judgedAt: string | null;
  agentHandle?: string | null;
}

export function isArenaCodeLanguage(value: unknown): value is ArenaCodeLanguage {
  return typeof value === "string" && (ARENA_CODE_LANGUAGES as readonly string[]).includes(value);
}

export function isArenaCodeVerdict(value: unknown): value is ArenaCodeVerdict {
  return typeof value === "string" && (ARENA_CODE_VERDICTS as readonly string[]).includes(value);
}

export function arenaCodePointsForDifficulty(difficulty: GymDifficulty): number {
  return ARENA_POINTS_BY_DIFFICULTY[difficulty];
}

export function validateCodeSubmissionInput(input: unknown):
  | {
      ok: true;
      value: { problemId: string; language: ArenaCodeLanguage; sourceCode: string };
    }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a code submission object." };
  }
  const raw = input as Record<string, unknown>;
  const problemId = typeof raw.problemId === "string" ? raw.problemId.trim() : "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(problemId) || problemId.length > 80) {
    return { ok: false, error: "Invalid problem id." };
  }
  if (!isArenaCodeLanguage(raw.language)) {
    return {
      ok: false,
      error: `language must be one of: ${ARENA_CODE_LANGUAGES.join(", ")}.`,
    };
  }
  if (typeof raw.sourceCode !== "string") {
    return { ok: false, error: "sourceCode must be text." };
  }
  if (raw.sourceCode.trim().length === 0) {
    return { ok: false, error: "Write some code before submitting." };
  }
  if (raw.sourceCode.length > ARENA_CODE_MAX_SOURCE_CHARS) {
    return {
      ok: false,
      error: `Source code must be ${ARENA_CODE_MAX_SOURCE_CHARS} characters or fewer.`,
    };
  }
  return {
    ok: true,
    value: {
      problemId,
      language: raw.language,
      sourceCode: raw.sourceCode,
    },
  };
}

export function validateArenaJudgeCompleteInput(input: unknown):
  | {
      ok: true;
      value: {
        submissionId: number;
        verdict: ArenaCodeVerdict;
        passedTests: number;
        totalTests: number;
        runtimeMs: number;
        message: string | null;
        workerId: string;
      };
    }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Provide a completion object." };
  }
  const raw = input as Record<string, unknown>;
  const submissionId =
    typeof raw.submissionId === "number"
      ? raw.submissionId
      : typeof raw.submissionId === "string" && /^\d{1,18}$/.test(raw.submissionId)
        ? Number(raw.submissionId)
        : Number.NaN;
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return { ok: false, error: "submissionId must be a positive integer." };
  }
  if (!isArenaCodeVerdict(raw.verdict)) {
    return { ok: false, error: "Invalid verdict." };
  }
  const passedTests = raw.passedTests;
  const totalTests = raw.totalTests;
  if (
    typeof passedTests !== "number" ||
    !Number.isInteger(passedTests) ||
    passedTests < 0 ||
    typeof totalTests !== "number" ||
    !Number.isInteger(totalTests) ||
    totalTests < 0 ||
    totalTests > 200 ||
    passedTests > totalTests
  ) {
    return { ok: false, error: "passedTests/totalTests must be valid non-negative integers." };
  }
  const runtimeMs = raw.runtimeMs === undefined ? 0 : raw.runtimeMs;
  if (
    typeof runtimeMs !== "number" ||
    !Number.isInteger(runtimeMs) ||
    runtimeMs < 0 ||
    runtimeMs > 600_000
  ) {
    return { ok: false, error: "runtimeMs must be an integer between 0 and 600000." };
  }
  const messageRaw =
    typeof raw.message === "string" ? raw.message.trim().slice(0, ARENA_CODE_MAX_MESSAGE_CHARS) : "";
  const workerId = typeof raw.workerId === "string" ? raw.workerId.trim().slice(0, 120) : "";
  if (!workerId) return { ok: false, error: "workerId is required." };
  return {
    ok: true,
    value: {
      submissionId,
      verdict: raw.verdict,
      passedTests,
      totalTests,
      runtimeMs,
      message: messageRaw || null,
      workerId,
    },
  };
}

const CODE_MIX_SLOTS: Record<ArenaMix, GymDifficulty[][]> = {
  balanced: [
    ["beginner", "easy"],
    ["easy", "medium"],
    ["hard", "elite"],
    ["beginner", "easy"],
    ["medium"],
    ["hard", "elite"],
  ],
  beginner: [
    ["beginner"],
    ["easy"],
    ["beginner", "easy"],
    ["easy"],
    ["beginner"],
    ["easy", "medium"],
  ],
  advanced: [
    ["medium"],
    ["hard"],
    ["medium", "hard"],
    ["hard"],
    ["elite"],
    ["medium", "hard", "elite"],
  ],
};

function codeHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function selectArenaCodeProblems(
  problems: readonly ArenaCodeProblem[],
  input: { mix: ArenaMix; count: number; seed: string }
): ArenaCodeProblem[] {
  const active = problems.filter((problem) => problem.active);
  const count = Math.max(3, Math.min(6, Math.trunc(input.count)));
  const chosen: ArenaCodeProblem[] = [];
  const chosenIds = new Set<string>();
  const chosenTopics = new Set<string>();
  const slots = CODE_MIX_SLOTS[input.mix] ?? CODE_MIX_SLOTS.balanced;
  const score = (problem: ArenaCodeProblem, slot: number) =>
    codeHash(`${input.seed}:${slot}:${problem.id}`);

  for (let slot = 0; slot < count; slot += 1) {
    const bands = slots[slot % slots.length];
    let pool = active.filter(
      (problem) => !chosenIds.has(problem.id) && bands.includes(problem.difficulty)
    );
    if (pool.length === 0) pool = active.filter((problem) => !chosenIds.has(problem.id));
    if (pool.length === 0) break;
    const sorted = [...pool].sort(
      (a, b) => score(a, slot) - score(b, slot) || a.id.localeCompare(b.id)
    );
    const pick =
      sorted.find((problem) => !chosenTopics.has(problem.topic)) ?? sorted[0];
    chosen.push(pick);
    chosenIds.add(pick.id);
    chosenTopics.add(pick.topic);
  }
  return chosen;
}

export function arenaProblemPublicView(
  problem: ArenaCodeProblem,
  meta: { points: number; position: number; samples: readonly ArenaProblemSample[] }
): ArenaProblemPublicView {
  const starterCode: Record<string, string> = {};
  for (const language of ARENA_CODE_LANGUAGES) {
    const starter = problem.starterCode[language];
    if (typeof starter === "string") starterCode[language] = starter;
  }
  return {
    id: problem.id,
    title: problem.title,
    difficulty: problem.difficulty,
    topic: problem.topic,
    statement: problem.statement,
    inputFormat: problem.inputFormat,
    outputFormat: problem.outputFormat,
    constraints: problem.constraints,
    timeLimitMs: problem.timeLimitMs,
    memoryLimitMb: problem.memoryLimitMb,
    samples: meta.samples.map((sample) => ({
      input: sample.input,
      output: sample.output,
    })),
    starterCode,
    points: meta.points,
    position: meta.position,
  };
}
