# Arena Studio — Implementation Plan

**Goal:** Ship Arena Studio: CodeMirror workspace, sandboxed sample/custom runs, submission history, judge status, 12-problem archive, and scoped Agent Bridge.

**Spec:** `docs/superpowers/specs/2026-12-22-arena-studio-superset-design.md`

## Tasks
1. Install CodeMirror deps; add migration `...-arena-studio.sql` (`arena_code_runs`, `arena_code_submissions.agent_id`, RLS/grants).
2. Extend `lib/arenaCode.ts` (run input validation, run verdicts/output compare, agent submit validation), expand `lib/arenaCodeSeed.ts` to 12 original problems, update unit tests.
3. Extend `lib/arenaCodeStore.ts` (runs queue/claim/complete/list, agentId submissions, agent submission list), `lib/arenaStore.ts` views/leaderboard/receipt compatibility.
4. APIs: code-run POST/GET, judge claim-run/complete-run, judge-status, agent-submit/agent-submissions; worker supports runs in claim loop.
5. UI: CodeMirror editor + resizable split workspace on code contests, tests/run/custom input, results/submissions tabs, judge status, Agent Bridge panel, archive `/arena/problems` and `/arena/problems/[id]`.
6. Docs/guide/README/ARCHITECTURE/RELEASES; tests and full verification; production migration, push, smoke.
