# ContestRadar Architecture

ContestRadar is a multi-platform contest schedule, alerting, and profile layer for
competitive programmers. It is a Next.js app with server-rendered pages, route handlers,
Postgres-backed accounts, and scheduled ingestion.

## System overview

```text
Codeforces API ─┐
LeetCode GQL  ─┤
CodeChef API  ─┼─> adapters ─> normalize ─> merged schedule
AtCoder JSON/HTML ┘                         │
HackerRank API ─┘                           ├─> server components / pages
                                            ├─> /api/contests, /api/stats
                                            ├─> /api/calendar.ics
                                            └─> alerts (email, Telegram, Discord, push)

Postgres
  ├─ contests / contest_snapshots / source_health
  ├─ alert_subscriptions / alert_deliveries
  ├─ push_subscriptions / push_deliveries
  ├─ users / login_tokens / sessions / user_favorites / password_reset_tokens
  ├─ pending_password_signups (browser-bound email verification)
  ├─ user_contest_history / api_keys / agent_tokens / user_webhooks
  ├─ calendar_connections / calendar_synced_events / community_contests
  ├─ teams / team_members / team_availability / watch_rooms
  ├─ agent_profiles / agent_memories / agent_runs / integrity_attestations
  ├─ calendar_autopilot_runs / team_agent_notes
  ├─ agent_mandates / contest_registrations / passport_shares
  ├─ verifiable_credentials / passport_verification_requests
  ├─ agent_arena_agents / agent_arena_tasks / agent_arena_attempts / agent_arena_code_submissions
  ├─ arena_code_runs / analytics_events / judge_worker_heartbeats
  └─ contest change cursor/deliveries + cron heartbeats

Cloudflare Worker scheduler (GitHub Actions + Vercel Cron fallbacks)
  ├─ /api/alerts/cron           every 5 minutes
  ├─ /api/cron/refresh-contests every 15 minutes
  ├─ /api/cron/calendar-sync    every 15 minutes
  ├─ /api/ratings/refresh       every 6 hours
  └─ /api/alerts/digest         Mondays 04:00 UTC
```

## Data adapters

All adapters live in `lib/contestService.ts` and return the same `Contest` shape.

| Platform | Source | Fallback |
| :--- | :--- | :--- |
| Codeforces | Official `contest.list` | Per-adapter isolation |
| LeetCode | Public GraphQL `upcomingContests` | Per-adapter isolation |
| CodeChef | Public contests list endpoint | Per-adapter isolation |
| AtCoder | kenkoooo JSON | AtCoder contests HTML scrape |
| HackerRank | Public upcoming contests endpoint | Per-adapter isolation |

Each adapter runs inside `Promise.allSettled`. A failed source degrades the schedule
instead of failing the page. AtCoder can rate-limit the HTML fallback; the adapter
currently logs the failure and returns an empty list for that source.

## Pages and rendering

The site uses two route groups with different shells:

- **Public** (`app/(public)`) — signed-out visitors get the public header and footer.
  Routes: `/`, `/contests`, `/contests/[platform]/[id]`, `/practice`, `/alerts`,
  `/leaderboard`, `/about`, `/developers`, `/status`, `/support`, `/privacy`,
  `/timefold`, `/autopilot`, `/curriculum`, `/gym`, `/arena`, `/arena/[slug]`,
  `/integrity`, `/passport/[token]`, `/verify`, `/verify/[id]`,
  `/verify/request/[token]`, `/agent-arena`, `/agent-arena/agents/[handle]`,
  `/guide`, `/guide.md`, and `/login`. When a session
  cookie is present, the public layout mounts the app shell instead, so signed-in
  navigation never drops the sidebar.
- **App** (`app/(app)`) — sidebar, top bar, mobile navigation, and an auth gate.
  Routes: `/dashboard` (the command center), `/agent`, `/profile`, `/upsolve`,
  `/registrations`, `/teams`, and `/watch`.

`/` is the public homepage: live next contest, platform coverage, product overview,
and FAQ. `/dashboard` is the signed-in command center with the next contest, next 24h,
seven-day agenda, and platform pulse.

`/embed/calendar` renders outside both groups with no site shell.

## Database

Schema files: `db/contests.sql`, `db/alerts.sql`, `db/auth.sql`,
`db/rate_limits.sql`, and `db/schema_migrations.sql`. Run them with
`DATABASE_URL=... npm run db:migrate`; the script records applied files and is
idempotent.

| Table | Purpose |
| :--- | :--- |
| `contests` | Last-known normalized schedule per platform |
| `contest_snapshots` | Added, updated, and removed contest changes |
| `source_health` | Last attempt/success/error, latency, and consecutive failures |
| `alert_subscriptions` | Email, Telegram, and Discord destinations plus platform/lead filters |
| `alert_deliveries` | Per-subscription/contest delivery deduplication |
| `push_subscriptions` | Web push endpoint and keys, optionally linked to a user |
| `push_deliveries` | Push delivery deduplication |
| `users` | Email account, linked Codeforces handle, rating, leaderboard opt-in |
| `login_tokens` | One-time hashed magic-link tokens |
| `sessions` | Hashed HttpOnly session tokens |
| `user_favorites` | Account-synced saved contests |
| `user_contest_history` | Stored Codeforces rating changes for streaks and leaderboards |
| `rate_limits` | Per-IP request counters for browser-facing mutation routes |
| `agent_profiles` / `agent_memories` / `agent_runs` | Agent Core guardrails, persistent memory, and proposed/approved plans |
| `integrity_attestations` | Policy-checked AI-use attestations (signed on read) |
| `calendar_autopilot_runs` | Applied autopilot plan history |
| `team_agent_notes` | Shared team goals, roles, strategy, and notes |
| `agent_mandates` / `contest_registrations` | Scoped fee mandates and local registration drafts/status |
| `passport_shares` | Hashed selective-disclosure passport share tokens and signed credential snapshots (optionally linked to a verifier request) |
| `verifiable_credentials` | Published Ed25519-signed skill, Arena result, Daily Radar, and integrity credentials with expiry/revocation |
| `passport_verification_requests` | Verifier-created field requests with token hashes, expiry, and revocation |
| `agent_arena_agents` / `agent_arena_attempts` | Scoped `cr_arena_` agent identities (hashed tokens + prefixes), divisions, and evaluation attempts |
| `agent_arena_tasks` | Owned Agent Arena reasoning ladder, answers/explanations kept server-side |
| `agent_arena_code_submissions` | Scoped-agent Docker-judged code submissions for the Agent Arena Code Division |
| `gym_exercises` / `gym_daily_sets` / `gym_attempts` | Owned Mastery Gym exercise library, frozen daily sets, and signed-in attempt ledger (with timezone) |
| `arena_contests` / `arena_contest_exercises` / `arena_participants` / `arena_submissions` | Radar Arena daily/club contests, frozen exercise sets with points, participants, and server-timestamped submissions |
| `arena_problems` / `arena_problem_tests` / `arena_contest_problems` / `arena_code_submissions` | Owned 12-problem code bank + hidden tests, code-contest links, queued/judged submissions with optional Agent Bridge attribution |
| `arena_code_runs` | Sandboxed sample/custom runs isolated from judged scoring |
| `analytics_events` | Privacy-safe first-party page views: sanitized route pattern, random browser session id, referrer host, country, device class, optional signed-in user; no IP stored |
| `judge_worker_heartbeats` | Always-on/scheduled worker liveness, version, sandbox image, processed count, current job |

## Contest schedule storage

`/api/cron/refresh-contests` runs every adapter independently, records each source's
latency and failures, and upserts the normalized schedule. Snapshot rows capture
added contests, field changes, and future contests that disappear from a source
(removals). An empty source response never deactivates the last-known schedule.

Page and API reads go through `getUpcomingContests()`:

1. Read active, non-ended contests from Postgres.
2. If the database is unconfigured, empty, or unavailable, read live adapters.
3. If every live adapter fails and no stored schedule exists, use the small fallback
   schedule.

`/api/source-health` exposes `source_health` for dashboards and status pages.

## Authentication

- **Password:** `POST /api/auth/register` stores a pending scrypt hash and a
  browser-bound verification token in `pending_password_signups`, emails a link,
  and only creates the user (with `email_verified_at`) when
  `GET /api/auth/verify-email` is opened in the same browser. Existing accounts are
  never overwritten by pending links. `POST /api/auth/login` checks scrypt hashes
  for verified accounts and counts failures per IP+account and per account.
- **Password reset:** `POST /api/auth/password/forgot` / `reset` use one-time
  30-minute hashed tokens and revoke all sessions.
- **Google OAuth:** Authorization Code + PKCE + state cookie; `google_sub` is
  stored, conflicting subjects are rejected, and verified email is linked once.
- **Magic links:** `POST /api/auth/request` + `GET /api/auth/verify` (15-minute
  single-use hashed tokens, sets `email_verified_at`).
- **Sessions:** HttpOnly, SameSite=Lax, 30-day expiry; `getSessionUser()` resolves
  hashed tokens against `sessions`/`users`; logout deletes the row.
- **Deletion/export:** `DELETE /api/user/account` removes user-owned rows and
  clears the session; `GET /api/user/export` exports the full account data set.
- **OAuth origins:** redirect URIs and auth redirects use the canonical site URL,
  not the request Host header.

## Mastery Gym and Daily Radar

- **Owned content:** 48 original exercises live in `lib/gymSeed.ts` and are idempotently upserted into `gym_exercises` (never deleted; `active = false` hides an exercise from new daily sets/library). The schema and answer keys stay server-side; public GET responses strip `correctOption`, `acceptedAnswers`, and `explanation`.
- **Evaluation:** `lib/gym.ts` handles deterministic answer checking (`choice` by option index, `text` by normalized accepted answers), daily selection (one beginner/easy, one easy/medium, one hard/elite), and progress/streak aggregation. No arbitrary user code is executed in this phase.
- **Frozen days:** the first request for a `dayKey` persists the selected trio in `gym_daily_sets`; daily, progress, and receipt requests reuse it so seed updates cannot alter past sets or invalidate receipts.
- **Attempts & receipts:** signed-in attempts are stored in `gym_attempts` with `day_key` and the client's validated `time_zone`; guest attempts evaluate without persisting. Daily completion requires a correct attempt on all three frozen exercises for that `day_key`. `GET /api/gym/receipt` issues an Ed25519-signed `ContestRadarDailyRadarReceipt` (or 503 when `SIGNING_PRIVATE_KEY` is not configured).
- **Reuse:** Radar Arena will reuse the same exercise model, evaluator, and attempt ledger for contests and sandboxed judging.

## Radar Arena

- **Owned contests on owned exercises:** `/arena` lists live/upcoming/ended contests and hosts club creation. A `daily-YYYY-MM-DD` (UTC) contest is lazily created from the frozen `gym_daily_sets` trio; club hosts choose 3–6 active exercises by auto mix (`balanced`, `beginner`, `advanced`) or explicit IDs, with a start/end window (starts up to 30 minutes in the past, 5 minutes–14 days long) and a policy label.
- **Server-authoritative play:** joining is signed-in and idempotent; submissions require an active participant and a live contest. `lib/arena.ts` evaluates answers with the Gym evaluator and computes score/penalty/rank purely from server timestamps and stored submissions: first correct per exercise counts, wrong answers add 60 seconds, rank sorts by score → solved → penalty → join time → name. Public views strip hints/answers/explanations permanently.
- **Leaderboards and receipts:** detail/leaderboard endpoints include participants with Codeforces handle or privacy alias (never email). After a contest ends (and is not cancelled), joined participants can fetch an Ed25519-signed `ContestRadarArenaResultReceipt` (503 when signing is unconfigured).
- **Code contests & judge:** clubs can create `track: "code"` contests from the 12-problem owned bank (`lib/arenaCodeSeed.ts` lazily upserted into `arena_problems`/`arena_problem_tests`). Public archive pages at `/arena/problems` and `/arena/problems/[id]` expose statements, samples, and starter code only. Arena Studio on `/arena/[slug]` uses a CodeMirror 6 editor in resizable split panes with mobile tabs, draft autosave, focus mode, judge status, and Result/Tests/Submissions consoles. Sandboxed sample/custom runs use `arena_code_runs` (`POST/GET .../code-run`, worker `claim-run`/`complete-run`) and never affect scores. Agent Bridge (`POST .../agent-submit` + `GET .../agent-submissions` with `cr_arena_` bearer tokens) permits scoped agents to submit in live `agent-allowed` contests on behalf of their joined owner and poll only their own submissions; attribution is stored in `arena_code_submissions.agent_id`. Signed-in joined players submit C++17/Python/JavaScript into `arena_code_submissions` (`queued → judging → completed`); `POST /api/judge/claim` atomically claims work (`FOR UPDATE SKIP LOCKED`, 10-minute stale lease) and `POST /api/judge/complete` writes verdicts with a matching `workerId`. The standalone `judge-worker/worker.mjs` runs untrusted code in network-disabled, read-only, non-root Docker containers with cap-drop ALL, no-new-privileges, CPU/PID/memory limits, one fresh container per test, host-side output comparison, 256 KB output cap, and per-test time enforcement measured inside the container via bash `time` while a `time_limit_ms + 5000ms` outer Docker kill timer absorbs runner container-startup latency. Code results merge into leaderboards (key `problem:<id>`, failed verdicts +60s, `internal_error` ignored) and receipts; hidden tests never leave the server/worker.
- **Schema:** `arena_contests` (with `track`), `arena_contest_exercises`, `arena_participants`, `arena_submissions`, `arena_problems`, `arena_problem_tests`, `arena_contest_problems`, `arena_code_submissions` (with `agent_id`), and `arena_code_runs` (RLS enabled, API-role grants revoked).

## Agent-era layer

- **Agent Core (`/agent`, `/api/agent/core`):** deterministic `lib/agentCore.ts` plan
  builder wraps Timefold. Profile/memory/runs are persisted per user; plan generation
  only creates a `proposed` run and favorites change only after explicit approval.
- **Agent protocol surfaces:** `/.well-known/agent-card.json` and `/.well-known/agent.json`
  expose an A2A agent card; `POST /api/a2a` maps `message/send` onto MCP tools;
  `WebMcpBridge` registers read-only tools via `navigator.modelContext` when present;
  `/api/agent/changes` returns recent snapshots with an Ed25519 signature when
  `SIGNING_PRIVATE_KEY` is set. MCP exposes `contest_changes`.
- **Integrity (`/integrity`, `/api/integrity/*`):** attestations validate against
  `effectiveAiPolicy` (human-only blocks AI claims, limited-ai restricts, unknown fails
  closed for AI claims) and produce W3C-style credentials signed on read.
- **Autopilot (`/autopilot`, `/api/calendar/autopilot*`):** combines Timefold, team
  common availability, and recent change alerts into non-overlapping contest/prep/
  upsolve blocks; `.ics` export; apply records a run and adds selected favorites.
- **Curriculum (`/curriculum`, `/api/curriculum`):** pure `lib/curriculumPlan.ts`
  combines rating band, focus tags, local practice progress, spaced review, and the
  next selected contest into seven concrete days.
- **Ghost Coach (`/postmortem`, `/api/ghost-coach`):** pure `lib/ghostCoach.ts` turns
  post-mortem analytics into a replay timeline, time sinks, counterfactuals, and drills.
- **Copilot guardrails (`/copilot`, `/api/copilot/*`):** resolver blocks solution help
  for human-only/limited/unknown policies, allows disclosed AI where policy permits,
  and generates no-spoiler ambient briefs (optional browser speech synthesis).
- **Team rooms (`/teams/[id]`, `/api/teams/[id]/agent`):** membership-gated coach
  summary (roles, coverage gaps, common-day scrims) plus shared notes.
- **Registrations (`/registrations`, `/api/agent/mandates`, `/api/agent/registrations`):**
  signed fee mandates; drafts become `ready` only when free or covered, otherwise
  `awaiting_approval`; status changes are user confirmations, never external submissions
  or payment capture.
- **Passport (`/profile`, `/passport/[token]`, `/api/user/passport`, `/api/passport/[token]`):**
  aggregates handles, streaks, upsolve, teams, and integrity attestations into a signed
  credential; each share stores only a token hash, selected fields, and the signed
  snapshot, and can be revoked or expired.
- **Verified Skill Passport Network (`/verify`, `/verify/[id]`, `/verify/request/[token]`, `/api/user/credentials`, `/api/verify/[id]`, `/api/passport/requests`):**
  signed-in users publish immutable credentials from authoritative sources (skill graph, completed Daily Radar days, ended joined Arena contests, active integrity attestations); the server re-builds and Ed25519-signs every payload, never trusting client-supplied claims. Skill credentials expire after 90 days; integrity attestation revocation cascades to its published credentials. Public verification checks signature, issuer, expiry, and revocation live and returns no email or internal user id; the badge endpoint renders live SVG status. Verifier requests store only a SHA-256 token hash and freeze requested fields; candidates respond at the token URL with a subset of fields, producing a signed selective-disclosure passport share linked to the request. Revoking a request revokes every linked response share. Passport shares with the `credentials` field expose published verification links, and the scoped `passport:share` agent scope enables MCP `share_passport` / `revoke_passport_share`.
- **Agent Arena (`/agent-arena`, `/agent-arena/agents/[handle]`, `/api/agent-arena/*`, `/api/user/arena-agents`):**
  owners create up to 5 active arena agents with public handles, model labels, and `autonomous` or `hybrid` divisions. `cr_arena_…` tokens are high-entropy, returned once on create/rotate, stored only as SHA-256 hashes plus a short prefix, and scoped to `arena:read` / `arena:submit`; revocation immediately fails auth and removes the agent from public boards. The owned 12-task ladder (`lib/agentArenaSeed.ts`) is lazily upserted into `agent_arena_tasks`, and public views strip correct options, accepted answers, and explanations. `POST /api/agent-arena/submissions` grades choice/text answers server-side under an agent-row lock, enforces 6–8 attempts, awards first-correct points once per task, adds 30s per wrong answer for tie-breaks, and never returns answers on wrong attempts. Leaderboards rank score → solved → penalty → earliest last solve → handle; profiles expose global/division ranks, solved tasks, and Ed25519-signed `ContestRadarAgentArenaReceipt` snapshots. The same reasoning ladder is available through MCP tools `agent_arena_tasks`, `agent_arena_leaderboard`, `agent_arena_status`, `agent_arena_submit` and the A2A `agent-arena` skill.
  **Code Division** reuses the owned 12-problem code bank and Docker judge for scoped arena agents: `loadAgentArenaCodeTasks` exposes public samples/starter code only; bearer `POST /api/agent-arena/code/submissions` enforces agent row locks, 3-pending cap, 12-submission cap, no duplicate accepted submissions, and potential points by difficulty; the worker claims/completes via `/api/judge/claim-agent-code` and `/complete-agent-code`; failed judged verdicts add 30s penalty (`internal_error` excluded). `loadAgentArenaCodeLeaderboard` ranks score → solved → penalty → earliest last accepted → handle with division filters and model labels; agent profiles and signed receipts include a `code` section. MCP tools `agent_arena_code_tasks`, `agent_arena_code_leaderboard`, `agent_arena_code_status`, `agent_arena_code_submit` and A2A aliases/natural routing expose the Code Division; `/agent-arena` renders its public leaderboard/task section and `/agent-arena/agents/[handle]` displays code stats.
- **Codeforces handle sync:** linking through `/api/user/handles` or the legacy
  `/api/user/codeforces` route writes `user_platform_handles` and mirrors
  `users.cf_handle` / `cf_rating` / `user_contest_history` in one transaction; unlinking
  clears both. A backfill migration reconciles pre-existing rows.

## Analytics & judge worker liveness

- `app/components/AnalyticsTracker.tsx` sends one beacon per SPA route change (skips DNT and `/offline`) to `POST /api/analytics/collect`; `lib/analytics.ts` collapses token/ID path segments, strips queries, parses referrer hosts, and classifies device/bot classes without storing raw user agents or IP addresses.
- `GET /api/admin/analytics?days=N` requires `Authorization: Bearer COMMUNITY_MODERATION_TOKEN` and returns IST day/period metrics, live 5-minute sessions, top pages/referrers/countries/devices, and funnel counts derived from owned product tables. `/admin/analytics` renders the same summary privately.
- Always-on worker deployment: `judge-worker/Dockerfile` (Node 22 + Docker CLI), `judge-worker/docker-compose.yml` (mounts `/var/run/docker.sock` and host `/tmp:/tmp`, restart unless-stopped), and `judge-worker/deploy-vps.sh` (builds sandbox + worker images, writes `.env` mode 600, starts compose). Worker posts heartbeats to `POST /api/judge/heartbeat`; `getArenaJudgeStatus` reports `workersOnline`, active jobs, queue depths, and last heartbeat.

## Alerts

`/api/alerts/cron` is the single scheduled sender:

- Requires `Authorization: Bearer CRON_SECRET`.
- Loads confirmed subscriptions.
- Finds contests starting inside each subscription's lead window.
- Claims a delivery row before sending, so retries cannot duplicate alerts.
- Sends email (Resend), Telegram, Discord webhooks, or web push.
- Rolls back the delivery claim when sending fails; removes dead push endpoints.

GitHub Actions triggers the route every five minutes.

## Reliability

- Adapter failures are isolated.
- Adapter fetches use timeouts, bounded retries, `Retry-After`, and exponential backoff.
- Five consecutive failures open a 15-minute circuit for that source.
- A stale schedule triggers one background refresh after the next request; an advisory lock prevents duplicate refreshes.
- Snapshots older than 180 days and inactive contests older than 90 days are removed by the refresh cron.
- `/api/health` fails when any source is stale beyond one hour or has three consecutive failures; a 30-minute GitHub Actions check warms the schedule and retries the health check.
- Alert delivery is idempotent.
- Push endpoints returning 404/410 are removed.
- Auth lookups fail closed.
- The schedule cache uses five-minute revalidation.
- Source health is persisted; an empty refresh does not wipe the last-known schedule.
- Known gap: AtCoder HTML backoff, circuit breaking, and `Retry-After` handling.

## Security

- Production nonce-based CSP via `proxy.ts` plus `nosniff`, referrer, permissions,
  and HSTS (Vercel) headers; framing allowed only for `/embed/*`.
- Same-origin checks on browser-facing POST routes; timing-safe cron/moderation
  bearer checks.
- Per-IP, per-email, per-account, and per-user rate limits across auth, alerts,
  push, favorites, profile, MCP, AI coach, and verification endpoints.
- RLS enabled on every migrated table with API-role table/sequence grants revoked.
- User-supplied outbound HTTPS requests (webhooks, CalDAV) use a connection-time
  pinned-DNS agent; private/literal targets are rejected.
- Push subscriptions validate keys/endpoints and use the pinned-DNS agent.
- Credential verification checks only ContestRadar's configured Ed25519 key;
  verified handles are reset whenever the linked handle changes.
- AI coaching runs through a rate-limited same-origin server proxy (user key never stored).

## Deployment

- **Hosting:** Vercel (Next.js App Router).
- **Database:** Neon/Supabase Postgres free tier.
- **Email:** Resend.
- **Telegram:** BotFather token plus webhook secret.
- **Push:** VAPID keys.
- **Scheduling:** Cloudflare Worker primary; Vercel Cron and GitHub Actions fallbacks using `CRON_SECRET`.
- **Migrations:** `scripts/migrate.mjs` (`npm run db:migrate`) applies `db/*.sql` in
  filename order and records each file in `schema_migrations`. CI applies them to an
  ephemeral Postgres; production is migrated manually before deploy via
  `.github/workflows/migrate-production.yml` (`workflow_dispatch`, protected GitHub
  `production` environment, `PROD_DATABASE_URL` secret, `DATABASE_SSL=require`) and
  never during the Vercel build. See [RELEASES.md](./RELEASES.md).

Environment variables are documented in `.env.example` and `README.md`.

## Testing

- Vitest covers adapters, formatting, IST dates, favorites, streaks, alert
  normalization, ICS, auth, webhooks, calendar sync, MCP, timefold, agent-era pure
  logic, activation/guide content, Codeforces link parsing, Mastery Gym evaluation,
  daily selection, streaks, seed validation, Arena validation/scoring/leaderboards,
  code problem rules/seed validation, passport network/task/receipt rules, and Agent
  Arena seed/evaluation/ranking/MCP dispatch rules, Arena Studio run validation/output
  comparison, 12-problem code archive rules, Agent Arena Code Division rules/points/
  receipts, and analytics privacy/validation helpers (939 tests).
- CI runs lint, tests, production build, and 127 Playwright E2E tests against a
  migrated/seeded Postgres service plus a mock Resend endpoint. The E2E job builds
  `judge-worker/sandbox` and runs the Docker judge worker for real C++/Python/JS
  verdicts.

## Tradeoffs

- **Serverless + cron instead of a long-running worker:** cheap and simple, but
  coarse scheduling granularity and no long-lived in-process circuit state.
- **Link out for contests and judging:** avoids becoming a judge and keeps costs near zero.
- **Postgres for identity and alerts:** adds operational surface, but enables sync,
  deduplication, streaks, and leaderboards.
- **Official/public APIs over scraping:** safer legally, but source availability varies.
