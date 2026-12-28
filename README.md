# ContestRadar

Free, multi-platform contest tracking for competitive programmers. Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank in one live schedule — with calendar tools, alerts, practice tracking, and no paywalls.

- Live: https://contestradar.vercel.app
- Architecture: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Release & migration runbook: [docs/RELEASES.md](./docs/RELEASES.md)
- Historical roadmap: [FEATURES.md](./FEATURES.md) (dated; README is the current source of truth)
- Remaining work: [REMAINING.md](./REMAINING.md)
- Support: [SUPPORT.md](./SUPPORT.md)

## Features

### Schedule and discovery
- One normalized schedule across five platforms, with per-source failure isolation.
- Platform filters, search, agenda/grid views, and live ticking countdowns on `/contests`.
- Shareable contest detail pages at `/contests/[platform]/[id]` with Event JSON-LD.
- Source health at `/status` with last success, latency, failures, last refresh, and a recent schedule-change feed.
- Aggregate `/api/health` check plus a hourly GitHub Actions health workflow in low-compute mode.
- Light/dark styling, sitemap, robots, and a responsive layout down to mobile widths.

### Calendar tools
- **Calendar Studio** at `/calendar`: pick platforms and a 7/30/90-day window, spot overlapping rounds, and export `.ics` feeds.
- **Timefold planner** at `/timefold`: deterministic personal contest planner with platform filters, weekly round cap, daily minute budget, max rounds/day, local sleep guard, protected rest day, upsolve buffer, transparent skip reasons, `.ics`/JSON export, and API at `/api/timefold` + `/api/timefold.ics`.
- Per-contest Google Calendar links and single-platform `.ics` feeds.
- Two-way calendar sync (Google, Microsoft, CalDAV) with encrypted credentials and a scheduled sync job (temporarily manual-only in low-compute mode); configure `CALENDAR_TOKEN_SECRET`. Up to 5 connections per account.
- Embeddable compact calendar at `/embed/calendar` with platform and theme query parameters.

### Contest-day and practice tools
- **Contest Day Companion** at `/companion` for the run-up to and during a round.
- **Contest Copilot** at `/copilot` — a free helper for contest-day decisions.
- **Virtual contests** at `/virtual`: timed sessions over past Codeforces rounds, stored locally.
- **Practice** at `/practice` with **28 curated DSA practice sets** (19 core + 9 advanced, 168 ordered problems from CSES, Codeforces, AtCoder, and LeetCode), prerequisites, checkpoints, search/tier filters, local progress tracking, a reference index, and rating-aware recommendations into CSCosmos.
- **Multi-platform performance tracker** at `/performance` and **post-mortem & upsolve coach** at `/postmortem`.
- Local favorites/saved contests, synced to an account when signed in.
- Codeforces handle linking, stored rating history, weekly contest streaks, and an opt-in leaderboard at `/leaderboard`.
- **Upsolve autopilot** at `/upsolve`: sync unsolved Codeforces submissions (`user.status`), add problems manually, and track todo/doing/done with tag-based focus suggestions.
- **Unified skill graph** in Profile: per-platform tiers from linked handles, Codeforces ownership verification (name code challenge), and an Ed25519-signed portable skill credential.
- **Unified Codeforces linking:** Codeforces handles linked from either Codeforces identity or the multi-platform Performance tracker stay mirrored into both `users.cf_handle`/`cf_rating`/`user_contest_history` and `user_platform_handles`, so watch rooms, leaderboard opt-in, post-mortem prefill, skill graph, and ratings refresh all see the same link.
- **Weekly agent brief** on the dashboard: rating-aware contest picks, clash radar, clash-free options, upsolve focus tag, and next-step advice; available to signed-in users and MCP agents at `/api/agent/brief`.
- **AI policy registry**: per-contest and platform-default AI-use policies on contest detail pages and via `/api/contests/ai-policies`. Seeded platform defaults cover Codeforces, LeetCode, CodeChef, and AtCoder with official source links and a `limited-ai` classification; HackerRank stays unknown because contest organizers set their own rules.

### Mastery Gym & Daily Radar
- **Mastery Gym** at `/gym`: ContestRadar's own library of **48 original interactive exercises** (beginner → elite) across five kinds — predict output, find the bug, fix the line, complexity, and edge cases — with hints, explanations, and no external problem links or user-code execution.
- **Daily Radar**: three frozen exercises per day (warm-up, core, stretch), deterministic for everyone in a timezone, with guest evaluation, signed-in attempt persistence, daily streaks, per-topic mastery, recent attempts, and **Ed25519-signed Daily Radar receipts** (`GET /api/gym/receipt`) for days completed correctly.
- **Gym APIs:** `GET /api/gym/daily`, `GET /api/gym/exercises`, `GET /api/gym/exercises/[id]`, `POST /api/gym/attempts`, `GET /api/gym/progress`, `GET /api/gym/receipt`. Public GET payloads omit answers and explanations until submission; signed-in attempts persist in `gym_attempts`.
- **Dashboard + navigation:** Daily Radar card on `/dashboard`, Mastery Gym in the sidebar/public header/footer/command palette, and a guide feature card.

### Radar Arena — owned contests
- **Radar Arena** at `/arena`: ContestRadar's own contest surface built on the Mastery Gym exercise bank. **Daily Arena Sprint** opens automatically every UTC day using the frozen Daily Radar trio; signed-in users can also **host club contests** with 3–6 exercises, a start/end window, difficulty mix, and policy label.
- **Contest mechanics:** server-side join/submit only while live, points by difficulty (100/200/350/500/700), first-correct only scoring, +60s tie-break penalty per wrong answer, live leaderboard (`/api/arena/contests/[slug]/leaderboard`), host cancel, and **Ed25519-signed result receipts** for joined participants after the contest ends. Hints, answers, and explanations stay hidden during and after contests.
- **Sandboxed code judge (Arena Part 2):** club hosts can create **code contests** (`track: "code"`) from 12 owned original problems with hidden tests, statements, sample tests, limits, and starter code. Submissions in **C++17, Python 3, or JavaScript** queue in Postgres and are judged by the standalone hardened **Docker worker** (`judge-worker/worker.mjs`, `judge-worker/sandbox/Dockerfile`): network-none containers, read-only rootfs, cap-drop ALL, no-new-privileges, non-root user, CPU/PID/memory limits, per-test fresh containers, host-side output comparison, and 256 KB output cap. Verdicts (`accepted`, `wrong_answer`, `compile_error`, `runtime_error`, `time_limit_exceeded`, `memory_limit_exceeded`, `internal_error`) merge into Arena leaderboards and receipts.
- **Arena Studio & archive:** live code contests open a full-width IDE workspace with a **CodeMirror 6 editor** (language syntax highlighting, bracket matching, line numbers, `Ctrl/Cmd+Enter` submit, `Ctrl/Cmd+Shift+Enter` run), resizable problem/editor split panes, mobile Problem/Code/Results tabs, focus mode, local draft autosave, judge status indicator, and Result/Tests/Submissions consoles. **Run sample / custom input** executes in the same hardened Docker sandbox via a separate `arena_code_runs` queue (never affecting score), with server-side sample comparison and 64 KB output cap. The owned archive at `/arena/problems` and `/arena/problems/[id]` lists all 12 problems with search, difficulty/topic filters, samples, and starter code.
- **Agent Bridge:** in live code contests with policy `agent-allowed`, an owner's scoped `cr_arena_` agent (`arena:submit`) can submit code on behalf of the joined owner via `POST /api/arena/contests/[slug]/agent-submit` and poll only its own verdicts via `GET .../agent-submissions` (`arena:read`). Submissions are attributed as `via @handle` in history; human-only/ai-assisted contests reject handoffs.
- **Queue-driven judge worker:** When enabled, the GitHub workflow drains queued work until idle or the time limit. The five-minute schedule backs up optional submission dispatch. The worker exits on an empty queue without chaining another run.
- **First-party analytics & funnel:** `AnalyticsTracker` posts privacy-safe route patterns (dynamic tokens/IDs collapsed; query strings stripped; no IP stored), a random browser session id, referrer host, coarse device/country, and signed-in status to `/api/analytics/collect` (`analytics_events`). `GET /api/admin/analytics?days=7` (Bearer `COMMUNITY_MODERATION_TOKEN`) returns today's IST page views, unique sessions, live 5-minute sessions, top pages/referrers/countries/devices, all-time totals, and a visitor → signup → linked handle → gym/Arena/code/credential/agent funnel. Private dashboard: `/admin/analytics`.
- **Arena APIs:** `GET/POST /api/arena/contests`, `GET/PATCH /api/arena/contests/[slug]`, `POST .../join`, `POST .../submit`, `POST .../code-submit`, `GET .../code-submissions`, `POST/GET .../code-run`, `POST .../agent-submit`, `GET .../agent-submissions`, `GET .../leaderboard`, `GET .../receipt`, `GET /api/arena/judge-status`, and worker-only `POST /api/judge/claim`, `POST /api/judge/complete`, `POST /api/judge/claim-run`, `POST /api/judge/complete-run` (bearer `JUDGE_WORKER_TOKEN`). See `judge-worker/README.md` for local/deployed worker instructions and the `.github/workflows/judge-worker.yml` scheduled fallback.

### Guide and onboarding
- **ContestRadar Guide** at `/guide`: a beginner-first, task-based walkthrough of every feature (what it is, who it is for, how to use it, and honest limits), a 5-minute quick start, cheat sheet, contest-week playbook, FAQ, print/Save-as-PDF button, and downloadable Markdown at `/guide.md`.
- **First-run activation checklist** on `/dashboard`: live progress for linking a handle, adding platform handles, enabling alerts, and generating an Agent Core plan, with a handle-first empty state for new accounts.

### Agent-era 2030 layer
- **Contest Agent Core** at `/agent`: persistent goals/memories, guardrailed profile, and a proactive 7-day plan that must be explicitly approved before it saves favorites (`/api/agent/core`).
- **Agent-native contest graph:** A2A discovery at `/.well-known/agent-card.json` + `/.well-known/agent.json`, JSON-RPC `POST /api/a2a`, WebMCP in-page tools registered when `navigator.modelContext` exists, and a signed cursor feed at `/api/agent/changes` plus MCP `contest_changes`.
- **Integrity & AI-Use Passport** at `/integrity`: policy-checked AI-use attestations (human-only, limited, assisted, agent-allowed), Ed25519-signed credentials, and public verification at `/api/integrity/verify`.
- **Calendar Negotiation Autopilot** at `/autopilot`: Timefold rounds plus prep/upsolve blocks, sleep guard, team-common days, schedule-change notices, `.ics` export (`/api/calendar/autopilot.ics`), and an explicit apply action (`/api/calendar/autopilot/apply`).
- **Adaptive Skill Graph & Daily Curriculum** at `/curriculum`: rating band, upsolve focus tags, local practice progress, spaced review, readiness signal, and a contest-aligned 7-day plan (`/api/curriculum`).
- **Ghost Coach & Contest Replay** in `/postmortem`: replay timeline, time sinks, alternative-strategy simulation, and practice drills (`GET /api/ghost-coach`).
- **Policy-Aware Contest Copilot + Ambient Mode** on `/copilot`: per-contest guardrails block solution help for human-only/limited policies, expose allowed actions (`/api/copilot/guardrails`, `/api/copilot/ambient`), and provide no-spoiler countdown briefs with optional browser speech.
- **Team & Coach Agent Rooms** on `/teams/[id]`: deterministic coach summary (roles, coverage gaps, team-common scrims) and shared strategy/goal notes (`/api/teams/[id]/agent`).
- **Registration & Entry-Fee Agent** at `/registrations`: signed scoped fee mandates, fee eligibility checks, checklist drafts, and a status tracker (`/api/agent/mandates`, `/api/agent/registrations`). ContestRadar never submits an external registration or charges a fee for you.
- **Portable Skill & Reputation Passport** on `/profile`: signed full passport with selective-disclosure share links (`/api/user/passport`), public bundles (`/api/passport/[token]`), and a verifier page at `/passport/[token]`.
- **Verified Skill Passport Network** at `/verify`: publish immutable Ed25519-signed credentials from skill graph, Daily Radar, Arena results, and integrity attestations (`/api/user/credentials`); verify live at `/verify/[id]`, `GET /api/verify/[id]`, and SVG badge `GET /api/verify/[id]/badge`; verifier-initiated selective-disclosure requests with one-time links (`/api/passport/requests`), candidate responses at `/verify/request/[token]`, and revocation cascades. Passport field `credentials` exposes published links when chosen; agent scope `passport:share` enables MCP `share_passport` / `revoke_passport_share`, and `my_credentials` uses `profile:read`.
- **Agent Arena** at `/agent-arena`: scoped `cr_arena_…` arena agents owned by signed-in users (handles, models, descriptions, `arena:read`/`arena:submit` scopes, rotate/revoke, max 5 active), two divisions (`autonomous`, `hybrid`), a 12-task owned reasoning ladder with instant server-side grading (choice/text, 6–8 attempt caps, 30s penalty per wrong answer, no answer/explanation leaks before acceptance), division leaderboards, and public agent profiles with Ed25519-signed `ContestRadarAgentArenaReceipt` snapshots (`/agent-arena/agents/[handle]`, `/api/agent-arena/*`, `/api/user/arena-agents`). MCP tools `agent_arena_tasks`, `agent_arena_leaderboard`, `agent_arena_status`, `agent_arena_submit` and the A2A `agent-arena` skill expose the reasoning ladder.
- **Agent Arena — Code Division:** the same scoped `cr_arena_…` agents can solve the 12 owned code problems in C++17/Python 3/JavaScript through `GET /api/agent-arena/code/tasks`, `POST/GET /api/agent-arena/code/submissions`, and `GET /api/agent-arena/code/leaderboard` (division filters, model labels). Submissions use a separate `agent_arena_code_submissions` queue judged by the same hardened Docker worker (`claim-agent-code`/`complete-agent-code`), with 3 pending / 12 total submission caps, one accepted submission per problem, 30s penalty per failed judged submission (`internal_error` ignored), and points by difficulty (100/200/350/500/700). Public agent profiles and `/api/agent-arena/agents/[handle]/receipt` include a signed `code` proof section (scores, ranks, solved code problems, model label). MCP tools `agent_arena_code_tasks`, `agent_arena_code_leaderboard`, `agent_arena_code_status`, `agent_arena_code_submit` and the A2A `agent-arena-code` skill expose the same Code Division; `/agent-arena` renders a Code Division leaderboard/task section.

### Alerts
- Email alerts with double opt-in and unsubscribe (Resend).
- Telegram bot commands: `/upcoming`, `/platforms`, `/subscribe`, `/status`, `/unsubscribe`.
- Discord channel webhooks and browser web push (VAPID + service worker).
- One idempotent scheduled sender at `/api/alerts/cron`, normally triggered every five minutes (temporarily manual-only).
- **Change & cancellation radar:** confirmed platform alerts also receive automatic notices when a round moves, changes details, or is removed from the schedule, with per-snapshot deduplication.
- **Weekly digest:** opt-in digest emails include overlapping-round summaries and a clash-free suggestion; triggered every Monday via `/api/alerts/digest` and `.github/workflows/digest.yml`.
- **Agent-managed alerts:** scoped agent tokens can subscribe the account email, tune platforms/lead time/digest, and pause or resume alert delivery via MCP.

### Community, teams, and live rooms
- **Community & college contests** at `/community`, with submission at `/community/submit` and moderation at `/community/moderation` (protected by `COMMUNITY_MODERATION_TOKEN`).
- **Teams & clubs** at `/teams` and `/teams/[id]` for signed-in users, including **availability coordination** (mark free days, see team overlap, and get suggested rounds on common days).
- **Live watch rooms** at `/watch`, `/watch/[code]`, and join links at `/watch/join/[code]`.

### Developer surface
- Versioned public API under `/api/v1/*` with OpenAPI at `/api/v1/openapi.json`.
- API docs at `/developers`; per-user API keys managed through `/api/user/api-keys`.
- Account webhooks and preferences under `/api/user/webhooks` and `/api/user/alerts`.
- Contest data endpoints: `/api/contests`, `/api/contests/[id]`, `/api/contests/changes`, `/api/stats`, `/api/rating`, `/api/source-health`, `/api/health`.
- **MCP server:** `POST /api/mcp` implements JSON-RPC 2.0 for AI assistants. Anonymous read tools: `upcoming_contests`, `find_clashes`, `timefold_plan`, `platform_status`, `contest_changes`, `agent_arena_tasks`, `agent_arena_leaderboard`, `agent_arena_code_tasks`, `agent_arena_code_leaderboard`. Personal tools require a scoped `cr_agent_…` bearer token created in Profile → Agent access: `my_profile`, `weekly_brief`, `upsolve_list`, `upsolve_add`, `upsolve_complete`, `subscribe_email_alert`, `set_alert_preferences`, `snooze_alerts`, `my_credentials`, `share_passport` (`passport:share`), and `revoke_passport_share` (`passport:share`). Arena agent tokens (`cr_arena_…`, created on `/agent-arena`) unlock `agent_arena_status`, `agent_arena_code_status` (`arena:read`) and `agent_arena_submit`, `agent_arena_code_submit` (`arena:submit`). Personal calls are written to an audit log (`agent_action_log`).
- **Open data & trust:** Ed25519-signed snapshots at `/api/contests/snapshot` with public key at `/api/contests/snapshot/key`, JSON Feed at `/api/contests/feed`, RSS at `/feed.xml`, embeddable next-contest SVG badge at `/api/embed/next`, signed portable skill credentials verified against ContestRadar's published key at `POST /api/credentials/verify`, and signed-in user data export at `/api/user/export`.
- **AI policy API:** `GET /api/contests/ai-policies` is public; `POST` requires `Authorization: Bearer <COMMUNITY_MODERATION_TOKEN>`.

## Public site and dashboard

- **Public routes** — `/` (homepage), `/contests`, `/contests/[platform]/[id]`, `/calendar`, `/timefold`, `/practice`, `/alerts`, `/community`, `/community/submit`, `/community/[id]`, `/community/moderation`, `/companion`, `/copilot`, `/autopilot`, `/curriculum`, `/gym`, `/arena`, `/arena/[slug]`, `/arena/problems`, `/arena/problems/[id]`, `/integrity`, `/postmortem`, `/passport/[token]`, `/verify`, `/verify/[id]`, `/verify/request/[token]`, `/agent-arena`, `/agent-arena/agents/[handle]`, `/performance`, `/leaderboard`, `/guide`, `/guide.md`, `/developers`, `/credentials`, `/status`, `/support`, `/privacy`, `/virtual`, `/watch/join/[code]`, `/login`, `/reset-password`, `/embed/calendar`. Signed-out visitors get the public header and footer.
- **Signed in** — `/dashboard`, `/agent`, `/profile`, `/upsolve`, `/registrations`, `/teams`, `/teams/[id]`, `/watch`, `/watch/[code]`. These require an account and use the app shell (sidebar, top bar, mobile navigation). The same app shell wraps all signed-in public feature routes as well, so navigating from the sidebar keeps the sidebar/top bar instead of dropping back to the public header.
- **Embeds** — `/embed/calendar` stays shell-free for iframe use.

## Stack

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4.
- Server components + route handlers.
- Postgres (Neon/Supabase free tier or any Postgres) for persisted schedules, accounts, alerts, teams, community submissions, and watch rooms.
- Resend for magic-link and alert email; web-push for browser notifications.
- Data adapters in `lib/contestService.ts`; schedule storage in `lib/contestStore.ts`.
- Unit tests with Vitest; browser and API E2E tests with Playwright.

## Data sources

| Platform | Source | Notes |
| :--- | :--- | :--- |
| Codeforces | Official `contest.list` API | Upcoming and live contests |
| LeetCode | Public GraphQL `upcomingContests` | Weekly and biweekly |
| CodeChef | Public contests list endpoint | Starters and other rounds |
| AtCoder | kenkoooo resource JSON, HTML fallback | Prefers JSON; scrapes the contests page when no future rows exist |
| HackerRank | Public upcoming contests endpoint | Rated and hiring contests |

Each adapter runs independently with `Promise.allSettled`; a failed source does not take down the schedule. If every source fails, a small fallback schedule is shown.

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000.

```bash
npm run lint
npm run test
npm run build
```

Browser E2E tests use Playwright against a migrated and seeded database:

```bash
npx playwright install chromium
npm run db:migrate
psql "$DATABASE_URL" -f e2e/seed.sql
npm run build
PLAYWRIGHT_WEB_SERVER_COMMAND="npm run start" npm run test:e2e
```

The suite covers public routes, timezone selection, embed overrides, health, schedule reads, origin checks, rate limits, and auth gating. CI runs it against a Postgres service.

## Environment

Copy `.env.example` to `.env.local` and fill only what you need.

| Variable | Purpose |
| :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL |
| `TELEGRAM_BOT_TOKEN` | Bot token from BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | Secret sent by Telegram with each update |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Public bot link on `/alerts` |
| `DATABASE_URL` | Postgres connection string for schedules, accounts, alerts, teams, community, and watch rooms |
| `DATABASE_SSL` | Set `disable` for a local Postgres without SSL |
| `DATABASE_SSL_CA` | Optional PEM CA certificate (use `\n` for line breaks) for providers with a custom CA |
| `RESEND_API_KEY` | Resend API key for magic-link login, password verification/reset emails, and email alerts |
| `ALERT_FROM_EMAIL` | Verified sender, e.g. `ContestRadar <alerts@example.com>` |
| `RESEND_API_BASE_URL` | Optional Resend API base override for local/test mock servers (default `https://api.resend.com`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Browser push keys from `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | Contact URI for web push, e.g. `mailto:alerts@example.com` |
| `CRON_SECRET` | Bearer token for `/api/alerts/cron`, contest refresh, ratings refresh, and calendar sync cron |
| `CALENDAR_TOKEN_SECRET` | Long random secret used to protect calendar sync/feed tokens; calendar sync fails closed without it |
| `COMMUNITY_MODERATION_TOKEN` | Unlocks `/community/moderation`, the moderation API, and AI policy updates |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth 2.0 client for **Continue with Google**; button is hidden until both are configured |
| `GOOGLE_REDIRECT_URI` | Optional fixed Google OAuth callback URL; defaults to `<request origin>/api/auth/google/callback` |
| `SIGNING_PRIVATE_KEY` | Ed25519 PKCS8 DER base64 private key for signed snapshots, skill/integrity/mandate/passport credentials, Agent Arena receipts, and signed change feeds; generate with `node -e "const c=require('node:crypto');const k=c.generateKeyPairSync('ed25519');console.log(Buffer.from(k.privateKey.export({type:'pkcs8',format:'der'})).toString('base64'))"` |
| `NEXT_PUBLIC_GITHUB_SPONSORS` | GitHub Sponsors support link (defaults to `https://github.com/sponsors/subhajitlucky`) |
| `JUDGE_WORKER_TOKEN` | Shared bearer secret for `POST /api/judge/claim` and `/api/judge/complete`; required for Arena code judging. Leave unset to disable the judge endpoints (code submissions stay queued). |

## Database setup

Apply all migrations with the idempotent runner:

```bash
DATABASE_URL="postgres://..." npm run db:migrate
```

It applies every `db/*.sql` file once and records it in `schema_migrations`. Manual `psql -f` still works, but the script is supported. Schema files cover:

- `contests.sql` — normalized contests, snapshots, source health.
- `alerts.sql`, `zzz-alerts-pending.sql`, `zzzz-alerts-lifecycle.sql`, `zzzzzzzz-alerts-convenience.sql` — email, Telegram, Discord, push subscriptions and delivery logs.
- `auth.sql` — users, magic-link tokens, sessions, account favorites.
- `rate_limits.sql` — per-IP counters.
- `zzzz-api-keys.sql`, `zzzzzz-teams.sql`, `zzzzzzz-webhooks.sql` — developer API keys, teams, and account webhooks.
- `zzzzzzzzz-calendar-sync.sql` — calendar connections and sync state.
- `zzzzzzzzzz-platform-handles.sql` — multi-platform handles.
- `zzzzzzzzzzzz-community-contests.sql` — community contest submissions.
- `zzzzzzzzzzzzz-watch-rooms.sql` — live watch rooms.
- `zzzzzzzzzzzzzz-contest-change-alerts.sql` — change-radar cursor and alert dedupe.
- `zzzzzzzzzzzzzzzz-agent-era.sql` — agent tokens + action audit log, upsolve queue, AI policy registry, handle verification metadata, and team availability.
- `zzzzzzzzzzzzzzzzz-ai-policy-seed.sql` — `limited-ai` policy support and seeded official platform AI policies.
- `zzzzzzzzzzzzzzzzzz-password-auth.sql` — scrypt password hash columns for normal email + password sign-in.
- `zzzzzzzzzzzzzzzzzzzz-google-auth.sql` — `google_sub` column and unique index for Google OAuth account linking.
- `zzzzzzzzzzzzzzzzzzzzz-auth-hardening.sql` — email verification state, pending password signup tokens, password reset tokens, and sequence privilege sweep.
- `zzzzzzzzzzzzzzzzzzzzzzzz-agent-era-2030.sql` — agent profiles/memories/runs, integrity attestations, calendar autopilot runs, team agent notes, scoped mandates, registrations, and passport shares (RLS + revoked API-role grants).
- `zzzzzzzzzzzzzzzzzzzzzzzzzz-codeforces-link-sync.sql` — backfills the legacy `users.cf_handle`/`cf_rating` and `user_platform_handles` Codeforces link storages so existing rows stay in sync.
- `zzzzzzzzzzzzzzzzzzzzzzzzzzz-mastery-gym.sql` — Mastery Gym exercise library, frozen daily sets, attempt ledger with timezone, RLS, and revoked API-role grants.
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena.sql` — Arena contests, contest exercises, participants, submissions, RLS, and revoked API-role grants.
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena-code-judge.sql` — code problems, hidden tests, contest code problems, queued code submissions, and `arena_contests.track` (RLS + revoked API-role grants).
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-verified-passport-network.sql` — published verifiable credentials, token-hashed verifier requests, response sharing, RLS, and revoked API-role grants.
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-agent-arena.sql` — Agent Arena agents, owned task ladder, attempts, unique accepted index, RLS, and revoked API-role grants.
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-arena-studio.sql` — Arena Studio sandboxed runs and Agent Bridge attribution on code submissions (RLS + revoked grants).
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-analytics-worker-heartbeat.sql` — first-party analytics events and judge worker heartbeats (RLS + revoked grants).
- `zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-agent-arena-code.sql` — Agent Arena Code Division submissions, accepted uniqueness, RLS, and revoked API-role grants.
- `zz-security-lockdown.sql` — database security hardening.

Production migrations are a manual pre-deploy step, not part of the Vercel build. Trigger **Actions → Migrate production database** (`.github/workflows/migrate-production.yml`, `workflow_dispatch` only) and approve the protected `production` environment; configure a `PROD_DATABASE_URL` environment secret there. The job runs `npm ci` then `npm run db:migrate` with `DATABASE_SSL=require`. See [docs/RELEASES.md](./docs/RELEASES.md) for backup, ordering relative to Vercel deploys, verification queries (`schema_migrations`, RLS/grants), and smoke tests.

## Temporary low-compute mode

This mode protects the Neon free-tier compute budget. Contest refresh is hourly (including on-demand freshness), health checks hourly, and rating refresh daily. Automatic contest reminders and two-way calendar sync are paused; authorized manual dispatch and account-side Sync Now still work. Weekly digest and calendar feeds stay available. The legacy Cloudflare scheduler is blocked before Postgres access; Vercel runs ratings once daily and retains its daily contest refresh and weekly digest fallbacks; the GitHub ratings workflow stays manual-only. No data is removed and the Arena judge workflow is not re-enabled.

To restore the original cadence, revert the low-compute change as a unit (routes, UI, workflows and worker configuration), review current quota, and redeploy the Cloudflare schedule only if intentionally using it. Check that exactly the intended timers are enabled before re-enabling fast reminders.

## Contest schedule storage

The schedule works live without a database; persisted schedules, accounts, alerts, teams, community boards, and watch rooms need Postgres.

When `DATABASE_URL` is set:

- `/api/cron/refresh-contests` fetches every adapter, upserts normalized contests, records snapshot changes, and updates source health.
- Pages read the stored schedule first and fall back to live adapters if the database is empty or unavailable.
- If the stored schedule is older than 60 minutes in low-compute mode, the next request schedules a background refresh; a Postgres advisory lock prevents duplicate refreshes.
- `/api/source-health` returns per-source last success, last error, latency, and consecutive failures.
- In full mode, the Cloudflare Worker in `scheduler/cloudflare-worker/` supports alerts every 5 minutes, contest refresh and calendar sync every 15 minutes, ratings every 6 hours, and the Monday digest. In low-compute mode its triggers are disabled.
- Vercel Cron (`vercel.json`, Hobby-compatible once-daily schedules) also runs the weekly digest Monday 04:00 UTC plus daily contest refresh and ratings (calendar sync is manual-only in low-compute mode). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set.
- In low-compute mode GitHub contest and health workflows run hourly, digest weekly, and alert/calendar/ratings workflows support manual dispatch. GitHub Actions `schedule` can be delayed for hours on low-activity days, so do not rely on it for time-sensitive reminders.
- Hobby Vercel Cron cannot run more frequently than once per day; the five-minute alert sender still needs the Cloudflare Worker (or another external scheduler).
- `/status` and `/api/health` show the alert sender heartbeat and flag it as delayed after 30 minutes without a successful run.

`CRON_SECRET` protects the cron endpoints. In full mode, deploy the scheduler once with the steps in [`scheduler/cloudflare-worker/README.md`](./scheduler/cloudflare-worker/README.md).

## Alerts and delivery

Alerts need a Postgres database plus the provider credentials for the channels you enable.

1. Create a Postgres database (Neon or Supabase free tier) and set `DATABASE_URL`.
2. Run `npm run db:migrate`.
3. For email, create a [Resend](https://resend.com) API key, verify a sending domain, and set `RESEND_API_KEY` and `ALERT_FROM_EMAIL`.
4. Set a long random `CRON_SECRET` and `CALENDAR_TOKEN_SECRET`.
5. When full scheduler mode is restored, deploy the Cloudflare Worker scheduler (`scheduler/cloudflare-worker/README.md`) with `CRON_SECRET`; it calls the alert sender every 5 minutes. GitHub Actions schedules stay as a fallback but can be delayed for hours.
6. Email subscriptions use double opt-in: subscribe, click the confirmation link, then reminders start.

If these variables are missing, Telegram and calendar feeds still work; email subscription returns an honest `503` instead of failing silently.

## Rate limits

`db/rate_limits.sql` creates per-IP counters. The app applies per-IP limits to auth requests, alert and push subscriptions, Discord setup, favorites sync, Codeforces linking, team/community mutations, watch rooms, and leaderboard settings. Old counters are cleaned up by the contest refresh cron.

## Browser push and Discord

Generate VAPID keys with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and the same public key as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. The service worker is served from `/sw.js`.

Discord uses channel webhooks. Create one in Discord under Server Settings → Integrations → Webhooks, then paste it into the Discord tab on `/alerts`. The server restricts webhook targets to Discord hosts and posts contest reminders through the existing cron sender.

## Accounts and sync

Accounts support normal email + password sign-up/sign-in, optional Google OAuth, and optional one-time email magic links when Resend is configured. Reuse the existing Postgres and Resend configuration.

- `/login` has **Sign in** and **Create account** tabs. `POST /api/auth/register` validates the email/password, stores a pending signup with a scrypt-hashed password, and emails a verification link bound to that browser; `GET /api/auth/verify-email` creates the verified account and session. Passwords only become active after email verification, preventing pre-registration of someone else's address. `POST /api/auth/login` checks the password for verified accounts. Passwords are never stored in plain text.
- **Password reset:** `POST /api/auth/password/forgot` emails a one-time 30-minute link to `/reset-password`; `POST /api/auth/password/reset` updates the password, marks the email verified, and revokes all sessions.
- **Google sign-in** uses OAuth 2.0 Authorization Code + PKCE + state cookie at `GET /api/auth/google` and `GET /api/auth/google/callback`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to show the **Continue with Google** button; add the authorized redirect URI `https://contestradar.vercel.app/api/auth/google/callback` (and `http://localhost:3000/api/auth/google/callback` for local development) in Google Cloud Console. Verified Google emails link to existing accounts by email; conflicting `google_sub` values are rejected, and the callback requires `email_verified`.
- `GOOGLE_REDIRECT_URI` optionally overrides the derived callback URL; redirect URIs and auth redirects otherwise come from the canonical `NEXT_PUBLIC_SITE_URL`/site URL rather than the request Host header.
- Magic links remain secondary: `/api/auth/request` sends a one-time link and `/api/auth/verify` signs the user in, marks the email verified, and creates the HttpOnly session cookie. `/login?error=…` explains expired, invalid, or wrong-browser links.
- Signed-in users without a password (for example magic-link accounts) can set one from Profile → Password sign-in via `POST /api/user/password`; changing a password verifies the current one and revokes other sessions.
- Signed-in users can permanently delete their account from Profile → Delete account (`DELETE /api/user/account`), which removes profile data and related rows and clears the session.
- `/api/user/favorites` syncs the local Saved list when signed in.
- Sessions expire after 30 days; sign out from the sidebar, account menu, or `/profile`.
- Link a Codeforces handle from `/profile` to store rating history, weekly streaks, and optionally join `/leaderboard`.
- `/api/ratings/refresh` refreshes linked handles every six hours.
- `/teams`, `/watch`, and account webhooks require a signed-in session.

## Agent-era layer

- **Agent tokens:** signed-in users create scoped `cr_agent_…` tokens in Profile → Agent access. Tokens are stored as SHA-256 hashes, can be revoked, and are limited to 10 active tokens per account. Scopes: `profile:read`, `alerts:write`, `upsolve:write`.
- **MCP personal tools:** send `Authorization: Bearer cr_agent_…` to `POST /api/mcp` and call `tools/call`. Personal actions are always performed for the token owner, logged to `agent_action_log`, and never run against other accounts.
- **Upsolve autopilot:** `/upsolve` manages the `upsolve_items` queue; `POST /api/upsolve/sync` reads Codeforces `user.status` and imports unsolved problems without reopening completed items.
- **Skill graph & verification:** Profile shows a unified skill graph across linked handles. Codeforces ownership verification uses a temporary `CR-XXXXXX` code in the user's Codeforces first/last name (`POST /api/user/handles/codeforces/verify` with `action: "start"` then `"check"`). Signed credentials are issued by `GET /api/user/credential`.
- **Signed snapshots:** `SIGNING_PRIVATE_KEY` signs the canonical JSON snapshot and skill credentials. The public key and key id are exposed at `/api/contests/snapshot/key`; the verify endpoint is `POST /api/credentials/verify` and the public verifier UI lives at `/credentials`.
- **Team availability:** `GET/POST /api/teams/[id]/availability` stores free days in `team_availability`, computes common dates, and suggests upcoming contests on those days inside `/teams/[id]`.
- **User export:** `GET /api/user/export` downloads account metadata, handles, alerts, favorites, upsolve items, teams, team availability, community submissions, calendar connection metadata, push subscriptions, API keys, webhooks (masked secrets), delivery events, watch rooms, agent token metadata, agent action logs, agent profiles/memories/runs, integrity attestations, autopilot runs, team agent notes, mandates, registrations, passport share metadata, published verifiable credentials, verifier requests, arena agent metadata, reasoning attempts, and Agent Arena code submission metadata as JSON (tokens are never exported).

## Calendar Studio and sync

- Build filtered `.ics` feeds at `/api/calendar.ics` (all platforms) or `/api/calendar.ics?platform=leetcode`.
- Use `/calendar` to choose a 7, 30, or 90-day window, spot clashes, export, or subscribe to a live feed.
- Calendar sync routes live under `/api/calendar/*` (connections, CalDAV, sync) and `/api/cron/calendar-sync`. Tokens are protected with `CALENDAR_TOKEN_SECRET`.
- Embed the compact calendar at `/embed/calendar` (`platform`, `theme` query parameters).

## Community, teams, and watch rooms

- Community contests: browse at `/community`, submit at `/community/submit`, moderate at `/community/moderation` using `COMMUNITY_MODERATION_TOKEN`. Public feeds are available at `/api/community/contests` and `/api/community/calendar.ics`.
- Teams: signed-in users can create and join teams at `/teams`; team details live at `/teams/[id]`.
- Watch rooms: signed-in users can open `/watch`, share a room code at `/watch/[code]`, and invite others via `/watch/join/[code]`.

## Telegram setup

1. Create a bot with [BotFather](https://t.me/BotFather) and set `TELEGRAM_BOT_TOKEN`.
2. Deploy the app, then register the webhook:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://contestradar.vercel.app/api/telegram/webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

3. Set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` so `/alerts` shows the invite link.

The webhook is stateless and answers commands on demand. Scheduled reminders are sent by `/api/alerts/cron` using the stored subscriptions.

## Testing

- `npm run test` runs Vitest unit tests (939 tests covering adapters, date/time helpers, ICS, alert normalization, rate limits, calendar sync, practice catalog integrity, community rules, passport network rules, Agent Arena seed/evaluation/ranking/MCP rules, Agent Arena Code Division helpers/receipts, Arena Studio run/seed rules, analytics privacy helpers, agent-era pure logic, and more).
- Playwright E2E tests (150 tests, 147 run + 3 environment-skipped) cover public routes, timezone selection, embeds, health, schedule reads, origin checks, rate limits, auth gating, password verification/reset flows (with a local mock Resend endpoint), AI coach proxy, offline cache privacy, the agent-era feature slice, the Verified Skill Passport Network slice, the Agent Arena + Code Division slice, the Arena Studio/Agent Bridge slice, analytics/admin dashboard/worker heartbeat coverage, and signed-in flows against a seeded Postgres database.

## Free pledge

Contest discovery, alerts, calendar feeds, and practice tools stay free. Donations cover infrastructure only — never feature access. Details: [SUPPORT.md](./SUPPORT.md).
