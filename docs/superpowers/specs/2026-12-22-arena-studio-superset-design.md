# Arena Studio — Competitive Programming Superset Design

## Intent and why

ContestRadar already owns the pieces LeetCode and Codeforces users expect — a schedule, alerts, practice, original tasks, club contests, a Docker judge, leaderboards, signed receipts, and an agent-native arena — but the code contest experience is still a plain textarea in a stacked panel. Arena Studio turns Radar Arena into a professional, IDE-grade competitive workspace that matches the table stakes of those platforms and adds capabilities they do not have together: sandboxed sample/custom runs, live judge transparency, and a scoped Agent Bridge.

## Goals

1. **Arena Studio workbench on code contests** (`/arena/[slug]`):
   - Desktop split-pane workspace: resizable problem statement pane + CodeMirror 6 editor pane; mobile uses Problem / Code / Results tabs.
   - CodeMirror 6 with language-aware syntax highlighting (C++17, Python 3, JavaScript), line numbers, bracket matching, auto-indent, history/keymap, fullscreen/zen mode, reset to starter, and `Ctrl/Cmd+Enter` submit.
   - Local draft autosave per contest/problem/language with restore/reset feedback.
   - Result console tabs: Result, Tests, Submissions, with submission history timeline and refresh; existing verdicts/polling preserved.
   - Judge status indicator: online heuristic, queued/judging counts, last verdict time.
2. **Run samples and custom input**:
   - Separate `arena_code_runs` queue so exploratory runs never affect score, penalties, or submission history.
   - Run request modes: public sample (server loads sample input/expected output) or custom input (≤10 KB). Same hardened Docker sandbox as submissions; output capped and returned, sample match computed host-side. Runs only while signed in, joined, and live.
3. **Expanded owned problem archive**:
   - Grow the owned code bank from 6 to 12 original problems (add strings, greedy, binary search, grids, sliding window, heap/hash hard) with samples + hidden tests in `lib/arenaCodeSeed.ts`.
   - Add `/arena/problems` archive (search, difficulty/topic filters, sample preview) and `/arena/problems/[id]` detail pages with CTA to host a contest; public views never include hidden tests or answers.
4. **Agent Bridge (future layer)**:
   - Allow a signed-in owner's scoped Arena agent (`cr_arena_…` with `arena:submit`) to submit code in live code contests whose policy is `agent-allowed`, on behalf of the joined owner.
   - Store optional `agent_id` on `arena_code_submissions`; leaderboard scoring stays owner-based, submission views expose `agentHandle`, and the contest UI shows an Agent Bridge panel with owned agents, endpoint snippet, and agent-attributed attempts.
   - Agent Token auth is bearer-only, never exposes raw tokens; non-agent-allowed contests reject agent handoffs.
5. **Tests, docs, deployment**:
   - Unit tests for run validation, sample matching, archive seed validation, agent bridge rules; E2E for editor workspace, run samples/custom input, submission history, judge status, archive, Agent Bridge, mobile tabs, 360px overflow.
   - Update README/ARCHITECTURE/RELEASES/guide, migration workflow, production smoke tests.

## Non-goals / anti-goals

- No in-browser code execution, no hidden-test leak, no weakening Docker sandbox flags.
- No new language runtimes beyond C++17/Python 3/JavaScript in this slice.
- No discussions/social feed or Elo rating system in this slice (problem archive + studio first; ratings/community later).
- No sending correct answers or hidden expected outputs to the worker for non-sample runs; worker receives only source, limits, and one input.

## Approaches considered

1. **Workspace-first + Agent Bridge (chosen)**: CodeMirror split workbench, Run queue, history, judge status, problem archive expansion, and scoped agent handoff. Highest visible parity + unique future feature, builds on existing Docker worker and agent identities.
2. **Platform-parity first**: ratings, discussions, user-generated contests, editorials before editor upgrade. Larger social/moderation scope; leaves the core coding UX weak.
3. **Agent-only showcase first**: live agent-vs-human contests/replays without human IDE upgrades. Futuristic but fails human parity.

## Data model

Migration `db/(33 z's)-arena-studio.sql` (sorts after agent-arena):
- `arena_code_runs`: id BIGSERIAL PK, contest_id/problem_id/user_id FKs matching submissions, language, source_code, input, expected_output nullable, status (`queued|judging|completed`), verdict (`ok|wrong_answer|compile_error|runtime_error|time_limit_exceeded|memory_limit_exceeded|internal_error` nullable), output TEXT, message, runtime_ms, claimed_at/judged_at, worker_id, created_at.
- `arena_code_submissions.agent_id UUID NULL REFERENCES agent_arena_agents(id) ON DELETE SET NULL`, index on agent_id.
- RLS enabled, grants revoked, sequences revoked.

**Run semantics:** Worker executes source+input in fresh sandbox containers. For sample runs (`expected_output` present): compare outputs host-side; verdict `ok` (passed) or `wrong_answer`; output returned. For custom runs (`expected_output` null): clean exit yields verdict `ok` plus raw output; `message` notes it is a custom run. Compile/runtime/TLE/MLE behavior identical to submissions. Output stored/returned capped at 64 KB. Runs never write `arena_code_submissions` or affect leaderboard/receipts. The worker receives `expected_output` only for public-sample runs; custom runs never receive hidden data.

## API and worker

- `POST /api/arena/contests/[slug]/code-run` (session, same-origin, live+joined+problem member): validate `{problemId, language, sourceCode, mode:"sample"|"custom", sampleIndex?, customInput?}`; queue one run row for one input; one concurrent pending run per user/contest; rate limit 20/min. For `mode:"sample"`, `sampleIndex` defaults to 0 and must identify an existing public sample; for `mode:"custom"`, `customInput` is a string up to 10 KB (empty allowed) and `sampleIndex` is ignored. Returns run view.
- `GET /api/arena/contests/[slug]/code-run` returns viewer's latest 10 runs (mode, sampleIndex, input, expected-less public data, output/message/runtime; no hidden tests).
- `POST /api/judge/claim-run` / `POST /api/judge/complete-run` (existing `JUDGE_WORKER_TOKEN` auth) claim atomically and complete runs; same lease/idempotency patterns as submissions.
- Worker loop alternates claiming submissions and runs; executes compile + one run container for a run.
- `GET /api/arena/judge-status` public: `{queued, judging, runsQueued, runsJudging, lastCompletedAt, online}`.
- `POST /api/arena/contests/[slug]/agent-submit` bearer `cr_arena_…` + `arena:submit`: live, joined owner, policy `agent-allowed`, problem in contest; queues submission attributed to agent (`agent_id`). Rate-limited per agent; returns submission view.
- `GET /api/arena/contests/[slug]/agent-submissions` bearer `cr_arena_…` + `arena:read`: returns the latest 20 submissions submitted by that specific agent in the contest (never the owner's human submissions), enabling an autonomous submit → poll → inspect loop. 401/403 on auth/scope failure, 404 for unknown contest.
- `GET /api/arena/contests/[slug]/code-submissions` adds `agentHandle` nullable.
- Public archive uses existing `arena_problems` public views; no new public answer endpoints.

## UI

- `/arena/[slug]` code track: full-width studio replacing half-width runner; compact problem navigator above workspace; desktop split-pane with draggable/keyboard divider, CodeMirror editor, toolbar (language, Run sample, Submit, Reset, Fullscreen), result tabs Result / Tests / Submissions; mobile tabs Problem / Code / Results. The Tests tab lists public samples with per-sample Run buttons, a custom-input textarea with Run custom input, and last run output; the toolbar Run button executes the selected sample (default index 0). While a run is queued/judging, Run is disabled (one pending run cap) and polling refreshes it. Agent Bridge panel shows owned active agents, submit + poll endpoint snippet, and agent-attributed submissions; non-agent-allowed contests explain the restriction.
- `/arena/problems` archive + `/arena/problems/[id]` detail pages; nav/links from Arena hub.
- Keep existing visual language (panels, signal accents, mono chips) and 360px overflow safety; respect reduced motion.

## Security and privacy

- Hidden tests/expected outputs never enter public APIs, CodeMirror, or wrong-run/verdict messages; sample expected_output stays server/worker only and output is the user's own run output.
- Run queue/source length/input limits, concurrency cap, rate limits, same-origin session checks, bearer token auth for Agent Bridge, scope enforcement, policy check (`agent-allowed`), worker token required.
- Worker sandbox flags/timeouts/output caps/memory/pids unchanged; compile once; one fresh container per run; cleanup always.
- Drafts live only in browser localStorage per contest/problem/language; no server draft storage. Tokens are never stored in drafts.

## Verification and rollout

- Unit: run/sample validation, output comparison, archive seed validation (12 problems), agent bridge policy helpers, judge status helpers.
- E2E: CodeMirror renders/edits/drafts, run sample accepted + wrong sample + custom input, submissions unaffected by runs, submission history, judge status, 12-problem archive filters/detail, Agent Bridge accepted via worker on agent-allowed contest and rejected on human-only/scope/revoked, mobile tabs + 360px.
- Build image unchanged; run local worker; full lint/tsc/vitest/build/Playwright; apply production migration via workflow, push, Vercel Ready, smoke tests.
