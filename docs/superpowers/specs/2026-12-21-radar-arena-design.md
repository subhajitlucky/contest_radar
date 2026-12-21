# Radar Arena — Owned Contests, Club Hosting, Leaderboards (Part 1) Design

## Intent and why

Mastery Gym gave ContestRadar its own problem bank and attempt ledger. Radar Arena turns that into a live competition surface: an automatic **Daily Arena Sprint**, **club-hosted contests**, server-side scoring, leaderboards, and signed result receipts. It does not depend on Codeforces/LeetCode hosting for contests. By owning the contest experience, ContestRadar gets scheduled reasons to return and a source of verifiable competition results for the Passport Network.

**Scope split:** This slice ships owned contests built on the Mastery Gym exercise bank (no arbitrary user code execution). Sandboxed code judging for user-submitted programs requires a separate container/worker host outside Vercel and is planned as **Arena Part 2** once this contest core is live. All contest, participant, submission, scoring, and receipt primitives are designed to support code problems later.

Audience: anyone who wants to solve programming questions — casual daily players, competitive programmers, college clubs, and coaches hosting practice rounds.

## Goals

- **Daily Arena Sprint**: automatic daily contest (UTC day, slug `daily-YYYY-MM-DD`) using that day's frozen Mastery Gym trio; anyone signed in can join and climb the day's leaderboard.
- **Club-hosted contests**: signed-in users create scheduled contests (3–6 owned exercises, auto mix or manual exercise IDs, start/end window, policy), share a link, and participants join.
- **Server-side contest play**: answers checked on the server, attempts only accepted while the contest is live and after joining; no hints/answers/explanations revealed during a live contest.
- **Deterministic leaderboard**: points by difficulty; tie-break by elapsed time from personal start plus wrong-answer penalty; first correct submission per exercise counts.
- **Signed result receipts**: ended contests issue an Ed25519-signed `ContestRadarArenaResultReceipt` with rank/score/solved count.
- Public browse pages `/arena` and `/arena/[slug]`, plus nav, guide, and dashboard links.

## Non-goals (this slice)

- No arbitrary code execution, compilers, hidden test-case judging, or Docker worker (Arena Part 2).
- No payments, prizes, teams-in-contest, or elimination brackets.
- No user-authored exercise statements in-app (hosts select from the curated 48-exercise library).
- No live websocket push; pages poll/refresh on action and a lightweight interval.

## Anti-goals

- Do not trust client-supplied elapsed time, scores, or answers for ranking.
- Do not reveal correct answers/explanations/hints during a live contest.
- Do not allow submissions before joining or outside the live window.
- Do not mutate frozen daily sets or contest exercise sets after creation (except host cancel).

## Contest lifecycle and rules

- **Status**: derived from `cancelled_at` and time vs `starts_at`/`ends_at` (`upcoming | live | ended | cancelled`), UTC timestamps.
- **Daily Arena**: lazily ensured on `/api/arena/contests` and detail/list calls. Slug `daily-<UTC YYYY-MM-DD>`; starts at UTC midnight, ends next UTC midnight; exercises are the frozen `gym_daily_sets` trio for that UTC day; policy `human-only`; kind `daily`; host null.
- **Club contest creation validation**:
  - title 4–80 chars, description optional ≤500 chars, policy in `human-only | ai-assisted | agent-allowed`.
  - `startsAt` ≥ now − 30 minutes; `endsAt` > `startsAt`; duration 5 minutes–14 days; startsAt ≤ now + 365 days.
  - Exercises: 3–6 positions. Either explicit `exerciseIds` (unique valid active exercise slugs) or auto selection from `mix` (`balanced | beginner | advanced`) and `count` (3–6).
  - Host is auto-joined at creation; `started_at = max(starts_at, now)`.
  - Slug: slugified title + 6-char random suffix, unique; max 80 chars.
  - Per-user cap: 20 hosted contests; creation rate limit 10/hour.
- **Join**: signed-in only; allowed while `upcoming` or `live`; rejected for ended/cancelled. `started_at = max(starts_at, join time)`. Idempotent if already joined.
- **Play**: signed-in, joined, contest `live`. Submissions accepted for exercises belonging to the contest. Server evaluates with `evaluateGymExercise`. Attempts are recorded with server `submitted_at`; multiple attempts allowed. Response shows only `correct`/verdict (no explanation/answer/hints) while live.
- **Cancel**: host of a club contest may cancel while upcoming/live; submissions and joins reject cancelled contests.
- **Scoring** (server-side only):
  - Base points by difficulty: beginner 100, easy 200, medium 350, hard 500, elite 700.
  - Score = sum of points for exercises with ≥1 correct submission.
  - Solved count = number of such exercises.
  - Penalty seconds = sum over solved exercises of `floor((firstCorrectAt − started_at) / 1000)` + `60 × wrongSubmissionCount` (all wrong submissions by that participant in the contest).
  - Rank order: score desc → solved count desc → penalty asc → joined_at asc → display name asc.
  - Display name: linked Codeforces handle if present, otherwise existing `memberDisplayName` privacy alias; never email.
- **Receipts**: after contest is `ended` (not cancelled), a joined participant can fetch `GET /api/arena/contests/[slug]/receipt`; requires `SIGNING_PRIVATE_KEY` or returns 503. Credential includes contest metadata, rank, score, solved count, penalty, exercises solved list.

## Data model

Migration `db/zzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena.sql` (28 z's, sorts after mastery-gym):

- `arena_contests`: id UUID PK, slug TEXT UNIQUE, title, description, kind (`daily|club`), host_user_id FK users ON DELETE SET NULL, policy, starts_at, ends_at, cancelled_at, created_at, updated_at, CHECK ends_at > starts_at. Indexes on starts_at/ends_at/kind/host.
- `arena_contest_exercises`: contest_id FK CASCADE, exercise_id FK gym_exercises ON DELETE RESTRICT, position, points, PK (contest_id, exercise_id), index exercise_id.
- `arena_participants`: contest_id FK CASCADE, user_id FK users ON DELETE CASCADE, joined_at, started_at, PK (contest_id, user_id), index user_id.
- `arena_submissions`: id BIGSERIAL PK, contest_id, user_id, exercise_id, response, correct, submitted_at; FKs to participants and contest_exercises; indexes (contest_id, user_id), (contest_id, submitted_at). No client elapsed field.
- RLS enabled on all four tables, privileges revoked from `anon`/`authenticated`, sequence `arena_submissions_id_seq` + sequence sweep.

## APIs

All JSON no-store; mutations same-origin + rate-limited.

- `GET /api/arena/contests?status=all|live|upcoming|ended` — public. Ensures today's Daily Arena, returns contests sorted (live/upcoming/ended) with exercise/participant counts and host display name.
- `POST /api/arena/contests` — signed-in; validates input; creates club contest + auto-joins host; returns 201 contest summary/detail.
- `GET /api/arena/contests/[slug]` — public. Returns contest, status, policy, public exercises with points (hints stripped), leaderboard, and viewer state when signed in (`joined`, `startedAt`, `isHost`, solved/attempted IDs, score, penalty, rank). Ensures Daily Arena when resolving daily slugs/today.
- `PATCH /api/arena/contests/[slug]` — signed-in host cancel (`{ action: "cancel" }`); 404/403 as appropriate.
- `POST /api/arena/contests/[slug]/join` — signed-in; idempotent join; 409 when ended/cancelled.
- `POST /api/arena/contests/[slug]/submit` — signed-in, rate-limited; body `{ exerciseId, response }`; 403 not joined; 409 not live/cancelled/ended; 404 unknown exercise/contest; returns `{ ok, correct, verdict, submittedAt }`.
- `GET /api/arena/contests/[slug]/leaderboard` — public; same rows as detail.
- `GET /api/arena/contests/[slug]/receipt` — signed-in participant; contest ended & not cancelled; 503 if signing unconfigured; returns credential + signed proof.
- Missing migration tables fail closed 503 "Arena storage is not ready. Run database migrations."

## Pages and UX

- **`/arena`** public hub:
  - Hero: "Radar Arena"; chips (owned exercises, club-hosted, daily sprint, signed receipts).
  - Status filter chips (Live now / Upcoming / Ended / All), refresh button; contest cards with kind/status/policy badges, title, description, times, exercise/participant counts, Open contest link.
  - Signed-in host panel: title, description, start/end datetime-local (defaults now + 5 min / + 1 hour), policy, mix preset, exercise count; submit creates and navigates to contest page. Signed-out CTA to sign in; API contract supports manual `exerciseIds`.
- **`/arena/[slug]`** contest page (client with initial fetch + 15s poll):
  - Header with status/kind/policy badges, title, description, times, formatted countdown (starts in / ends in), host name.
  - Join button when signed in + upcoming/live + not joined; join CTA sign-in for guests.
  - Participant summary when joined: rank, score, solved, penalty.
  - Exercise list (points, difficulty, kind, topic); clicking an exercise opens Arena runner when live + joined; solved/attempted badges.
  - Arena runner: no hints, no explanations/answers; submit answer, shows Accepted / Wrong answer, retry on wrong; **no** answer key leakage.
  - Leaderboard table with rank, competitor, solved, score, penalty; highlights viewer; empty state.
  - Receipt panel for joined participants after contest ends (signed credential JSON + copy).
  - Host cancel button for active club contest host.
  - Mobile-first at 360px, accessible headings/labels/status live region.
- **Navigation & guide**: "Arena" in sidebar Radar group, public header menu, footer, command palette, dashboard link/card, new Guide group/feature.

## Builder check resolutions

1. **Auto mix slots are fixed and deterministic.** Slots by index: `balanced` = `[beginner|easy, easy|medium, hard|elite, beginner|easy, medium, hard|elite]`; `beginner` = `[beginner, easy, beginner|easy, easy, beginner, easy|medium]`; `advanced` = `[medium, hard, medium|hard, hard, elite, medium|hard|elite]`. Within each slot, active exercises are sorted by FNV-1a hash of `${seed}:${slot}:${exerciseId}`; the seed is `${hostUserId}:${title}:${now}:${randomBytes(6).hex}` generated once at creation. Picks prefer distinct topics, then distinct kinds, then deterministic order. If a band is empty, the pool falls back to remaining active exercises; if fewer than 3 exercises exist, creation fails with `invalid_exercises`.
2. **Cancelled contests are visible**: they sort last in `all` lists with a `cancelled` badge, are excluded from `live`/`upcoming`/`ended` filters, and direct links still render their detail/leaderboard read-only; joins/submissions/receipts reject them.
3. **Contest answers/explanations/hints stay hidden permanently in this slice** (no post-contest review mode yet). Detail/submit payloads never include answer keys or explanations; this is asserted in tests after contests end.
4. **Only today's Daily Arena is auto-created.** A past `daily-YYYY-MM-DD` slug that was never created returns 404; if it existed, its detail/leaderboard remains viewable as an ended contest. No on-demand backfill of historical daily contests.

## Testing and rollout

- Unit: `lib/arena.test.ts` — validation boundaries, slugify, auto mix selection determinism/range, status derivation, points map, leaderboard first-correct/penalty/ranking/tie-breaks/display alias.
- E2E `e2e/arena.spec.ts` — public hub/detail; signed-in host creates live club contest via UI/API, joins, submits through UI and API, wrong attempt penalty, leaderboard ordering/viewer highlight, receipt after ending, cancel permissions, daily arena availability, invalid inputs, 360px overflow.
- Migrate locally + production via manual workflow before deploy; verify production `/arena`, daily contest, detail, leaderboard, smoke tests; no new env vars beyond existing `SIGNING_PRIVATE_KEY`.
