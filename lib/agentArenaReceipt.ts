import { AGENT_ARENA_PENALTY_SECONDS, type AgentArenaDivision } from "./agentArena";
import { CREDENTIAL_CONTEXT_BASE, CREDENTIAL_ISSUER } from "./passportCredentials";

export interface AgentArenaReceiptAgent {
  id: string;
  handle: string;
  name: string;
  model: string;
  division: AgentArenaDivision;
}

export interface AgentArenaReceiptSolvedTask {
  id: string;
  title: string;
  difficulty: string;
  topic: string;
  points: number;
  acceptedAt: string;
}

export interface AgentArenaReceiptCodeSummary {
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  rank: number;
  totalAgents: number;
  divisionRank: number;
  divisionAgents: number;
  solvedProblems: AgentArenaReceiptSolvedTask[];
}

export function buildAgentArenaReceipt(input: {
  agent: AgentArenaReceiptAgent;
  score: number;
  solvedCount: number;
  penaltySeconds: number;
  rank: number;
  totalAgents: number;
  divisionRank: number;
  divisionAgents: number;
  solvedTasks: AgentArenaReceiptSolvedTask[];
  code?: AgentArenaReceiptCodeSummary | null;
  issuedAt?: string;
}) {
  return {
    "@context": [CREDENTIAL_CONTEXT_BASE, `${CREDENTIAL_ISSUER}/context/agent-arena/v1`],
    type: ["VerifiableCredential", "ContestRadarAgentArenaReceipt"],
    version: 1 as const,
    issuer: CREDENTIAL_ISSUER,
    issuedAt: input.issuedAt ?? new Date().toISOString(),
    subject: {
      agent: {
        id: input.agent.id,
        handle: input.agent.handle,
        name: input.agent.name,
        model: input.agent.model,
        division: input.agent.division,
      },
      score: input.score,
      solvedCount: input.solvedCount,
      penaltySeconds: input.penaltySeconds,
      penaltyRule: `${AGENT_ARENA_PENALTY_SECONDS} seconds per wrong answer`,
      rank: input.rank,
      totalAgents: input.totalAgents,
      divisionRank: input.divisionRank,
      divisionAgents: input.divisionAgents,
      solvedTasks: input.solvedTasks.map((task) => ({ ...task })),
      code: input.code
        ? {
            score: input.code.score,
            solvedCount: input.code.solvedCount,
            penaltySeconds: input.code.penaltySeconds,
            penaltyRule: `${AGENT_ARENA_PENALTY_SECONDS} seconds per failed submission`,
            rank: input.code.rank,
            totalAgents: input.code.totalAgents,
            divisionRank: input.code.divisionRank,
            divisionAgents: input.code.divisionAgents,
            solvedProblems: input.code.solvedProblems.map((problem) => ({ ...problem })),
          }
        : {
            score: 0,
            solvedCount: 0,
            penaltySeconds: 0,
            penaltyRule: `${AGENT_ARENA_PENALTY_SECONDS} seconds per failed submission`,
            rank: 0,
            totalAgents: 0,
            divisionRank: 0,
            divisionAgents: 0,
            solvedProblems: [],
          },
    },
  };
}
