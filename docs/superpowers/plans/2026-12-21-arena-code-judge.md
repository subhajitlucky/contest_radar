# Radar Arena Part 2 — Sandboxed Code Judge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add owned code problems with hidden tests, queued code submissions, a hardened Docker judge worker, verdicts, and code-problem contests to Radar Arena.

**Architecture:** Pure code-problem rules in `lib/arenaCode.ts`, seed data in `lib/arenaCodeSeed.ts`, DB access in `lib/arenaCodeStore.ts`; existing Arena store/leaderboard/detail merge code problems/submissions; new APIs under `app/api/arena/contests/[slug]/code-*` and `app/api/judge/*`; standalone worker `judge-worker/worker.mjs` + sandbox image; UI runner in `app/(public)/arena/[slug]/ArenaCodeRunner.tsx`.

**Tech Stack:** Next.js 16, React 19, TypeScript, Postgres (`pg`), Node 22, Docker, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-arena-code-judge-design.md`

## Global Constraints

- Languages: `cpp` (C++17), `python` (Python 3), `javascript` (Node); source ≤ 65,536 chars; ≤ 3 pending code submissions per user per contest; code-submit rate limit 30/min.
- Hidden tests/expected outputs never appear in public APIs or verdict messages; messages max 500 chars, only test number/status.
- Worker auth: `Authorization: Bearer JUDGE_WORKER_TOKEN` via `hasValidBearerToken`; 503 when env unset; claim atomic `FOR UPDATE SKIP LOCKED`.
- Sandbox flags: `--network none --read-only --tmpfs /tmp:rw,nosuid,nodev,size=64m --cap-drop ALL --security-opt no-new-privileges --user 65534:65534 --cpus 1 --pids-limit 64 --memory <limit>m --memory-swap <limit>m`; expected output compared on host; one container per test; cleanup always.
- Timeout = `time_limit_ms + 1500ms`; compile timeout 30s; output cap 256 KB; compare trimmed trailing spaces/blank lines.
- Points by difficulty from `ARENA_POINTS_BY_DIFFICULTY`; leaderboard merges code submissions with key `problem:<id>`; failed completed code verdicts count as wrong submissions (+60s).
- Migration enables RLS + revokes grants for all new tables/sequences.

## Review Focus

- Hidden tests or expected outputs leak through contest detail, code-submissions GET, claim response to non-worker, or verdict message — assert absence in API tests and worker messages.
- Malicious/infinite code hangs or spams output/memory — worker enforces timeout/output cap/memory/pids and kills/removes container; test TLE and compile error; verify container cleanup.
- Worker retries/claim races — two claims cannot receive the same submission; completing twice returns 409; test sequential claims and idempotent conflict.
- Leaderboard/receipt with mixed exercise+code or duplicate accepted code submissions — only first accepted counts; failed verdicts add 60s; receipt solvedCount includes both.
- Code contest validation/track mismatch — reject exerciseIds on code track and problemIds on exercise track; manual problem IDs validate active problems; test.

---

### Task 1: Pure code-problem rules + seed

**Files:** Create `lib/arenaCode.ts`, `lib/arenaCodeSeed.ts`, `lib/arenaCode.test.ts`; modify `lib/arena.ts`, `lib/arena.test.ts` (track validation).

**Interfaces:**
- `ARENA_CODE_LANGUAGES`, `ARENA_CODE_VERDICTS`, `ARENA_CODE_VERDICT_LABELS`, `ARENA_CODE_LANGUAGE_LABELS`; types `ArenaCodeLanguage`, `ArenaCodeVerdict`, `ArenaCodeProblem`, `ArenaProblemTest`, `ArenaProblemPublicView`.
- `isArenaCodeLanguage`, `isArenaCodeVerdict`, `validateCodeSubmissionInput(input)` → `{ok:true,value:{problemId,language,sourceCode}} | {ok:false,error}`.
- `selectArenaCodeProblems(problems, {mix,count,seed})` using same mix slots/hash/fallback as Arena exercises.
- `arenaProblemPublicView(problem, meta:{points,position,samples})` strips hidden tests/active/version.
- `validateArenaJudgeCompleteInput(input)` → validated complete payload.
- `validateArenaContestInput` returns `track: "exercises"|"code"` and `problemIds: string[] | null`; code track rules.

- [ ] Tests: validation boundaries, language/verdict guards, public view no hidden fields, mix determinism, seed validation (6 problems, 2 samples + ≥4 hidden each, limits, starter code), track validation mistakes.
- [ ] Implement; run `npx vitest run lib/arenaCode.test.ts lib/arena.test.ts`.

---

### Task 2: Migration + code store + Arena integration

**Files:** Create `db/zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena-code-judge.sql`, `lib/arenaCodeStore.ts`; modify `lib/arenaStore.ts`.

**Store exports:** `ensureArenaCodeSeeded()`, `loadArenaCodeProblems()`, `loadArenaCodeProblemById`, `loadArenaCodeProblemByIds`, `loadArenaCodeProblemTests(problemId, includeHidden)`, `submitArenaCode({slug,userId,problemId,language,sourceCode,now})`, `loadArenaCodeSubmissions(contestId,userId,limit)`, `claimNextCodeSubmission(workerId)`, `completeCodeSubmission(input)`.

**Arena store changes:** detail adds `problems` public views + `solvedProblemIds`/`attemptedProblemIds` viewer fields; leaderboard merges `problem:<id>` code submissions (accepted first-correct + failed penalties); createArenaContest handles code track (`arena_contest_problems`).

- [ ] Migration applied locally; store implemented; tsc pass.

---

### Task 3: API routes

**Files:** Create `app/api/arena/contests/[slug]/code-submit/route.ts`, `app/api/arena/contests/[slug]/code-submissions/route.ts`, `app/api/judge/claim/route.ts`, `app/api/judge/complete/route.ts`; modify detail/receipt routes for `problems`/`solvedProblems`.

- [ ] Implement auth/same-origin/rate limits/no-store; worker endpoints bearer token + 503 when token unset; update receipt subject with `solvedProblems`, solvedCount combined.
- [ ] curl/local verification after starting server.

---

### Task 4: Judge worker + sandbox image

**Files:** Create `judge-worker/worker.mjs`, `judge-worker/sandbox/Dockerfile`, `judge-worker/README.md`, `.github/workflows/judge-worker.yml` (manual + 5-min schedule).

- Worker: dependency-free ESM; claim/complete loop; temp dirs; compile C++ once in sandbox; run one sandbox container per test with stdin; host-side trimmed output compare; timeout/output cap/memory/pid/cap flags; verdicts/messages; cleanup; flags `--once`, `--max-seconds`, `--poll-ms`.
- Build image `contestradar-judge-sandbox:latest` locally (`node:22-bookworm-slim` + `g++` + `python3`).
- Add CI e2e step to build sandbox image and set `JUDGE_WORKER_TOKEN`.

---

### Task 5: UI

**Files:** Modify `app/(public)/arena/ArenaHubClient.tsx` (track selector), `app/(public)/arena/[slug]/ArenaContestClient.tsx` (problems section + code runner state); create `app/(public)/arena/[slug]/ArenaCodeRunner.tsx`.

- Problem list with points/limits/solved badges; runner with statement/formats/constraints/samples, language select, starter code, textarea, submit, poll status, verdict/passed/runtime/message, no hidden tests; 360px responsive.

---

### Task 6: Tests, docs, deployment

- Unit + full E2E (`e2e/arena-code.spec.ts`): reference C++/Python/JS accepted via worker, wrong/compile error/TLE verdicts, queue limit, non-joined reject, leaderboard/receipt merge, UI flow.
- Docs: README, ARCHITECTURE, REMAINING, migration lists, guide feature note; update test counts.
- Build image, run worker in E2E; apply migration via production workflow; add `JUDGE_WORKER_TOKEN` to Vercel + GitHub secret and enable scheduled worker workflow; push; wait Ready; smoke test `/arena` + code APIs; cleanup local Docker containers/processes.
