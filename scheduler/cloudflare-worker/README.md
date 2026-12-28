> **Temporary low-compute mode:** Do not deploy a duplicate scheduler. The
> checked-in worker trigger list is empty. Legacy deployed workers using the
> original User-Agent are rejected by the app's authenticated cron admission
> before accessing Postgres. Restore the original trigger list and deploy
> explicitly only after restoring the full scheduler.

# ContestRadar scheduler (Cloudflare Worker)

GitHub Actions `schedule` is a best-effort fallback and can be delayed for hours, which is
too slow for time-sensitive contest reminders. This tiny Cloudflare Worker calls the
protected cron endpoints on a reliable five-minute schedule:

- `/api/alerts/cron` every 5 minutes
- `/api/cron/refresh-contests` every 15 minutes
- `/api/cron/calendar-sync` every 15 minutes
- `/api/ratings/refresh` every 6 hours
- `/api/alerts/digest` Mondays at 04:00 UTC

Every endpoint is idempotent, so Vercel Cron (weekly digest + daily refresh/ratings/calendar
sync fallback in `vercel.json`) and GitHub Actions schedules can stay enabled as fallbacks.

## Deploy (full scheduler only)

You need a free Cloudflare account.

```bash
cd scheduler/cloudflare-worker
npx wrangler login
npx wrangler secret put CRON_SECRET   # paste the same CRON_SECRET used by Vercel
npx wrangler deploy
```

`SITE_URL` defaults to `https://contestradar.vercel.app` in `wrangler.toml`; change it if
you run another production domain. After deployment, open Cloudflare Dashboard → Workers &
Pages → `contestradar-scheduler` → Settings → Trigger Events to confirm the `*/5 * * * *`
cron trigger is visible.

Local checks:

```bash
npx vitest run scheduler/cloudflare-worker/src/index.test.ts
```
