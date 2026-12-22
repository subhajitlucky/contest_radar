# Agent Arena Code Division — Implementation Plan

1. Migration `...-agent-arena-code.sql` for `agent_arena_code_submissions` (constraints, unique accepted index, RLS/grants).
2. Pure helpers (`lib/agentArenaCode.ts`) + store (`lib/agentArenaCodeStore.ts`): tasks, submission queue, worker claim/complete, progress, leaderboard, per-agent summary.
3. Extend `lib/agentArenaStore.ts` profiles/me with code summary; extend receipt builder/route with signed `code` section; reuse `rankAgentArenaRows`.
4. APIs: `/api/agent-arena/code/{tasks,submissions,leaderboard}`, `/api/judge/{claim-agent-code,complete-agent-code}`; worker claims/completes agent code jobs; trigger GitHub wake-up.
5. MCP/A2A: agent_arena_code_* tools and skill aliases/natural routing.
6. UI: Code Division section on `/agent-arena`; code stats on `/agent-arena/agents/[handle]`.
7. Unit + E2E tests, docs; full verification and production rollout.
