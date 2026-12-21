# Mastery Gym + Daily Radar — Design

## Intent and why

ContestRadar currently depends on external judges for practice problems and contest execution. The first owned-content pillar is a **Mastery Gym**: a library of original, interactive programming exercises that ContestRadar owns, evaluates itself, and uses to build a daily habit (`Daily Radar`). The problem bank, exercise evaluator, attempt ledger, and signed receipts are intentionally reusable by later pillars: Radar Arena contests, Verified Skill Passport Network, and Agent Arena.

Audience: anyone interested in solving programming questions, from absolute beginners to advanced competitive programmers. The first seed library covers beginner → intermediate broadly, with a smaller hard/elite set for stretch.

## Goals

- Ship an owned practice surface at `/gym` with a deterministic **Daily Radar** (3 exercises/day) and a filterable library.
- Support five original exercise kinds (debug, predict output, complexity, edge cases, fix-the-line) evaluated server-side without executing arbitrary user code.
- Persist signed-in attempts in Postgres, compute streaks and topic mastery, and let guests try exercises without saving.
- Issue an Ed25519-signed Daily Radar completion receipt.
- Reuse the same exercise model, evaluator, and attempt schema in Radar Arena later.
- Work for signed-out and signed-in users, on mobile and desktop, accessible and printable-friendly.

## Non-goals (this slice)

- No arbitrary code execution or sandboxed judge (that belongs to Radar Arena).
- No contest rooms, rankings, timed competition modes, or club hosting yet.
- No adaptive difficulty engine that generates exercises; selection is deterministic from a curated library.
- No Passport Network organizer/recruiter features; only a signed receipt is produced now.
- No payments, subscriptions, or AI grading.

## Anti-goals

- Do not hide answers in client payloads before an attempt.
- Do not rely on external problem links or third-party judging for Gym content.
- Do not make guest evaluation impossible or require an account to try a single exercise.
- Do not fabricate mastery: mastery comes only from first-party attempt records.

## Exercise model

`GymExercise` fields:

- `id` (slug, stable primary key), `title`, `version`
- `kind`: `debug | predict | complexity | edge | fix`
- `difficulty`: `beginner | easy | medium | hard | elite`
- `topic`: one primary topic slug (e.g. `arrays`, `binary-search`, `dp`, `graphs`)
- `prompt`: question text
- `code?`: short snippet, `language?`: `python | cpp | js | text`
- `responseMode`: `choice | text`
- `options: string[]` / `correctOption: number` (choice mode)
- `acceptedAnswers: string[]` (text mode; first entry is canonical display answer)
- `hints: string[]` (2–3 progressive hints)
- `explanation`: shown after submission
- `estimatedSeconds`: 15–1800
- `active`: boolean (seed content is upserted; inactive hides an exercise)

### Evaluation

- Choice answers are submitted as the option index and compared to `correctOption`.
- Text answers are normalized (trim, collapse whitespace, lowercase, remove surrounding backticks/quotes) and compared against normalized `acceptedAnswers`.
- Public views returned by GET endpoints omit `correctOption`, `acceptedAnswers`, and `explanation`; `hints` are included so the client can reveal them progressively and report `hintsUsed`.
- Submitting an attempt returns `correct`, the correct answer, and `explanation`.

## Daily Radar

- **One global daily set** of 3 exercises per calendar day in the user's timezone. Everyone sees the same trio for a given day and timezone, making it shareable.
- **Daily sets are frozen once created:** the first request for a `dayKey` computes the trio and persists it in `gym_daily_sets` (`day_key` PK, `exercise_ids TEXT[]`). Later daily, progress, and receipt requests for that day reuse the stored set, so seed edits, version bumps, or deactivation never change past sets or invalidate earned receipts.
- Selection is deterministic from `dayKey` and the active library when the set is first created:
  - one warm-up from `beginner`/`easy`,
  - one core from `easy`/`medium`,
  - one stretch from `hard`/`elite`.
  - Prefer distinct exercise kinds and topics where possible; fall back gracefully if the library is small.
- `dayKey` is `YYYY-MM-DD` computed with `Intl.DateTimeFormat("en-CA", { timeZone })`; invalid timezones fall back to `Asia/Kolkata` (validated with existing `isValidTimeZone`).
- **Progress:**
  - `dailyComplete` for today = at least one correct attempt with `day_key = today` on each of the 3 frozen Daily Radar exercises for today. The attempt's `source` (`daily` or `practice`) does not matter.
  - Per-exercise Daily Radar status (`attempted`, `correct`) reflects **today's attempts only**, not all-time history. All-time mastery uses every attempt.
  - `streakCurrent` = consecutive days ending today with at least one correct attempt on any exercise (if today has none, streak can still count through yesterday; breaks when a full day is missed).
  - `streakLongest` = longest run of consecutive active days.
- **Timezone:** day keys are computed server-side from the request's validated IANA timezone (default `Asia/Kolkata`). Each attempt stores the `time_zone` used; switching timezone can shift which `day_key` an attempt lands on and is recorded, which is acceptable for practice. Clients never submit arbitrary `day_key` values.
- **Guest mode:** guests can fetch Daily Radar, reveal hints, and submit answers for immediate evaluation; nothing is persisted. UI explains that signing in saves streak and receipts.

## Pages and UX

`/gym` is a public route using the public/app shell layout pattern (like `/practice`).

- Hero: Mastery Gym + Daily Radar, streak / solved / accuracy chips.
- **Daily Radar panel:** 3 exercise rows with difficulty/kind/topic chips and estimated time; each opens the exercise runner.
- **Exercise runner:** prompt, code snippet, progressively revealed hints, choice buttons or text input, submit; after submit shows correct/incorrect, explanation, correct answer, and retry option for wrong attempts. Tracks elapsed time and hints used.
- When today's Daily Radar is complete: success state, dashboard/sidebar link, "Get signed receipt" action (signed-in) with copyable credential JSON; guests get a sign-in CTA.
- **Practice library:** filters for difficulty, topic, kind; cards show title/kind/difficulty/topic/time and open in the runner. No external problem links.
- **Progress panel (signed-in):** streak, solved, accuracy, daily completion, per-topic mastery bars, recent attempts. Guests see a start-free/sign-in prompt.
- Navigation: add "Mastery Gym" to sidebar (Prepare), public header More links, footer Compete/Explore, command palette, and guide content. Dashboard gets a compact Daily Radar card linking to `/gym`.
- Accessible labels, progress semantics, keyboard-friendly controls, no horizontal overflow at 360px, consistent design tokens.

## Data model

Migration `db/zzzzzzzzzzzzzzzzzzzzzzzzzzz-mastery-gym.sql` (27 z's, sorts after all existing migrations):

- `gym_exercises`: id PK, version, title, kind, difficulty, topic, prompt, code, language, response_mode, options JSONB, correct_option INTEGER, accepted_answers TEXT[], hints JSONB, explanation, estimated_seconds, active BOOLEAN, timestamps. Indexes on `(difficulty)`, `(topic)`, `(kind)`, and `active`.
- `gym_daily_sets`: day_key TEXT PK, exercise_ids TEXT[] NOT NULL, created_at TIMESTAMPTZ. Stores the frozen 3-exercise trio per day.
- `gym_attempts`: id BIGSERIAL PK, user_id FK users ON DELETE CASCADE, exercise_id FK gym_exercises ON DELETE CASCADE, correct BOOLEAN, response TEXT, hints_used INTEGER (0–20), elapsed_seconds INTEGER (0–7200), source TEXT (`daily|practice`), day_key TEXT, time_zone TEXT, created_at. Indexes on `(user_id, day_key)`, `(user_id, exercise_id)`, `(user_id, created_at DESC)`, `(day_key)`.
- RLS enabled on all three tables, ALL privileges revoked from `anon`/`authenticated`, and sequence privileges revoked (including existing sequence sweep pattern from prior migrations).
- Seed upserts never delete rows; setting `active = false` hides an exercise from new daily sets/library while keeping historical attempts and frozen daily sets valid.
- Seed content lives in `lib/gymSeed.ts` (48 original exercises: 12 beginner, 12 easy, 12 medium, 9 hard, 3 elite); `lib/gymStore.ts` idempotently upserts it on first use per server process.

## API

All JSON responses use `Cache-Control: no-store`; mutations require same-origin and rate limiting.

- `GET /api/gym/daily?timeZone=...` — public. Seeds library, returns `dayKey`, `timeZone`, 3 public exercises, and for signed-in users per-exercise status (`attempted`, `correct`), `dailyComplete`, `dailyCorrectCount`.
- `GET /api/gym/exercises?difficulty=&topic=&kind=&limit=` — public. Returns public exercise list, total, and available facets (topics, difficulties, kinds).
- `GET /api/gym/exercises/[id]` — public exercise detail (public view) or 404.
- `POST /api/gym/attempts` — same-origin, rate-limited (signed-in per user; guest per IP). Body: `exerciseId`, `response`, `hintsUsed`, `elapsedSeconds`, `source`, optional `timeZone`. Evaluates server-side; inserts a `gym_attempts` row when signed in; returns correctness, correct answer, explanation, `dayKey`, `saved`.
- `GET /api/gym/progress?timeZone=...` — signed-in. Returns stats, today's daily completion, per-topic mastery, recent attempts.
- `GET /api/gym/receipt?day=YYYY-MM-DD&timeZone=...` — signed-in. Requires all 3 frozen Daily Radar exercises for `day` to have a correct attempt with `day_key = day`. Returns credential JSON (`ContestRadarDailyRadarReceipt`) and `signed` proof from `signJson`. 404 when not completed, 400 for invalid/future day, 503 if DB unavailable or `SIGNING_PRIVATE_KEY` is not configured (a receipt is never issued unsigned).
- Missing migration tables fail closed with 503 "Gym storage is not ready. Run database migrations."

## Seed content requirements

- 48 original exercises; no copied problem statements.
- Level spread: 12 beginner, 12 easy, 12 medium, 9 hard, 3 elite.
- Every difficulty has at least the kinds needed for Daily Radar selection; all exercises have non-empty prompt, 2–3 hints, explanation, estimated seconds, valid answer key.
- Predict-output snippets must be verified against Python/Node before shipping where applicable.
- Seed validation unit tests assert uniqueness, valid choice indices, non-empty accepted answers, valid ranges, and at least 3 exercises in each Daily Radar band.

## Integrations

- Signed receipt endpoint; UI receipt panel.
- Guide: add Mastery Gym feature card and quick-start/library mentions.
- Sidebar/header/footer/command palette/dashboard card links.
- README, ARCHITECTURE, REMAINING, and migration list updated.
- Future: Arena reuses `gym_exercises`/`gym_attempts` and evaluator; Passport can consume receipts in the Passport Network phase.

## Testing and rollout

- Unit: evaluator (choice/text normalization), daily selection determinism/balance, streak math, public view stripping, progress formatting helpers, seed validation.
- E2E: public `/gym` loads Daily Radar + library; guest wrong/correct submission shows explanation; signed-in attempt persistence, daily completion, progress, signed receipt, sign-out guest flow, 360px overflow, navigation link.
- Migration applies locally and in CI; apply to production before deploying so `/gym` never hits missing tables. Verify in production after Vercel Ready.
- No new environment variables required; `SIGNING_PRIVATE_KEY` already powers signed receipts. If signing is not configured, `/api/gym/receipt` fails closed with 503.

## Builder check resolutions

The design review asked four questions; these calls are now part of the design:

1. **Past Daily Radar sets are frozen** in `gym_daily_sets` and seed changes never alter them. Seed rows are upserted, never deleted; `active = false` only hides exercises from new selection/library.
2. **Daily status and receipt eligibility** require correct attempts with `day_key = day` on the frozen set, regardless of `source`. Daily per-exercise status is today-only; mastery is all-time.
3. **Timezone trust:** the server computes `day_key` from a validated client timezone and persists the timezone on each attempt; clients cannot submit a `day_key`. Changing timezone can shift an attempt's day and is recorded.
4. **Unsigned receipts are not issued:** `/api/gym/receipt` returns 503 when signing is not configured.
