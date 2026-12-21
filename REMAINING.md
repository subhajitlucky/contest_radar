# Contest Radar — What Remains

Status snapshot (2026-12-21): **production-ready core — audit hardening applied**. The public site, private
dashboard, alerts, DB-first schedule, health checks, rate limits, migrations,
timezone selection, and browser E2E suite are shipped. Remaining work is mostly
external credentials and optional depth; historical notes are retained below.

## Current open items (2026-12-21)

- **Blocked:** password signup verification, password reset, magic-link login, and
  email alerts need `RESEND_API_KEY` and `ALERT_FROM_EMAIL`.
- **Blocked:** Telegram, Discord, and push delivery need provider credentials.
- **Open (operations):** configure the protected GitHub `production` environment and
  `PROD_DATABASE_URL` secret so future production migrations can run via the manual
  workflow ([docs/RELEASES.md](./docs/RELEASES.md)). The auth-hardening and
  agent-era-2030 migrations were applied to production manually on 2026-12-21.
- **Open:** isolate Preview/Development with Neon branches or a separate database.
- **Done (2026-12-21):** manual production migration workflow and release runbook
  (`.github/workflows/migrate-production.yml`, [docs/RELEASES.md](./docs/RELEASES.md));
  migrations remain an explicit pre-deploy step outside the Vercel build.
- **Done (2026-12-21):** production auth-hardening and agent-era-2030 migrations
  applied; all 11 new/updated tables have RLS enabled with no `anon`/`authenticated`
  table grants, and the production deployment smoke tests passed.
- **Done (2026-12-16):** nonce-based strict CSP via `proxy.ts`; `unsafe-inline` removed
  from `script-src`; `frame-ancestors` scoped to `/embed/*` (see `docs/audit-2026-12-16.md`).
- **Done (2026-12-21):** audit fixes shipped — verified-email password signup +
  password reset, handle-verification reset on handle change, trusted-key credential
  verification, same-origin AI coach proxy, safe outbound fetch for webhooks/CalDAV,
  scheduled calendar sync, PWA cache privacy, cursor/queue-safe scheduled delivery,
  calendar connection cap, complete export + self-serve account deletion, and
  full-rate-limit/RLS sequence hardening (see `docs/audit-2026-12-21.md`).
- **Done (2026-12-21):** agent-era 2030 feature layer — Contest Agent Core with
  persistent memory and approved plans, A2A/WebMCP/signed change graph, Integrity &
  AI-Use Passport, Calendar Negotiation Autopilot, adaptive daily curriculum, Ghost
  Coach replay, policy-aware Copilot guardrails + ambient mode, team/coach agent rooms,
  scoped fee mandates + registration drafts (no fake payments/submissions), and
  selective-disclosure portable passport shares. New migration
  `zzzzzzzzzzzzzzzzzzzzzzzz-agent-era-2030.sql` enables RLS and revokes API-role grants.
- **Done (2026-12-21):** dashboard first-run activation checklist, ContestRadar
  Guide at `/guide` with printable/downloadable Markdown (`/guide.md`), and unified
  Codeforces handle storage (performance tracker ↔ legacy account columns/history)
  with backfill migration `...-codeforces-link-sync.sql` applied to production.
- **Done (2026-12-21):** Mastery Gym + Daily Radar (48 original exercises, frozen
  daily sets, guest/signed-in attempts, streaks/topic mastery, signed receipts) with
  migration `...-mastery-gym.sql`; first owned-content pillar before Radar Arena.
- **Done (2026-12-21):** Radar Arena Part 1 (Daily Arena Sprint, club-hosted
  contests, server-side scoring, leaderboards, host cancel, signed result receipts)
  with migration `...-arena.sql`; built on the owned Mastery Gym exercise bank.
- **Done (2026-12-21):** Radar Arena Part 2 — owned code problem bank (6 problems
  with hidden tests), code contests, queued submissions, hardened Docker judge worker
  (`judge-worker/`), verdicts (C++17/Python/JS), merged code leaderboards/receipts,
  and migration `...-arena-code-judge.sql`. Production code judging uses
  `JUDGE_WORKER_TOKEN`; real-time verdicts need an always-on Docker worker host, with
  `.github/workflows/judge-worker.yml` as a scheduled fallback.
- **Open (external integrations):** actual contest-platform registration submission,
  agentic payment capture (AP2/ACP/x402), push notifications from proactive agent
  plans, and real WebMCP browser coverage beyond progressive enhancement.
- **Open:** dynamic OG images, performance budget, and legal/API-terms attribution review.
- **Open:** Chrome Web Store publication for the extension.

## Shipped

- Multi-platform adapters: Codeforces, LeetCode, CodeChef, AtCoder, HackerRank.
- Platform filters, search, agenda/grid views, and live counts.
- Detail drawer and shareable `/contests/[platform]/[id]` pages.
- Live countdowns, per-contest calendar links, and per-platform `.ics` feeds.
- Email alerts with double opt-in, Telegram subscriptions, cron sender, delivery deduplication.
- Local favorites and a Saved filter.
- Developer API docs and extension scaffold (publication pending).
- App-shell UX redesign with light/dark themes and IST normalization.
- Telegram and Discord alerts.
- Browser push subscriptions with a service worker and cron delivery.
- Passwordless email accounts, HttpOnly sessions, and favorites sync at `/login` and `/profile`.
- Account-linked alert subscriptions for email, Discord, and push.
- Codeforces handle linking, stored rating history, and six-hour rating refresh cron.
- Weekly contest streaks and an opt-in rating/streak leaderboard at `/leaderboard`.
- Codeforces rating profile at `/profile` with rating chart and recent results.
- Post-contest results/standings links.
- Rating-based practice recommendations into CSCosmos.

## Feature backlog

| ID | Feature | Priority | Depends on | Notes |
| :--- | :--- | :--- | :--- | :--- |

## Platform improvements

- **Tests:** [x] 906 unit tests across adapters, date/time helpers, ICS, alerts, rate
  limits, circuit breaking, auth, calendar sync, webhooks, MCP, the practice-set
  catalog, agent-era pure logic, activation/guide content, Codeforces linking,
  Mastery Gym evaluation/selection/seed validation, Arena validation/scoring, and code
  problem rules/seed validation; [x] 127 Playwright browser/API E2E tests in CI
  (including mock-email verification/reset, AI proxy, practice progress, private-cache
  checks, the agent-era feature slice, activation onboarding, guide, Codeforces link
  sync, Mastery Gym/Daily Radar, Arena contest flows, and the Docker-sandboxed code
  judge worker with C++/Python/JS verdicts).
- **Reliability:** [x] source health, retry/backoff, circuit breaker, last-known
  snapshots, self-healing stale refreshes, advisory lock, and retention cleanup.
- **SEO:** [x] JSON-LD and sitemap; [ ] dynamic OG images.
- **Observability:** [x] `/api/health`, `/status`, and a 30-minute health workflow;
  external error monitoring remains optional.
- **Accessibility:** [x] WCAG 2.2 AA audit with 0 axe violations on public and
  signed-in pages, including drawer and timezone controls.
- **Performance:** [ ] Lighthouse budget and route-level bundle review.
- **PWA/offline:** [x] manifest, offline last-known schedule, install prompts, and private-cache protection.
- **Legal/attribution:** [ ] review every platform's API terms and publish
  attribution/privacy copy.

## Critical path

1. Configure the protected `production` GitHub environment + `PROD_DATABASE_URL`
   secret for future manual migration runs ([docs/RELEASES.md](./docs/RELEASES.md)).
2. Add `RESEND_API_KEY` and `ALERT_FROM_EMAIL`, redeploy, and verify magic-link login.
3. Add Telegram, Discord, and VAPID credentials if those channels are launching.
4. Create a Neon preview branch and point the Preview environment at it.
5. **Extension publish** (F20) needs icons, store assets, privacy copy, and a Chrome
   Web Store account.

## Next batch

Finish the credential-backed paths, isolate preview data, then publish the extension.
After that, focus on dynamic OG images, a performance budget, and offline support rather
than adding surface area.
