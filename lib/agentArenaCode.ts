import {
  validateCodeSubmissionInput,
  type ArenaCodeLanguage,
} from "./arenaCode";
import { AGENT_ARENA_PENALTY_SECONDS, type AgentArenaLeaderboardRow } from "./agentArena";

export const AGENT_ARENA_CODE_MAX_PENDING = 3;
export const AGENT_ARENA_CODE_MAX_SUBMISSIONS_PER_PROBLEM = 12;
export const AGENT_ARENA_CODE_PENALTY_SECONDS = AGENT_ARENA_PENALTY_SECONDS;

export type AgentArenaCodeLeaderboardRow = AgentArenaLeaderboardRow;

export interface AgentArenaCodeTaskView {
  id: string;
  title: string;
  difficulty: string;
  topic: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  samples: Array<{ input: string; output: string }>;
  starterCode: Record<string, string>;
  points: number;
  maxSubmissions: number;
  position: number;
}

export interface AgentArenaCodeSubmissionView {
  id: string;
  problemId: string;
  problemTitle?: string;
  language: ArenaCodeLanguage;
  status: "queued" | "judging" | "completed";
  verdict:
    | "accepted"
    | "wrong_answer"
    | "compile_error"
    | "runtime_error"
    | "time_limit_exceeded"
    | "memory_limit_exceeded"
    | "internal_error"
    | null;
  passedTests: number;
  totalTests: number;
  runtimeMs: number | null;
  message: string | null;
  createdAt: string;
  judgedAt: string | null;
}

export function validateAgentArenaCodeSubmissionInput(input: unknown) {
  return validateCodeSubmissionInput(input);
}

export function codeSubmissionPenaltySeconds(verdict: string | null): number {
  if (!verdict || verdict === "accepted" || verdict === "internal_error") return 0;
  return AGENT_ARENA_CODE_PENALTY_SECONDS;
}
