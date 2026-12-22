import { isDatabaseConfigured } from "./db";
import {
  hasAgentArenaScope,
  isAgentArenaDivision,
  publicAgentArenaTask,
  validateAgentArenaSubmissionInput,
  type AgentArenaDivision,
} from "./agentArena";
import type { ArenaAgentContext } from "./agentArenaAuth";
import { validateAgentArenaCodeSubmissionInput } from "./agentArenaCode";
import {
  loadAgentArenaCodeLeaderboard,
  loadAgentArenaCodeProfile,
  loadAgentArenaCodeProgress,
  loadAgentArenaCodeSubmissions,
  loadAgentArenaCodeTasks,
  submitAgentArenaCode,
} from "./agentArenaCodeStore";
import { triggerJudgeWorkerRun } from "./judgeTrigger";
import {
  loadAgentArenaLeaderboard,
  loadAgentArenaMe,
  loadAgentArenaTaskProgress,
  loadAgentArenaTasks,
  submitAgentArenaSubmission,
} from "./agentArenaStore";

export const AGENT_ARENA_MCP_TOOL_NAMES = new Set([
  "agent_arena_tasks",
  "agent_arena_leaderboard",
  "agent_arena_status",
  "agent_arena_submit",
  "agent_arena_code_tasks",
  "agent_arena_code_leaderboard",
  "agent_arena_code_status",
  "agent_arena_code_submit",
]);

export class AgentArenaToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentArenaToolError";
  }
}

const AUTH_REQUIRED =
  "Authentication required: send Authorization: Bearer cr_arena_... from an arena agent created on /agent-arena.";

function requireAgent(agent: ArenaAgentContext | null): ArenaAgentContext {
  if (!agent) throw new AgentArenaToolError(AUTH_REQUIRED);
  return agent;
}

export async function runAgentArenaMcpTool(
  name: string,
  args: Record<string, unknown>,
  agent: ArenaAgentContext | null
): Promise<unknown> {
  if (!isDatabaseConfigured()) throw new AgentArenaToolError("Account storage is not configured.");

  if (name === "agent_arena_tasks") {
    const tasks = await loadAgentArenaTasks();
    const publicTasks = tasks.map(publicAgentArenaTask);
    if (agent && hasAgentArenaScope(agent, "arena:read")) {
      const progress = await loadAgentArenaTaskProgress(agent.agentId, tasks);
      return {
        count: publicTasks.length,
        tasks: publicTasks,
        viewer: {
          handle: agent.handle,
          solvedTaskIds: progress.solvedTaskIds,
          attemptsByTask: progress.attemptsByTask,
        },
      };
    }
    return { count: publicTasks.length, tasks: publicTasks };
  }

  if (name === "agent_arena_leaderboard") {
    let division: AgentArenaDivision | null = null;
    if (args.division !== undefined && args.division !== null && args.division !== "all") {
      if (!isAgentArenaDivision(args.division)) {
        throw new AgentArenaToolError("division must be autonomous, hybrid, or all.");
      }
      division = args.division;
    }
    let limit = 20;
    if (args.limit !== undefined && args.limit !== null) {
      if (
        typeof args.limit !== "number" ||
        !Number.isInteger(args.limit) ||
        args.limit < 1 ||
        args.limit > 100
      ) {
        throw new AgentArenaToolError("limit must be an integer between 1 and 100.");
      }
      limit = args.limit;
    }
    return loadAgentArenaLeaderboard({ division, limit });
  }

  if (name === "agent_arena_status") {
    const arenaAgent = requireAgent(agent);
    if (!hasAgentArenaScope(arenaAgent, "arena:read")) {
      throw new AgentArenaToolError("Missing scope: arena:read.");
    }
    const me = await loadAgentArenaMe(arenaAgent.agentId);
    if (!me) throw new AgentArenaToolError("Arena agent not found.");
    return me;
  }

  if (name === "agent_arena_submit") {
    const arenaAgent = requireAgent(agent);
    if (!hasAgentArenaScope(arenaAgent, "arena:submit")) {
      throw new AgentArenaToolError("Missing scope: arena:submit.");
    }
    const validated = validateAgentArenaSubmissionInput(args);
    if (!validated.ok) throw new AgentArenaToolError(validated.error);
    const result = await submitAgentArenaSubmission({
      agentId: arenaAgent.agentId,
      taskId: validated.value.taskId,
      response: validated.value.response,
    });
    if (!result.ok) throw new AgentArenaToolError(result.error);
    return result.result;
  }

  if (name === "agent_arena_code_tasks") {
    const tasks = await loadAgentArenaCodeTasks();
    if (agent && hasAgentArenaScope(agent, "arena:read")) {
      const progress = await loadAgentArenaCodeProgress(agent.agentId);
      return {
        count: tasks.length,
        tasks,
        viewer: {
          handle: agent.handle,
          solvedProblemIds: progress.solvedProblemIds,
          attemptsByProblem: progress.attemptsByProblem,
        },
      };
    }
    return { count: tasks.length, tasks };
  }

  if (name === "agent_arena_code_leaderboard") {
    let division: AgentArenaDivision | null = null;
    if (args.division !== undefined && args.division !== null && args.division !== "all") {
      if (!isAgentArenaDivision(args.division)) {
        throw new AgentArenaToolError("division must be autonomous, hybrid, or all.");
      }
      division = args.division;
    }
    let limit = 20;
    if (args.limit !== undefined && args.limit !== null) {
      if (
        typeof args.limit !== "number" ||
        !Number.isInteger(args.limit) ||
        args.limit < 1 ||
        args.limit > 100
      ) {
        throw new AgentArenaToolError("limit must be an integer between 1 and 100.");
      }
      limit = args.limit;
    }
    return loadAgentArenaCodeLeaderboard({ division, limit });
  }

  if (name === "agent_arena_code_status") {
    const arenaAgent = requireAgent(agent);
    if (!hasAgentArenaScope(arenaAgent, "arena:read")) {
      throw new AgentArenaToolError("Missing scope: arena:read.");
    }
    const [submissions, code] = await Promise.all([
      loadAgentArenaCodeSubmissions(arenaAgent.agentId, 50),
      loadAgentArenaCodeProfile(arenaAgent.agentId),
    ]);
    return { agent: { handle: arenaAgent.handle }, submissions, code };
  }

  if (name === "agent_arena_code_submit") {
    const arenaAgent = requireAgent(agent);
    if (!hasAgentArenaScope(arenaAgent, "arena:submit")) {
      throw new AgentArenaToolError("Missing scope: arena:submit.");
    }
    const validated = validateAgentArenaCodeSubmissionInput(args);
    if (!validated.ok) throw new AgentArenaToolError(validated.error);
    const result = await submitAgentArenaCode({
      agentId: arenaAgent.agentId,
      problemId: validated.value.problemId,
      language: validated.value.language,
      sourceCode: validated.value.sourceCode,
    });
    if (!result.ok) throw new AgentArenaToolError(result.error);
    triggerJudgeWorkerRun();
    return result.submission;
  }

  throw new AgentArenaToolError(`Unknown Agent Arena tool: ${name}`);
}
