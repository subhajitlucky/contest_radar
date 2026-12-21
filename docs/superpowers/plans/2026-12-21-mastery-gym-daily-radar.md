# Mastery Gym + Daily Radar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an owned `/gym` practice surface with a deterministic 3-exercise Daily Radar, 48 original exercises, Postgres attempt tracking, streaks/topic mastery, and Ed25519-signed completion receipts.

**Architecture:** Pure exercise/evaluation/daily-selection/streak logic lives in `lib/gym.ts`; original seed content lives in `lib/gymSeed.ts`; DB access and idempotent seeding live in `lib/gymStore.ts`; Next.js route handlers under `app/api/gym/*`; client UI under `app/(public)/gym/`. Radar Arena later reuses the exercise model, evaluator, and `gym_attempts` ledger.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind v4, Postgres (`pg`), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-mastery-gym-daily-radar-design.md`

## Global Constraints

- No arbitrary user code execution in this slice; all evaluation is server-side answer checking.
- Public GET payloads must omit `correctOption`, `acceptedAnswers`, and `explanation`; hints are allowed.
- `dayKey` is `YYYY-MM-DD` in the supplied IANA timezone and falls back to `Asia/Kolkata` when invalid.
- Signed-in attempts persist in `gym_attempts`; guest attempts evaluate but do not persist.
- Mutations require `isSameOriginRequest`, rate limiting, and `Cache-Control: no-store`.
- Migration must enable RLS and revoke privileges from `anon`/`authenticated` on the new tables and sequence.
- Seed library: 48 original exercises (12 beginner, 12 easy, 12 medium, 9 hard, 3 elite); no external links or copied statements.
- `SIGNING_PRIVATE_KEY` is optional locally; receipts include `signed: null` when signing is not configured.

## Review Focus

- A client tries to read answers from GET responses before submitting — public views must strip answer/explanation fields; test the serializer directly and via API.
- A user submits malformed response values (non-numeric choice, 5000-char text, negative elapsed time, hints over limit) — attempt endpoint must not throw or corrupt stats; test invalid and boundary inputs.
- A guest submits attempts without a session — evaluation must succeed, no `gym_attempts` row created, and no crash in user-specific queries; test guest attempt API and UI.
- A signed-in user opens the receipt before completing all 3 daily exercises or requests a future/invalid day — must return a clear 400/404 and never issue a receipt; test both.
- A user switches timezone around midnight / has only yesterday active — streak and `dayKey` math must stay consistent and never count future days; test timezone formatting and streak boundaries.

---

### Task 1: Pure Gym domain

**Files:**
- Create: `lib/gym.ts`
- Test: `lib/gym.test.ts`

**Interfaces:**
- Consumes: `DEFAULT_TIME_ZONE`, `isValidTimeZone` from `./timezone`.
- Produces:
  - Types `GymKind`, `GymDifficulty`, `GymResponseMode`, `GymLanguage`, `GymSource`, `GymExercise`, `GymPublicExercise`, `GymEvaluation`, `GymAttemptRecord`, `GymTopicProgress`, `GymRecentAttempt`, `GymProgressSummary`.
  - Constants `GYM_KINDS`, `GYM_DIFFICULTIES`, `GYM_RESPONSE_MODES`, `GYM_SOURCES`, `GYM_DAILY_COUNT = 3`, `GYM_DIFFICULTY_LABELS`.
  - `isGymDifficulty(value): value is GymDifficulty`, `isGymKind`, `isGymResponseMode`, `isGymSource`.
  - `resolveGymTimeZone(raw: unknown): string`.
  - `dayKeyForTimeZone(timeZone: string, now?: number | Date): string`.
  - `isValidGymDayKey(value: unknown): value is string`.
  - `addDaysToDayKey(dayKey: string, delta: number): string`.
  - `normalizeGymTextAnswer(value: string): string`.
  - `evaluateGymExercise(exercise: GymExercise, rawResponse: string | number): GymEvaluation`.
  - `toPublicGymExercise(exercise: GymExercise): GymPublicExercise`.
  - `selectDailyExercises(exercises: readonly GymExercise[], dayKey: string): GymExercise[]`.
  - `computeDayStreaks(activeDays: readonly string[], todayKey: string): { current: number; longest: number }`.
  - `buildGymProgress(input: { exercises: readonly GymExercise[]; attempts: readonly GymAttemptRecord[]; todayKey: string; dailyExerciseIds: readonly string[]; recentLimit?: number }): GymProgressSummary`.

- [ ] **Step 1: Write failing tests** in `lib/gym.test.ts` for:
  - text normalization (`"  [0, 1, 2] "` equals `"[0,1,2]"?` — normalize collapses spaces around? Define normalization: trim, lowercase, collapse whitespace, remove spaces after/before `[](),`? Keep predictable: collapse whitespace to single spaces; accepted lists include both variants where needed. Test trim/case/backtick/quote stripping and whitespace collapsing.)
  - choice evaluation correct/wrong/invalid index; text evaluation accepted/rejected; public view strips answer fields and keeps hints.
  - `dayKeyForTimeZone("Asia/Kolkata", Date.parse("2026-12-21T19:00:00Z"))` = `"2026-12-22"`, UTC = `"2026-12-21"`, invalid timezone fallback; `addDaysToDayKey` month/year crossing.
  - `computeDayStreaks`: active today + yesterday = 2; active through yesterday but not today = 1; gap resets; longest retained; future days ignored.
  - `selectDailyExercises`: deterministic regardless of input order; returns 3 unique; one from beginner/easy, one easy/medium, one hard/elite; different day changes selection for a 48-item fixture.
  - `buildGymProgress`: accuracy, solved distinct, topic mastery, daily completion, recent attempts cap.

- [ ] **Step 2: Run `npx vitest run lib/gym.test.ts`** — expect fail (module missing).

- [ ] **Step 3: Implement `lib/gym.ts`** using FNV-1a string hash for deterministic selection; goal selection greedy by distinct kind then topic; date math via UTC `Date.UTC` on parsed `YYYY-MM-DD`.

- [ ] **Step 4: Run `npx vitest run lib/gym.test.ts`** — pass.

---

### Task 2: Seed exercise library

**Files:**
- Create: `lib/gymSeed.ts`
- Test: `lib/gymSeed.test.ts` (imports seed; uses `GYM_SEED_EXERCISES`)

**Interfaces:**
- Consumes: `GymExercise` from `./gym`.
- Produces: `GYM_SEED_EXERCISES: GymExercise[]` and `GYM_SEED_STATS` counts; `validateGymSeed(exercises): string[]` returning validation problems (empty when valid).

- [ ] **Step 1: Write seed validation tests** in `lib/gymSeed.test.ts`:
  - 48 exercises; counts by difficulty `{ beginner: 12, easy: 12, medium: 12, hard: 9, elite: 3 }`.
  - `validateGymSeed(GYM_SEED_EXERCISES)` equals `[]`; unique ids; choice exercises have ≥2 options and valid `correctOption`, `acceptedAnswers` empty; text exercises have ≥1 non-empty `acceptedAnswers` and `options` empty; all have 2–3 hints, explanation, estimatedSeconds 15–1800, non-empty prompt/topic; `kind`/`difficulty` valid.
  - Every Daily Radar band (`beginner|easy`, `easy|medium`, `hard|elite`) has at least 3 active exercises with distinct kinds and topics.
  - `selectDailyExercises(GYM_SEED_EXERCISES, "2026-12-21")` returns 3 active exercises and covers all three bands.

- [ ] **Step 2: Run tests** — fail.

- [ ] **Step 3: Author 48 original exercises** in `lib/gymSeed.ts` covering kinds debug/predict/complexity/edge/fix and topics fundamentals, arrays, strings, sorting, binary-search, two-pointers, greedy, prefix-sums, recursion, dp, graphs, trees, math, bit-manipulation, data-structures. Verify Python/JS predict-output snippets by running them with `python3`/`node` before finalizing. Include `explanation`, `hints`, `acceptedAnswers` variants for formatting.

- [ ] **Step 4: Implement `validateGymSeed` and run `npx vitest run lib/gymSeed.test.ts`** — pass.

---

### Task 3: Migration + store

**Files:**
- Create: `db/zzzzzzzzzzzzzzzzzzzzzzzzzzz-mastery-gym.sql`
- Create: `lib/gymStore.ts`
- Test: covered by API/E2E; add any pure store helpers to `lib/gym.test.ts` if needed.

**Interfaces:**
- Produces:
  - `ensureGymSeeded(): Promise<void>`
  - `loadGymExercises(): Promise<GymExercise[]>`
  - `loadGymExerciseById(id: string): Promise<GymExercise | null>`
  - `saveGymAttempt(input: { userId: string; exerciseId: string; correct: boolean; response: string; hintsUsed: number; elapsedSeconds: number; source: GymSource; dayKey: string }): Promise<void>`
  - `getOrCreateDailySet(dayKey: string): Promise<string[]>` — computes selection from active exercises via `selectDailyExercises`, inserts into `gym_daily_sets` with `ON CONFLICT DO NOTHING`, then reads the frozen row (returns exercise ids, even if some later become inactive).
  - `loadGymAttemptsForUser(userId: string): Promise<GymAttemptRecord[]>`
  - `loadGymAttemptsForDay(userId: string, dayKey: string): Promise<GymAttemptRecord[]>`
  - `isGymStorageReady()` / `isMissingGymRelationError(error)` or reuse `isMissingRelationError`.
  - `gymTableReadyResponse()`? Keep route-local helper or export `GYM_STORAGE_NOT_READY_ERROR`.

- [ ] **Step 1: Add migration** with `gym_exercises`, `gym_daily_sets`, `gym_attempts` (with `time_zone`), checks, indexes, RLS, revokes, and sequence sweep.
- [ ] **Step 2: Implement `lib/gymStore.ts`** with module-level cached seed promise; upsert all seed rows transactionally (never delete); map rows to `GymExercise`; freeze/read daily sets; insert/query attempts; catch/reset seed promise on failure.
- [ ] **Step 3: Apply migration locally and smoke SQL** (`psql` table existence/RLS if local DB running).

---

### Task 4: API routes

**Files:**
- Create: `app/api/gym/daily/route.ts`
- Create: `app/api/gym/exercises/route.ts`
- Create: `app/api/gym/exercises/[id]/route.ts`
- Create: `app/api/gym/attempts/route.ts`
- Create: `app/api/gym/progress/route.ts`
- Create: `app/api/gym/receipt/route.ts`

**Interfaces:**
- Consumes: Task 1–3 exports; `getSessionUser`, `getPool`/`isDatabaseConfigured`, `rateLimit`/`clientKey`/`rateLimitResponse`, `isSameOriginRequest`, `signJson`/`verifyJsonSignature`, `hashUserId`.
- Produces HTTP endpoints with shapes from design doc:
  - Daily: `{ ok, dayKey, timeZone, exercises: GymPublicExercise[], status: Record<string,{attempted:boolean;correct:boolean}>, progress: GymProgressSummary|null, signedIn: boolean }`
  - Exercises: `{ ok, exercises, total, facets: { topics, difficulties, kinds } }`
  - Exercise detail: `{ ok, exercise }`
  - Attempt: `{ ok, correct, correctOption, correctAnswer, acceptedAnswers, explanation, dayKey, saved }`
  - Progress: `{ ok, dayKey, progress }`
  - Receipt: `{ ok, dayKey, receipt, signed }`

- [ ] **Step 1: Implement routes** with validation, no-store headers, same-origin/rate limits on POST, optional auth on daily/attempts, required auth on progress/receipt. Daily/progress/receipt use frozen `gym_daily_sets` ids; receipt returns 503 when signing is unconfigured and 400 for invalid/future day.
- [ ] **Step 2: Verify with live local server** (curl or Playwright API): daily returns 3 public exercises without answer keys; guest attempt wrong/correct works; signed-in attempt persists; progress updates; receipt 404 until complete then signed valid; invalid inputs 400.
- [ ] **Step 3: Run `npx tsc --noEmit`** — pass.

---

### Task 5: `/gym` UI

**Files:**
- Create: `app/(public)/gym/page.tsx`
- Create: `app/(public)/gym/MasteryGymClient.tsx`
- Create: `app/(public)/gym/ExerciseRunner.tsx`

**Interfaces:**
- Consumes: API endpoints above; `getSessionUser`, `getTimeZone`.

**Deliverables:**
- Hero with Mastery Gym / Daily Radar intro and stats.
- Daily Radar panel (3 exercises, completion state, open runner, receipt panel when complete).
- Exercise runner with progressive hints, choice/text inputs, submit, result explanation, retry.
- Library browser with difficulty/topic/kind filters.
- Progress panel: streak/solved/accuracy/topic mastery/recent attempts; guest sign-in prompt.
- 360px responsive, loading/error/empty states, accessible labels and progress bars.

- [ ] **Step 1: Build page + client components** implementing the UX from the spec.
- [ ] **Step 2: Lint/tsc** — pass.

---

### Task 6: Integration + navigation + guide/docs

**Files:**
- Modify: `app/components/Sidebar.tsx`, `app/components/public/PublicHeader.tsx`, `app/components/Footer.tsx`, `app/components/CommandPalette.tsx`
- Modify: `app/(app)/dashboard/page.tsx` (compact Daily Radar card)
- Modify: `lib/guideContent.ts` (+ guide tests if counts asserted)
- Modify: `README.md`, `REMAINING.md`, `docs/ARCHITECTURE.md`

**Deliverables:**
- Add Mastery Gym links in sidebar (Prepare), public nav/footer/command palette.
- Add Dashboard Daily Radar card.
- Add Guide feature card and update docs/migration list/route list.
- Ensure existing E2E labels/selectors still pass.

---

### Task 7: E2E + verification + production rollout

**Files:**
- Create: `e2e/gym.spec.ts`

- [ ] **Step 1: E2E coverage**:
  - Public `/gym` loads Daily Radar (3 cards) and library, no overflow at 360px; guest opens an exercise, submits an answer, sees explanation; guest cannot get receipt (sign-in prompt).
  - Signed-in flow: create account, GET daily, fetch correct answers via DB, submit all 3 via UI/API (at least one via UI), progress shows daily complete + streak; receipt endpoint returns signed credential with `valid: true`; dashboard card/sidebar link works.
  - Validation: invalid attempt payload returns 400; future day receipt returns 400; incomplete receipt returns 404.
- [ ] **Step 2: Full verification**: `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, `npm run build`, local Playwright full suite with fresh seeded Postgres + mock Resend.
- [ ] **Step 3: Prod rollout**: apply new migration to production (via runner or manual workflow), push to `main`, wait for Vercel Ready, smoke-test `/gym`, `/api/gym/daily`, `/api/gym/exercises`, guide/sidebar health; clean up local processes.
