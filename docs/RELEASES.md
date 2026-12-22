# Release and Migration Runbook

Production migrations are an **explicit manual pre-deploy step**. Vercel builds do not
run migrations, and `.github/workflows/migrate-production.yml` never runs on push or a
schedule. `scripts/migrate.mjs` applies every `db/*.sql` file in filename order, records
each successful file in `schema_migrations`, and wraps each file in its own transaction,
so reruns are safe and skip already-applied files.

## One-time setup

1. In GitHub → **Settings → Environments**, create an environment named `production`.
   Add required reviewers and restrict deployment branches to `main`. Every migration
   run then waits for approval before it can read the secret.
2. Add the production Postgres connection string as an environment secret named
   `PROD_DATABASE_URL` on the `production` environment (or as a repository secret if
   your setup keeps shared secrets there). Use the direct, non-pooled URL; the workflow
   sets `DATABASE_SSL=require`.
3. No other workflow permissions are needed: the job runs with `contents: read` and
   never prints the connection string. Preview and Development environments must use a
   separate database or Neon branch, never production.

## Applying a release

1. **Back up first.** In Neon, create a branch from the production branch (or confirm
   point-in-time restore is available); on any other Postgres, take a `pg_dump` or
   snapshot. Keep it until smoke tests pass.
2. **Run migrations before the deploy that depends on them.** Go to
   **Actions → Migrate production database → Run workflow** and select the
   branch/commit being released, then approve the `production` environment gate. The
   job runs `npm ci` and `npm run db:migrate` with `DATABASE_SSL: require`; the log
   lists `applied` or `skip` per file. For an additive release it is also fine to
   dispatch against `main` immediately after merge.
3. **Deploy** by merging or promoting the release to Vercel as usual. Recommended
   order: migration first, then the Vercel deployment. If Vercel already deployed from
   the merge, dispatch the workflow immediately. Migrations are additive, so a short
   window without the new tables makes new features fail closed rather than corrupting
   data — but do not leave the migration unapplied.
4. Avoid concurrent schema changes; the workflow uses a non-cancelling `concurrency`
   group, and the migration runner is idempotent. Never edit `schema_migrations` by
   hand or run migrations from the Vercel build. If production was changed
   out-of-band, run the workflow and let the idempotent migrations reconcile state.

## Verify after a migration

Connect read-only with `psql "$PROD_DATABASE_URL"` or the provider's SQL console.

Check migration history (latest entries should include `...auth-hardening.sql` and
`...agent-era-2030.sql`):

```sql
SELECT filename, applied_at
FROM schema_migrations
ORDER BY filename;
```

Spot-check key tables and columns (every boolean should be `true`; the column query
should return three rows):

```sql
SELECT
  to_regclass('public.pending_password_signups') IS NOT NULL AS pending_password_signups,
  to_regclass('public.password_reset_tokens') IS NOT NULL AS password_reset_tokens,
  to_regclass('public.agent_profiles') IS NOT NULL AS agent_profiles,
  to_regclass('public.integrity_attestations') IS NOT NULL AS integrity_attestations,
  to_regclass('public.agent_mandates') IS NOT NULL AS agent_mandates,
  to_regclass('public.contest_registrations') IS NOT NULL AS contest_registrations,
  to_regclass('public.passport_shares') IS NOT NULL AS passport_shares,
  to_regclass('public.verifiable_credentials') IS NOT NULL AS verifiable_credentials,
  to_regclass('public.passport_verification_requests') IS NOT NULL AS passport_verification_requests,
  to_regclass('public.agent_arena_agents') IS NOT NULL AS agent_arena_agents,
  to_regclass('public.agent_arena_tasks') IS NOT NULL AS agent_arena_tasks,
  to_regclass('public.agent_arena_attempts') IS NOT NULL AS agent_arena_attempts,
  to_regclass('public.arena_code_runs') IS NOT NULL AS arena_code_runs,
  to_regclass('public.analytics_events') IS NOT NULL AS analytics_events,
  to_regclass('public.judge_worker_heartbeats') IS NOT NULL AS judge_worker_heartbeats,
  to_regclass('public.agent_arena_code_submissions') IS NOT NULL AS agent_arena_code_submissions;

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'users'
  AND column_name IN ('password_hash', 'google_sub', 'email_verified_at')
ORDER BY column_name;
```

Check RLS and revoked API-role grants:

```sql
-- Every public table should report relrowsecurity = true.
SELECT c.relname, c.relrowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;

-- Expect no rows when the hosted Postgres has Supabase-style API roles.
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated')
ORDER BY grantee, table_name, privilege_type;
```

The app connects as the owning/privileged role, which bypasses RLS by design; RLS plus
revoked `anon`/`authenticated` grants is the default-deny posture for hosted Postgres
(see `docs/audit-2026-12-21.md`).

Smoke-test the deployed app:

- `curl -fsS https://contestradar.vercel.app/api/health` returns `ok`.
- Sign in, sign out, and create an account or sign in with a magic link.
- Open the agent-era routes while signed in: `/agent`, `/autopilot`, `/curriculum`,
  `/registrations`, `/integrity`, `/copilot`, and `/profile`.
- Open the Verified Skill Passport Network at `/verify`, publish a credential from
  `/profile#published-credentials`, and check its `/verify/<id>` page and SVG badge.
- Open `/agent-arena`, create a test arena agent, confirm the token is shown once,
  submit a task answer, and check the division leaderboard and agent receipt; verify the Code
  Division section loads `/api/agent-arena/code/tasks` and the code leaderboard.
- Open `/arena/problems`, browse the 12-problem archive, and verify a live code contest
  opens Arena Studio with editor, sample/custom Run, submission history, and Agent Bridge.
- Open `/admin/analytics` with the moderation token and confirm visitors/funnel load; check
  `GET /api/arena/judge-status` for worker heartbeats (`workersOnline`) after deploying the VPS worker.
- Optional public checks: `/.well-known/agent-card.json` and
  `/api/contests/snapshot/key`.

## If something goes wrong

- Vercel rollback restores the previous deployment; it does **not** roll back the
  database. Because migrations are additive, the previous deployment can generally run
  against the newer schema.
- For a bad schema change, restore the Neon branch/snapshot from step 1 (or use
  point-in-time restore) and redeploy the matching app version. Do not delete
  `schema_migrations` rows to force a rerun; fix the schema with a new, later-sorted
  migration file.
