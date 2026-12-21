# Radar Arena Part 2 — Sandboxed Code Judge Design

## Intent and why

Radar Arena Part 1 shipped owned contests on interactive exercises with no arbitrary code execution. Part 2 adds original **code problems with hidden tests**, queued **code submissions**, an isolated **Docker judge worker**, verdicts, merged leaderboards, and code-problem contests. This makes Arena a real competitive-programming venue and gives ContestRadar its own judging pipeline instead of delegating execution to external judges.

## Goals

- Owned code problem bank with statements, I/O formats, constraints, limits, sample tests, hidden tests, and starter code.
- Club-hosted **code contests** (`track: "code"`) with 3–6 problems, auto mix or manual problem IDs, scheduled windows, policy label, and host auto-join; existing exercise contests stay unchanged.
- Code submissions only while signed in, joined, and contest live; languages **C++17**, **Python 3**, **JavaScript (Node)**.
- Postgres-backed judge queue: `queued → judging → completed` claimed atomically by a worker.
- Standalone **Docker judge worker** (`judge-worker/worker.mjs`) using hardened ephemeral containers; worker talks to the app via authenticated `/api/judge/claim` and `/api/judge/complete` (no DB credentials in worker).
- Verdicts: `accepted`, `wrong_answer`, `compile_error`, `runtime_error`, `time_limit_exceeded`, `memory_limit_exceeded`, `internal_error`; hidden tests/inputs/expected outputs are never sent to clients or embedded in verdict messages.
- Code verdicts merge into the existing Arena leaderboard/rules (points by difficulty, first accepted submission counts, +60s penalty per failed submission) and ended-contest receipts include solved code problems.

## Non-goals

- No Java/Kotlin/Rust/Go in this slice (only C++17, Python 3, JavaScript).
- No interactive problems, custom checkers, partial scoring, or test-case output display.
- No in-browser code execution or in-process `eval`.
- No in-app problem authoring UI (problems are seeded from the owned library; contests select from it).
- No multi-worker orchestration dashboard; the queue supports concurrent workers via `FOR UPDATE SKIP LOCKED`.

## Security model for the judge worker

- Worker process (trusted) holds only `JUDGE_WORKER_URL` and `JUDGE_WORKER_TOKEN`; it never passes tokens/env/secrets into sandbox containers.
- Untrusted submission executes in an ephemeral Docker container with:
  - `--network none`
  - `--read-only` root filesystem, `--tmpfs /tmp:rw,nosuid,nodev,size=64m`
  - `--cap-drop ALL --security-opt no-new-privileges`
  - `--user 65534:65534` (non-root)
  - `--cpus 1 --pids-limit 64`
  - `--memory <problem limit>m --memory-swap <same>` (default 256 MB)
  - unique `--name`/label for cleanup; container killed and removed on timeout/finally.
- Source is mounted read-only at `/work`. C++ compiles in a separate hardened container writing a binary to an isolated output dir mounted read-only for test runs. Each test case runs in a **fresh container** with only that test's stdin; expected outputs stay on the host and are compared outside the sandbox (so untrusted code can never read answers).
- Output capped at 256 KB; wall-clock timeout = `time_limit_ms + 1500ms` startup grace; compile timeout 30s; messages truncated (≤500 chars) and never include hidden inputs/outputs.
- Limits: source code ≤ 65,536 chars, ≤ 3 pending (`queued`/`judging`) submissions per user per contest, submission endpoint rate limit 30/min per user, worker endpoints require constant-time bearer token (`JUDGE_WORKER_TOKEN`, 503 when unset).

## Data model

Migration `db/zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena-code-judge.sql` (29 z's):

- `arena_problems`: id TEXT PK (slug), version, title, difficulty (`beginner|easy|medium|hard|elite`), topic, statement, input_format, output_format, constraints, time_limit_ms (500–10000, default 2000), memory_limit_mb (64–1024, default 256), starter_code JSONB (language → starter), active BOOLEAN, timestamps.
- `arena_problem_tests`: id BIGSERIAL PK, problem_id FK CASCADE, position, input TEXT, expected_output TEXT, is_sample BOOLEAN, UNIQUE(problem_id, position).
- `arena_contest_problems`: contest_id FK CASCADE, problem_id FK RESTRICT, position, points (50–2000), PK(contest_id, problem_id).
- `arena_code_submissions`: id BIGSERIAL PK, contest_id, user_id, problem_id, language (`cpp|python|javascript`), source_code TEXT, status (`queued|judging|completed`), verdict (nullable enum), passed_tests, total_tests, runtime_ms, message, worker_id, claimed_at, judged_at, created_at; FKs to participants and contest problems; indexes on `(status, created_at)` and `(contest_id, user_id, problem_id)`.
- RLS enabled on all four tables, privileges revoked from `anon`/`authenticated`, sequences revoked (`arena_problem_tests_id_seq`, `arena_code_submissions_id_seq`, plus sweep).

## Seeded code problem bank

6 original problems in `lib/arenaCodeSeed.ts`, lazily upserted into Postgres like the Gym library (never deletes problems; upserts tests):

1. **beginner** `code-multiples-sum` — sum of multiples of 3 or 5 up to n (inclusion-exclusion).
2. **easy** `code-run-length` — run-length encode a lowercase string.
3. **easy** `code-balanced-brackets` — validate `()[]{}` bracket sequences.
4. **medium** `code-max-subarray` — maximum non-empty subarray sum (n ≤ 2e5, values ±1e9).
5. **medium** `code-grid-shortest-path` — BFS shortest path in a `.`/`#` grid.
6. **hard** `code-pair-sum-count` — count index pairs summing to K (n ≤ 2e5, negatives/duplicates).

Each problem includes 2 sample tests + 4–6 hidden tests, default starter code for C++17/Python/JavaScript, and limits. Expected outputs are verified with Python/Node reference implementations during authoring and E2E.

## Contest & submission behavior

- `validateArenaContestInput` adds `track: "exercises" | "code"` (default `exercises`) and `problemIds: string[] | null`. Code track uses `problemIds` or `mix + count` (3–6) over active code problems; exercise fields are rejected on code track (and vice versa). Existing exercise contests/tests remain valid.
- `createArenaContest` branches by track: code contests insert `arena_contest_problems`; host auto-join unchanged.
- Detail endpoint returns `problems` (public view: statement, formats, constraints, points, limits, sample tests, starter code; **no** hidden tests) in addition to `exercises`.
- `POST /api/arena/contests/[slug]/code-submit` validates live + joined + problem membership + queue cap, inserts `queued` row with `total_tests`, returns 201 `{ ok, submission: { id, problemId, status, ... } }`.
- `GET /api/arena/contests/[slug]/code-submissions` returns the viewer's last 20 code submissions (status/verdict/passed/total/runtime/message/timestamps; no source/hidden tests).
- `POST /api/judge/claim` (worker auth) atomically claims one queued submission (`FOR UPDATE SKIP LOCKED`), marks `judging`, returns problem limits + tests; 204 when queue empty.
- `POST /api/judge/complete` (worker auth) validates completion payload and writes completed verdict/result; idempotent conflict handled with 409 when not in `judging`.
- Leaderboard merges accepted code submissions (keyed `problem:<id>`) with exercise submissions: score = sum first-accepted points; failed completed code verdicts count as wrong submissions (+60s each); viewer state adds `solvedProblemIds` / `attemptedProblemIds`; receipt subject adds `solvedProblems` and `solvedCount` includes both tracks.

## UI

- `/arena` host form adds a **Track** selector (`Interactive exercises` / `Code problems (Docker judge)`), adapting labels/copy and POSTing `track`.
- `/arena/[slug]` renders a **Code problems** section when present (points, difficulty, topic, limits, solved/attempted badges) and an **Arena code runner**:
  - problem statement, I/O formats, constraints, sample tests (input/output), time/memory limits;
  - language select (C++17 / Python 3 / JavaScript), starter code prefill, monospace textarea, submit button;
  - after submit: queued/judging spinner with polling every 1.5s (max ~60s, manual refresh button), verdict badge, passed tests count, runtime, compile/runtime message;
  - accepted shows solved state; failures allow editing and resubmitting; no hidden test details ever shown.
- Contest page notes isolated judging and "queue waits safely if a worker is offline."
- Guide/docs/nav unchanged in structure; add Arena Part 2 feature/API notes.

## Worker deliverable

- `judge-worker/worker.mjs` — dependency-free Node 22 ESM: env `JUDGE_WORKER_URL`, `JUDGE_WORKER_TOKEN`, `JUDGE_SANDBOX_IMAGE` (default `contestradar-judge-sandbox:latest`); flags `--once`, `--max-seconds`, `--poll-ms`. Compiles/executes as described, posts complete results, logs to stderr; cleans temp dirs/containers always.
- `judge-worker/sandbox/Dockerfile` — `node:22-bookworm-slim` + `g++` + `python3`, non-root user 65534, minimal image; built locally/CI with `docker build -t contestradar-judge-sandbox:latest judge-worker/sandbox`.
- `judge-worker/README.md` — local run, deployment (always-on container host or CI worker), security flags, API flow.
- Optional CI workflow `.github/workflows/judge-worker.yml` (manual/scheduled) running the worker on GitHub's ephemeral runner for deployments without an always-on host; production real-time judging recommended on an always-on Docker host.
- CI `e2e` job builds the sandbox image and sets `JUDGE_WORKER_TOKEN` so Playwright tests can spawn the worker.

## Builder check resolutions

1. **Timing and verdicts:** worker measures wall-clock time of each `docker run` test container; hard timeout = `time_limit_ms + 1000ms` startup grace, and timer kill ⇒ `time_limit_exceeded`. A container that exits before the deadline is judged normally; `runtime_ms` is raw wall-clock elapsed (includes container startup), and the UI labels it as wall time. Exit 137 without timer kill ⇒ `memory_limit_exceeded`; other non-zero exits ⇒ `runtime_error`. Limits apply equally to all three languages. Compile timeout 30s; compile failure ⇒ `compile_error`.
2. **Output comparison:** normalize CRLF→LF, strip trailing spaces/tabs from every line, drop trailing empty lines, then require exact string equality (case-sensitive, internal whitespace preserved).
3. **Contest end and pending submissions:** submissions are only accepted live, but workers may judge queued submissions after a contest ends/cancels. Completed verdicts appear on leaderboards/receipts on demand; pending work at contest end may therefore shift standings later (documented). Cancelled contests never issue receipts.
4. **`internal_error`:** terminal, unpenalized (ignored by leaderboard/scoring), does not mark solved, does not count against pending once completed; user may resubmit.
5. **Timestamps and penalties:** solve time and first-accepted timestamps anchor on `created_at` (submission time), never `judged_at`; every completed failed code verdict (`wrong_answer`, `compile_error`, `runtime_error`, `time_limit_exceeded`, `memory_limit_exceeded`) adds the same 60s wrong-submission penalty, consistent with exercise Arena rules; `internal_error` is excluded.
6. **Stale claims:** claiming picks queued submissions or `judging` rows whose `claimed_at` is older than a 10-minute lease (reclaim, updating worker/claimed_at); a late `complete` from the stale worker gets 409. The 3-pending cap counts queued rows plus non-stale `judging` rows.
7. **Track storage:** migration adds `arena_contests.track TEXT NOT NULL DEFAULT 'exercises' CHECK (track IN ('exercises','code'))`; creation stores it; summaries/detail expose `track`; cross-track submissions are rejected by membership checks/endpoint rules.

## Testing and rollout

- Unit: `lib/arenaCode.test.ts` — seed validation (6 problems, samples/hidden tests, limits, starter code), input validation, mix selection, public view hides hidden tests, verdict helpers.
- Extend `lib/arena.test.ts` — code track validation and exercise/code rejection rules.
- E2E `e2e/arena-code.spec.ts` — create live code contest via API, detail hides hidden tests, submit reference C++/Python/JS solutions, run local worker `--once`, polling shows accepted; wrong answer/compile error/TLE verdicts; compile error message; queue limit; non-joined/guest rejected; merged leaderboard score/penalty and signed receipt includes solved problems; UI code runner flow; 360px.
- Build sandbox image and run worker locally during verification. Apply migration via production workflow, add `JUDGE_WORKER_TOKEN` to Vercel/GitHub if enabling the scheduled worker, push/deploy, smoke test `/arena` + code APIs.
