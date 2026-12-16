# ContestRadar — Cybersecurity Audit (2026-12-16)

**Target:** `/home/subhajit/project/contest_radar` · **Commit:** `2c889b6` (`fix(security): harden CSP, alerts, and push endpoints`)
**Mode:** active security review (read-only; no application code changed; report only)
**Skills applied:** `security-best-practices` (Next.js 16 / TypeScript server spec, vanilla JS frontend spec, React frontend spec), `rls-doctor` (offline + disposable Postgres check), `review-verification-protocol`.

---

## Executive summary

The recent security hardening is present and effective at the baseline: nonce-based strict CSP (no `unsafe-inline`), scoped `frame-ancestors`, RLS/revokes migration, verified DB TLS, required Telegram webhook secret with timing-safe comparisons, timing-safe cron auth, POST-only confirm/unsubscribe forms, per-IP rate limits, DNS-validated push endpoints, sanitized learning/favorites, and generic public errors. `npm audit` is clean and the full unit suite passes.

No Critical or High vulnerability was found in the current code. Three **Medium** issues and several Low/Info items remain:

1. **Host-header-derived absolute URLs** in magic-link/email generation and redirects if `NEXT_PUBLIC_SITE_URL` is unset or a proxy forwards an attacker `Host`.
2. **Unauthenticated `/api/alerts/subscribe` can reset a victim's confirmed alert flag and send repeated confirmation emails** (per-IP limit only, no per-email throttle; preference disruption / mail bombing).
3. **Push SSRF check still has a DNS-rebinding TOCTOU window** between subscription/send-time validation and `web-push`'s own resolution.

| ID | Sev | Finding | Rule IDs |
|---|---|---|---|
| CR-SEC-01 | Medium (conditional) | Host-derived URLs for magic links/confirm/unsubscribe/redirects | NEXT-HOST-001, NEXT-REDIRECT-001 |
| CR-SEC-02 | Medium | Unauthenticated subscribe resets confirmed status and enables email bombing | NEXT-DOS-001 |
| CR-SEC-03 | Medium | Push endpoint DNS validation has TOCTOU / rebinding residual | NEXT-SSRF-001 |
| CR-SEC-04 | Low | JSON-LD script does not escape `<` | NEXT-XSS-001 |
| CR-SEC-05 | Low | `/api/rating` rate limit fails open without a database | NEXT-DOS-001 |
| CR-SEC-06 | Low | Extension popup interpolates unescaped `contest.duration` into `innerHTML` | JS-XSS-001 |
| CR-SEC-07 | Low | Malformed push keys accepted and permanently retried | NEXT-INPUT-001 / abuse |
| CR-SEC-08 | Info | RLS enabled with no policies / FORCE off (verified on disposable PG) | rls-doctor |

---

## Baseline verification

| Check | Result |
|---|---|
| `git rev-parse HEAD` | `2c889b6` |
| `npm audit` | **0 vulnerabilities** |
| `npm run lint` | **0 errors/warnings** |
| `npx vitest run` | **76/76 tests passed** (16 files) |
| Tracked env files | none (`.env*` ignored; `.env.example` only) |
| Current-tree secret-pattern scan | only `.github/workflows/ci.yml` matched the generic local/test `postgresql://postgres:postgres@127…` CI service URL — test credentials, not a production secret |
| Disposable Postgres 16 `npm run db:migrate` | applied all migrations including `zz-security-lockdown.sql`; **14/14 tables have RLS enabled** |
| `rls-doctor check --connection <local disposable PG>` | 14 tables, 0 policies, **14 medium** (`rls-enabled-no-policies`), **14 info** (`force-rls-disabled`), score 44/100 — default-deny for non-owner roles (expected), owner bypasses RLS |
| Offline `rls-doctor --schema-file` | cannot evaluate `DO` blocks — does **not** reflect the migrated state; use the live/disposable result above |

---

## Findings

### CR-SEC-01 — Host-header-derived absolute URLs (Medium, conditional)

**Rule IDs:** NEXT-HOST-001, NEXT-REDIRECT-001
**Location:** `lib/alerts.ts:36-38`; `lib/auth.ts:67`; `app/api/alerts/subscribe/route.ts:81-82`; `app/api/alerts/cron/route.ts:49`; `app/api/auth/verify/route.ts:10-22`

**Evidence (fresh read):**

```ts
// lib/alerts.ts:36-38
export function siteUrl(requestUrl: string): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || new URL(requestUrl).origin).replace(/\/$/, "");
}

// lib/auth.ts:67
const link = `${siteUrl(requestUrl)}/api/auth/verify?token=${token}`;

// app/api/alerts/subscribe/route.ts:81-82
const base = siteUrl(request.url);
const confirmUrl = `${base}/api/alerts/confirm?token=${confirmToken}`;

// app/api/auth/verify/route.ts:10-22
return NextResponse.redirect(new URL("/login?error=expired", request.url));
...
return NextResponse.redirect(new URL("/dashboard?login=1", request.url));
```

`.env.example:2` sets `NEXT_PUBLIC_SITE_URL=https://contestradar.vercel.app`, so a correctly configured deployment is safe. If the variable is missing (the code explicitly supports that fallback), or a proxy forwards a client-supplied `Host`/`X-Forwarded-Host`, an attacker can shape the magic-link/reset-link host and redirect target. If a victim clicks an attacker-hosted magic-link URL, the raw one-time token is sent to the attacker (account takeover); redirects using `request.url` become open redirects under the same assumption.

**Fix:** Fail closed if the canonical origin is missing (do not fall back to `requestUrl`), and validate `Host`/`X-Forwarded-Host` against an allowlist. Build email links and redirects from a single configured `APP_ORIGIN`/`NEXT_PUBLIC_SITE_URL`.

**False-positive notes:** On Vercel with the env var set and platform-controlled Host routing, this is mitigated. Treat as conditional/Medium until deployment config is verified.

---

### CR-SEC-02 — Unauthenticated subscribe resets confirmed alerts and enables mail bombing (Medium)

**Rule ID:** NEXT-DOS-001
**Location:** `app/api/alerts/subscribe/route.ts:29, 61-79, 81-101`

**Evidence (fresh read):**

```ts
const limit = await rateLimit("alerts-subscribe", clientKey(request), 10, 600);
...
await pool.query(
  `INSERT INTO alert_subscriptions
     (channel, destination, platforms, lead_minutes, confirmed, confirm_token, unsubscribe_token, user_id)
   VALUES ('email', $1, $2, $3, FALSE, $4, $5, $6)
   ON CONFLICT (channel, destination) DO UPDATE SET
     platforms = EXCLUDED.platforms,
     lead_minutes = EXCLUDED.lead_minutes,
     confirmed = FALSE,
     confirm_token = EXCLUDED.confirm_token,
     unsubscribe_token = EXCLUDED.unsubscribe_token`,
  [email, platforms, leadMinutes, confirmToken, unsubscribeToken, user?.id ?? null]
);
...
await sendAlertEmail(email, "Confirm your ContestRadar alerts", ...);
```

There is no per-email rate limit or resend cooldown. Every unauthenticated request with a victim's email resets `confirmed = FALSE`, rotates both tokens (invalidating the victim's current unsubscribe link), and sends a new confirmation email. An attacker with rotating IPs can continuously unsubscribe a victim from alerts and mail-bomb the address, consuming Resend quota.

**Fix:** Keep the existing confirmed row/config active while a pending change is stored separately (pending columns/table + token); only swap in new preferences after successful confirmation. Add per-email cooldown/limit (e.g., 1–3 emails per hour) and consider CAPTCHA/proof-of-work for repeated requests. Do not send a new email if one was sent recently.

---

### CR-SEC-03 — Push endpoint SSRF validation has DNS rebinding TOCTOU (Medium)

**Rule ID:** NEXT-SSRF-001
**Location:** `lib/pushEndpoint.ts:217-241`; `app/api/alerts/cron/route.ts:127-130, 155-168`

**Evidence (fresh read):**

```ts
// lib/pushEndpoint.ts:217-241
export async function isSafePushEndpointAsync(value: string, lookup: DnsLookupAll = defaultDnsLookup) {
  if (!isSafePushEndpoint(value)) return false;
  ...
  records = await lookup(host);
  ...
  return records.every((record) => !isPrivateOrReservedAddress(record.address));
}

// app/api/alerts/cron/route.ts:127-130
if (!(await isSafePushEndpointAsync(subscription.endpoint))) {
  await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription.id]);
  continue;
}
// ...:155-157
await webpush.sendNotification(
  { endpoint: subscription.endpoint, keys: { p256dh: ..., auth: ... } },
```

The endpoint is validated with one DNS resolution, then `web-push.sendNotification` resolves the hostname again internally. An attacker-controlled domain can return a public IP during validation and a private/loopback/metadata IP for the delivery connection (DNS rebinding), making the cron job issue a server-side POST to internal addresses. The previous string bypasses were fixed, but this TOCTOU remains.

**Fix:** Allowlist known push services (FCM/Mozilla/Apple/WNS endpoints) or pin the resolved IP into a custom HTTP agent for the send; at minimum reject/avoid hostnames rather than only checking resolved addresses. Also consider not deleting subscriptions on transient DNS failures (availability), while keeping the block on private addresses.

---

### CR-SEC-04 — JSON-LD script does not escape `<` (Low)

**Rule ID:** NEXT-XSS-001
**Location:** `app/(public)/contests/[platform]/[id]/page.tsx:92-95`

**Evidence (fresh read):**

```tsx
<script
  type="application/ld+json"
  dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
/>
```

`jsonLd.name` / `description` come from normalized upstream contest data (third-party platform APIs). `JSON.stringify` does not escape `<`; a `</script>` sequence in a contest name would break out of the JSON-LD tag. The current nonce-based CSP blocks injected inline script execution and inline event handlers, so exploitability is low today, but this is fragile if CSP changes or another consumer embeds the object.

**Fix:** Use `.replace(/</g, "\\u003c")` on the serialized JSON (as CSCosmos does), or serialize to a JSON response/script-safe format.

---

### CR-SEC-05 — `/api/rating` rate limit fails open without a database (Low)

**Rule ID:** NEXT-DOS-001
**Location:** `lib/rateLimit.ts:92-94`; `app/api/rating/route.ts:29-33`

**Evidence (fresh read):**

```ts
// lib/rateLimit.ts:92-94
if (!isDatabaseConfigured()) {
  return { ok: true, limit, remaining: limit, resetAt };
}
// app/api/rating/route.ts:29-33
const limit = await rateLimit("rating", clientKey(request), 30, 60);
if (!limit.ok) return rateLimitResponse(limit);
```

The app explicitly supports DB-less operation (README: schedule works live without a database). In that mode `/api/rating` still proxies arbitrary valid Codeforces handles to `api.codeforces.com` with no per-IP limit (only Next's per-URL fetch cache limits repeats). An attacker can enumerate handles to increase external fetches/cache entries and consume function time / risk Codeforces rate blocks.

**Fix:** Make `/api/rating` rate limiting fail closed when no DB is configured (or use an edge/in-memory limiter), and/or restrict the endpoint to cached handles only in DB-less deployments.

---

### CR-SEC-06 — Extension popup injects unescaped `duration` into `innerHTML` (Low)

**Rule ID:** JS-XSS-001 / REACT-XSS-002 analog
**Location:** `extension/popup.js:41-56` (`:55`)

**Evidence (fresh read):**

```js
list.innerHTML = contests.slice(0, 5).map((contest) => {
  ...
  `<p class="meta"><span class="countdown">${formatRemaining(contest.startTime)}</span> · ${contest.duration} min</p>`
```

`contest.name` and `contest.platform` are escaped with `escapeHtml`, but `contest.duration` is concatenated directly into `innerHTML`. Contest data comes from the public API/upstream platforms; a malicious or malformed value flowing into `duration` would inject markup into the extension popup. MV3's default CSP blocks inline script/handlers, reducing execution risk, but HTML injection/tracking markup remains possible.

**Fix:** Wrap `contest.duration` (and any future interpolated fields) with `escapeHtml(String(contest.duration))` or build DOM nodes with `textContent`.

---

### CR-SEC-07 — Malformed push subscriptions are retained and retried forever (Low)

**Rule ID:** NEXT-INPUT-001 (resource abuse / missing validation)
**Location:** `app/api/push/subscribe/route.ts:52-59`; `app/api/alerts/cron/route.ts:174-191`

**Evidence (fresh read):**

```ts
const p256dh = typeof subscription?.keys?.p256dh === "string" ? subscription.keys.p256dh : "";
const auth = typeof subscription?.keys?.auth === "string" ? subscription.keys.auth : "";
if (!(await isSafePushEndpointAsync(endpoint)) || !p256dh || !auth) { ... 400 ... }
```

`p256dh`/`auth` are only checked for non-empty strings (no base64url format/length caps). In the sender, only errors with statusCode `404`/`410` delete the subscription; malformed encryption keys/other send errors fall into the `else` branch that deletes only the delivery claim, logs, and leaves the subscription row to be retried every 5 minutes.

**Fix:** Validate p256dh/auth as bounded base64url strings (push keys have known lengths), reject oversized fields, and delete subscriptions on permanent key/validation failures (4xx validation) while keeping transient retries bounded.

---

### CR-SEC-08 — RLS posture on disposable Postgres (Info; accepted with caveats)

**Location:** `db/zz-security-lockdown.sql:25-46`; all migrations

A fresh disposable Postgres 16 run of `npm run db:migrate` applied all migrations and showed **RLS enabled on all 14 tables**; `rls-doctor` against that live disposable DB reports no high/critical findings, **14 medium** (`rls-enabled-no-policies`) and **14 info** (`force-rls-disabled`). This is the intended posture for a server-only app: owner/privileged app role bypasses RLS (FORCE off), while `anon`/`authenticated` have no table grants/policies.

Caveats to keep in mind:
- RLS does **not** protect against compromise/SQL injection through the app's own owner DB role; parameterized queries and least-privilege app role remain the boundary.
- `zz-security-lockdown.sql` revokes table privileges for the hard-coded table list, not sequence privileges or future tables; re-run/extend it when adding tables/sequences, and ensure Supabase default `anon`/`authenticated` grants remain revoked. If any future client uses PostgREST directly, explicit policies are required (and should not use permissive `USING (true)`).
- The offline `rls-doctor --schema-file` check cannot execute the `DO` block and showed false red/medium results; the disposable-DB result above is authoritative.

---

## Checked and found sound

- SQL queries use `$n` placeholders (including all auth/alerts/ratings/cron stores); no dynamic SQL string interpolation found in application queries.
- Session cookie: `HttpOnly`, `Secure` in production, `SameSite=Lax`, 30-day bounded lifetime; session/token hashes stored in Postgres; magic tokens are single-use with 15-minute expiry and atomic transaction consumption.
- Telegram webhook fails closed when `TELEGRAM_WEBHOOK_SECRET` is unset, and secrets compare via `timingSafeEqual` (same for cron bearer tokens).
- Browser-facing mutation routes check same-origin; `requestOrigin` rejects cross-site origins and `Sec-Fetch-Site` mismatches (missing headers are treated as non-browser clients; `SameSite=Lax` mitigates cookie CSRF).
- Confirm/unsubscribe GET routes no longer mutate; they return escaped POST forms; `actionForm` escapes title/message/action/token/button label.
- CSP middleware emits a per-request nonce into Next's request CSP header and the root theme script, removes `unsafe-inline`, and sets `frame-ancestors 'none'` everywhere except `/embed/*`.
- Push endpoint validation rejects loopback/private/reserved IPs (including IPv4-mapped IPv6, trailing dots) and resolves DNS with all-address checking at subscribe and send time (residual TOCTOU in CR-SEC-03).
- Public API errors were normalized to generic messages; no secrets in tracked files; `.env*` ignored; `npm audit` 0 vulnerabilities; unit tests 76/76 and production build previously verified.

---

## Resolution (2026-12-16, post-audit fixes)

- **CR-SEC-01 fixed:** `siteUrl()` now ignores `requestUrl`/Host and returns only a validated `NEXT_PUBLIC_SITE_URL` or fixed canonical `https://contestradar.vercel.app`; `appUrl()` redirects replace all `request.url`-based redirects in auth/logout/verify and alerts confirm/unsubscribe/cron/magic-link flows. Unit tests added for host-independence.
- **CR-SEC-02 fixed:** new idempotent migration `db/zzz-alerts-pending.sql` adds `pending_platforms`, `pending_lead_minutes`, `pending_confirm_token`, `pending_created_at`. Confirmed subscriptions keep active settings/tokens/confirmed=TRUE while changes are staged pending and applied only via the new confirm token; email-failure cleanup clears pending fields. Added per-email limit 3/hour in addition to per-IP; verified against disposable Postgres 16.
- **CR-SEC-03 fixed:** `lib/pushEndpoint.ts` now provides `createSafePushLookup`/`createSafePushAgent` (Node `https.Agent` with connection-time DNS validation against private/reserved addresses) and `app/api/alerts/cron/route.ts` passes `agent: pushAgent` to `webpush.sendNotification`, eliminating the second-resolution TOCTOU; tests verify web-push forwards the agent.
- **CR-SEC-04 fixed:** contest detail JSON-LD uses `JSON.stringify(jsonLd).replace(/</g, "\\u003c")`.
- **CR-SEC-05 fixed:** `lib/rateLimit.ts` falls back to a bounded in-memory fixed-window limiter when `DATABASE_URL` is unset (per-process; 30/min now enforced on `/api/rating` in DB-less mode); tests added.
- **CR-SEC-06 fixed:** `extension/popup.js` escapes `contest.duration`, time/countdown strings, and hardens color lookup with `hasOwnProperty`; `node --check` passes.
- **CR-SEC-07 fixed:** push key validators enforce base64url charset/bounds for p256dh/auth in subscribe and send-time cron; malformed stored keys/rows are deleted; permanent invalid-key error classification deletes subscriptions; tests added.
- **CR-SEC-08 accepted/informational:** RLS enabled on all 14 tables after applying `zzz-alerts-pending.sql` + existing migrations; no policies/FORCE off by design for owner app role. Residual: owner bypasses RLS; sequence/default-privilege hardening and future-table maintenance remain operational notes.

Verification: lint clean, `tsc --noEmit` clean, **94/94** unit tests (16 files), `npm run build` exit 0, **16/16 Playwright E2E** tests against migrated/seeded disposable Postgres 16 (new `zzz` migration applied), `npm audit` 0. No code fixes from this pass were committed.

Residuals: in-memory limiter is per-instance (not distributed); arbitrary public HTTPS push endpoints remain allowed if DNS resolves publicly (agent pins the validated resolution); transient DNS failures delete push rows (availability tradeoff); alerts pending changes are last-write-wins; `script-src` remains nonce/strict-dynamic without `unsafe-inline`; `style-src 'unsafe-inline'` remains.

---

## Notes / limitations

- Host-header and proxy-header threat models depend on deployment configuration (Vercel env vars/proxy behavior); confirm `NEXT_PUBLIC_SITE_URL` is set in production and that the edge/proxy overwrites `Host`/`X-Real-IP`/`X-Forwarded-For`.
- Rate limiting trusts the edge-provided client IP headers; if requests can bypass the proxy, the rate-limit key can be spoofed.
- No application code was modified and no report file was committed; the working tree differs only by this report.
