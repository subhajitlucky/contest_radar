# Radar Arena — Owned Contests, Club Hosting, Leaderboards (Part 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `/arena` with a daily auto contest, club-hosted contests built on the Mastery Gym exercise bank, server-side join/submit/scoring, leaderboards, and Ed25519-signed result receipts.

**Architecture:** Pure rules (validation, selection, status, scoring/leaderboard) live in `lib/arena.ts`; DB access in `lib/arenaStore.ts`; API routes under `app/api/arena/contests/**`; client UI under `app/(public)/arena/`. Reuses `gym_exercises`, frozen `gym_daily_sets`, and `evaluateGymExercise` from the Gym slice. Arbitrary code execution/sandboxed judging is intentionally Arena Part 2.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind v4, Postgres (`pg`), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-radar-arena-design.md`

## Global Constraints

- All contest times are UTC ISO timestamps; status derivation is `cancelled → upcoming → live → ended`.
- Submissions are only accepted when signed in, already joined, and contest is `live`; answers/explanations/hints are never returned during live play.
- Server computes all scoring/penalty from DB timestamps; never trust client elapsed time or scores.
- Daily contest slug: `daily-YYYY-MM-DD` (UTC day); exercises are the frozen `gym_daily_sets` trio; policy `human-only`.
- Club contests: 3–6 exercises, auto mix or manual exercise IDs, title 4–80, description ≤500, startsAt ≥ now−30m, duration 5m–14d, startsAt ≤ now+365d, 20 hosted-contest cap, 10 creates/hour.
- Receipts fail closed with 503 when `SIGNING_PRIVATE_KEY` is not configured; ended + joined only.
- Migration enables RLS and revokes privileges from `anon`/`authenticated` on all new tables + sequence.
- Mutations require same-origin checks, rate limits, `Cache-Control: no-store`.

## Review Focus

- A non-participant or signed-out user submits while live — must get 401/403 and no submission row; test both.
- A participant submits before start, after end, or after host cancellation — must be rejected with 409 and no scoring change; test boundaries and cancellation.
- Repeated correct submissions or multiple wrong attempts distort score/penalty — only first correct counts toward solve time; wrong attempts add 60s penalty; test.
- Hints/answers/explanations leak in contest detail or submit responses — public contest exercises must include `points` but empty `hints`, no answer fields; submit must only return correctness/verdict; test API payloads.
- Daily Arena creation race or slug collision — concurrent ensure calls must produce one contest with its 3 exercises; club slugs must be unique; test idempotent daily ensure and collisions/validation.

---

### Task 1: Pure Arena rules

**Files:** Create `lib/arena.ts`, `lib/arena.test.ts`.

**Produces:**
- Types `ArenaKind`, `ArenaPolicy`, `ArenaMix`, `ArenaStatus`, `ArenaContest`, `ArenaContestExerciseRow`, `ArenaParticipantInput`, `ArenaSubmissionInput`, `ArenaLeaderboardRow`, `ArenaLeaderboardResult`, validated contest input type.
- Constants `ARENA_POLICIES`, `ARENA_MIXES`, `ARENA_POINTS_BY_DIFFICULTY` (beginner 100, easy 200, medium 350, hard 500, elite 700), `ARENA_MIN_EXERCISES = 3`, `ARENA_MAX_EXERCISES = 6`, `ARENA_MIN_DURATION_MS = 5 min`, `ARENA_MAX_DURATION_MS = 14 days`, `ARENA_START_PAST_GRACE_MS = 30 min`.
- `isArenaPolicy`, `isArenaMix`, `arenaStatusFor(contest, now)`, `slugifyArenaTitle(title)`, `validateArenaContestInput(input, now)`, `arenaPointsForDifficulty(difficulty)`, `selectArenaExercises(exercises, { mix, count, seed })`, `computeArenaLeaderboard({ exercises, participants, submissions, viewerUserId })`.
- `validateArenaContestInput` returns `{ ok: true, value: { title, description, startsAt, endsAt, policy, exerciseIds: string[] | null, mix, count } }` or `{ ok: false, error }`.

- [ ] **Step 1: Write failing tests** in `lib/arena.test.ts`:
  - status derivation for upcoming/live/ended/cancelled and exact boundary timestamps.
  - slugify punctuation/unicode/whitespace and minimum fallback.
  - validation: valid auto and manual inputs; rejects short title, long description, bad policy, starts too far in past, end <= start, duration <5m or >14d, start >365d, manual ids not 3–6/unique/slug, invalid mix/count.
  - points map and `selectArenaExercises`: deterministic for same seed, unique, 3–6 count, respects each mix distribution, skips inactive.
  - leaderboard: score sums only first correct per exercise, wrong attempts add 60s each, timing from `startedAt`, tie-breaks (score, solved, penalty, joinedAt, name), unsolved participants ranked after solvers, `isViewer` flag, display names preserved.
- [ ] **Step 2: Run `npx vitest run lib/arena.test.ts`** — fail.
- [ ] **Step 3: Implement `lib/arena.ts`** using FNV hash seeded selection and pure UTC date math.
- [ ] **Step 4: Run test** — pass.

---

### Task 2: Migration + Arena store

**Files:** Create `db/zzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena.sql`, `lib/arenaStore.ts`.

**Produces:**
- Tables `arena_contests`, `arena_contest_exercises`, `arena_participants`, `arena_submissions` with constraints/indexes/RLS/revokes/sequence sweep.
- Store exports:
  - `ARENA_STORAGE_NOT_READY_ERROR`, `isMissingRelationError` reuse.
  - `ensureDailyArenaContest(now?): Promise<ArenaContest>`
  - `loadArenaContestBySlug(slug): Promise<ArenaContest | null>`
  - `loadArenaContests(now?): Promise<ArenaContestSummary[]>` (ensures daily; includes exerciseCount/participantCount/hostName)
  - `loadArenaContestDetail(slug, viewerUserId?): Promise<ArenaContestDetail | null>` (contest, public exercises with points & no hints/answers, leaderboard, viewer state)
  - `createArenaContest(input, hostUserId): Promise<{ contest: ArenaContest; slug: string }>`
  - `joinArenaContest(slug, userId, now?): Promise<{ ok: true; participant } | { ok: false; code: "not_found"|"ended"|"cancelled"; error }>`
  - `submitArenaAnswer(slug, userId, exerciseId, response, now?): Promise<...>` with result kinds not_found/not_live/not_joined/invalid_exercise/ok (returns `{ correct, verdict, submittedAt }`)
  - `cancelArenaContest(slug, userId): Promise<"ok"|"not_found"|"forbidden">`
  - `loadArenaReceiptData(slug, userId): Promise<{ contest, row, exercises } | error>` (ended + participant)

- [ ] **Step 1: Create migration** with the exact schema/checks/indexes/RLS/revokes.
- [ ] **Step 2: Implement `lib/arenaStore.ts`** using transactions for daily contest creation, creation, submit; sort contest list by status priority; leaderboard display names via `memberDisplayName`; contest exercises use `toPublicGymExercise` with `hints: []` plus `points`.
- [ ] **Step 3: Apply migration locally**, run `npx tsc --noEmit`.

---

### Task 3: API routes

**Files:**
- `app/api/arena/_utils.ts`
- `app/api/arena/contests/route.ts` (GET list, POST create)
- `app/api/arena/contests/[slug]/route.ts` (GET detail, PATCH cancel)
- `app/api/arena/contests/[slug]/join/route.ts` (POST)
- `app/api/arena/contests/[slug]/submit/route.ts` (POST)
- `app/api/arena/contests/[slug]/leaderboard/route.ts` (GET)
- `app/api/arena/contests/[slug]/receipt/route.ts` (GET)

- [ ] **Step 1: Implement routes** with validation, auth/optional auth, same-origin, rate limits, no-store, 503 missing-table handling.
- [ ] **Step 2: Verify live with curl/local server**: daily contest list/detail, guest detail hides hints/answers, create/join/submit/leaderboard/receipt flows, invalid payloads.
- [ ] **Step 3: `npx tsc --noEmit`** — pass.

---

### Task 4: `/arena` hub + contest page UI

**Files:**
- `app/(public)/arena/page.tsx`
- `app/(public)/arena/ArenaHubClient.tsx`
- `app/(public)/arena/[slug]/page.tsx`
- `app/(public)/arena/[slug]/ArenaContestClient.tsx`
- `app/(public)/arena/[slug]/ArenaExerciseRunner.tsx`

- [ ] **Step 1: Build hub** with hero, filterable contest cards (Live now / Upcoming / Ended; All includes cancelled with a badge), signed-in host form, links; signed-out CTA.
- [ ] **Step 2: Build contest page client** with live clock, join, participant summary, exercise list/runner (no hints/answers, before or after end), leaderboard (poll + refresh), host cancel, ended contest receipt panel; 360px responsive and accessible.
- [ ] **Step 3: Lint/tsc** — pass.

---

### Task 5: Integration, guide, docs

**Files:** `app/components/Sidebar.tsx`, `app/components/public/PublicHeader.tsx`, `app/components/Footer.tsx`, `app/components/CommandPalette.tsx`, `app/(app)/dashboard/page.tsx`, `lib/guideContent.ts`, `README.md`, `REMAINING.md`, `docs/ARCHITECTURE.md`.

- [ ] Add Arena links in navigation and dashboard; add Guide group/feature for Radar Arena; update migration/route/architecture/testing docs after counts are known.
- [ ] Ensure existing E2E link labels remain intact.

---

### Task 6: E2E + deployment

**Files:** Create `e2e/arena.spec.ts`.

- [ ] Tests:
  - public `/arena` renders Daily Arena + filters; detail page shows 3 exercises, no hints/answers; 360px no overflow.
  - signed-in create club contest (UI or API), auto-join host, detail viewer state, join idempotent, submit wrong then correct via UI/API, leaderboard score/penalty/order, receipt after ending (update ends_at via DB), non-participant/guest submit rejected, cancel permissions, invalid create inputs.
  - daily arena join/submit flow and leaderboard.
- [ ] Run `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, `npm run build`, full local Playwright suite with fresh seed/server.
- [ ] Apply migration to production (manual workflow), push to `main`, wait for Vercel Ready, smoke test `/arena` and `/api/arena/contests`; stop local processes.
