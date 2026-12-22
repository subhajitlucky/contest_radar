import Link from "next/link";
import { ExternalLink } from "lucide-react";
import ApiKeyManager from "./ApiKeyManager";
import CopyButton from "./CopyButton";
import DeveloperDocsNav from "./DeveloperDocsNav";
import WebhookManager from "./WebhookManager";

export const metadata = {
  title: "Developers - ContestRadar",
  description:
    "Versioned APIs for the ContestRadar schedule, signed snapshots, RSS/JSON feeds, AI-policy registry, embeds, MCP agent actions, API keys, and signed webhooks.",
};

const BASE_URL = "https://contestradar.vercel.app";
const OPENAPI_URL = `${BASE_URL}/api/v1/openapi.json`;

const V1_ENDPOINTS = [
  {
    method: "GET",
    path: "/api/v1/contests",
    description:
      "Upcoming contests across all platforms. Optional ?platform=codeforces; invalid platforms return 400.",
  },
  {
    method: "GET",
    path: "/api/v1/contests/{id}",
    description:
      "One contest by bare id or namespaced id such as codeforces:2277. Returns a structured 404 when missing.",
  },
  {
    method: "GET",
    path: "/api/v1/stats",
    description: "Total, upcoming, live, next-24h counts, and per-platform stats.",
  },
  {
    method: "GET",
    path: "/api/v1/calendar.ics",
    description:
      "Live iCalendar feed with optional ?platform= filter. Invalid platforms return 400.",
  },
  {
    method: "GET",
    path: "/api/v1/openapi.json",
    description: "OpenAPI 3.1 specification for every v1 endpoint and schema.",
  },
];

const ENDPOINTS = [
  {
    method: "GET",
    path: "/api/timefold",
    description:
      "Build a deterministic clash-free weekly contest plan. Query params: days (1–30), platforms (comma-separated), weeklyCap, dailyMinutes, maxPerDay, upsolveMinutes, sleepGuard (1/0), sleepStart, sleepEnd, restDay (1–7 Mon–Sun), timeZone (IANA).",
    sample: `{
  "ok": true,
  "plan": {
    "options": { "days": 14, "weeklyCap": 4, "dailyMinutes": 180 },
    "selected": [
      { "contest": { "name": "Codeforces Round 1024" }, "score": 112, "startLocalTime": "8:05 PM" }
    ],
    "totals": { "selectedCount": 4, "plannedMinutes": 840, "clashesDodged": 3, "guardedCount": 2 }
  }
}`,
  },
  {
    method: "GET",
    path: "/api/timefold.ics",
    description:
      "Download the selected Timefold plan as an .ics calendar using the same query parameters as /api/timefold.",
    sample: `BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:ContestRadar Timefold (14 days)
BEGIN:VEVENT
SUMMARY:Codeforces Round 1024 (Codeforces)
END:VEVENT
END:VCALENDAR`,
  },
  {
    method: "GET",
    path: "/api/contests",
    description:
      "All upcoming contests across five platforms. Optional query: ?platform=codeforces.",
    sample: `{
  "success": true,
  "data": [
    {
      "id": 2277,
      "name": "Codeforces Round (Div. 2)",
      "platform": "Codeforces",
      "platformKey": "codeforces",
      "startTime": "2026-10-24T11:05:00.000Z",
      "duration": 120,
      "url": "https://codeforces.com/contest/2277"
    }
  ],
  "count": 15
}`,
  },
  {
    method: "GET",
    path: "/api/contests/2277",
    description:
      "One contest. Accepts a bare id or a namespaced id such as codeforces:2277.",
    sample: `{
  "success": true,
  "data": {
    "id": 2277,
    "name": "Codeforces Round (Div. 2)",
    "platform": "Codeforces"
  }
}`,
  },
  {
    method: "GET",
    path: "/api/stats",
    description: "Upcoming, live, next-24h counts, and a per-platform breakdown.",
    sample: `{
  "success": true,
  "data": {
    "totalContests": 15,
    "upcoming": 15,
    "active": 0,
    "next24h": 1,
    "platforms": [
      { "platform": "Codeforces", "totalContests": 3 }
    ]
  }
}`,
  },
  {
    method: "GET",
    path: "/api/source-health",
    description:
      "Last attempt, last success, error, latency, and consecutive failures for each schedule source.",
    sample: `{
  "ok": true,
  "data": [
    {
      "sourceKey": "codeforces",
      "lastSuccessAt": "2026-10-23T10:15:00.000Z",
      "latencyMs": 120,
      "lastContestCount": 3,
      "consecutiveFailures": 0
    }
  ]
}`,
  },
  {
    method: "GET",
    path: "/api/health",
    description:
      "Aggregate health: DB reachability, stale sources, consecutive failures, and last refresh. Returns 503 when degraded.",
    sample: `{
  "ok": true,
  "status": "ok",
  "lastRefresh": "2026-10-25T06:39:01.000Z",
  "stale": [],
  "failing": [],
  "sources": [
    {
      "source": "codeforces",
      "lastSuccessAt": "2026-10-25T06:39:01.000Z",
      "latencyMs": 168,
      "consecutiveFailures": 0
    }
  ]
}`,
  },
  {
    method: "GET",
    path: "/api/rating?handle=tourist",
    description:
      "Codeforces profile, max rating, contest count, best rank, and up to 30 rating changes.",
    sample: `{
  "ok": true,
  "profile": {
    "handle": "tourist",
    "rating": 3800,
    "maxRating": 4009,
    "rank": "legendary grandmaster"
  },
  "stats": { "contests": 120, "bestRank": 1, "maxDelta": 120 },
  "history": [
    {
      "contestId": 2222,
      "rank": 1,
      "oldRating": 3780,
      "newRating": 3800,
      "delta": 20
    }
  ]
}`,
  },
  {
    method: "GET",
    path: "/api/calendar.ics?platform=atcoder",
    description:
      "Live iCalendar feed. Omit platform for all platforms; subscribe in Google, Apple, or Outlook.",
    sample: `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//ContestRadar//Contest Calendar//EN
BEGIN:VEVENT
SUMMARY:AtCoder Beginner Contest 481
DTSTART:20261024T120000Z
END:VEVENT
END:VCALENDAR`,
  },
  {
    method: "GET",
    path: "/api/alerts/cron",
    description:
      "Internal scheduled sender for confirmed alerts and schedule-change notices. Requires Authorization: Bearer CRON_SECRET.",
    sample: `HTTP/1.1 401 Unauthorized
{ "ok": false, "error": "Unauthorized" }`,
  },
  {
    method: "GET",
    path: "/api/alerts/digest",
    description:
      "Internal weekly digest sender. Runs every Monday via GitHub Actions with CRON_SECRET.",
    sample: `HTTP/1.1 401 Unauthorized
{ "ok": false, "error": "Unauthorized" }`,
  },
  {
    method: "GET",
    path: "/api/contests/changes",
    description:
      "Recent schedule changes (moved or removed rounds) recorded by the refresh cron.",
    sample: `{
  "success": true,
  "data": [
    {
      "platform": "codeforces",
      "contestId": "2277",
      "kind": "moved",
      "title": "Codeforces Round 2277 (Div. 2)",
      "previousStart": "2026-12-20T14:05:00.000Z",
      "nextStart": "2026-12-20T15:05:00.000Z"
    }
  ],
  "count": 1
}`,
  },
  {
    method: "POST",
    path: "/api/mcp",
    description:
      "Model Context Protocol (MCP) JSON-RPC 2.0 endpoint. Read tools (upcoming_contests, find_clashes, timefold_plan, platform_status) work anonymously; personal tools (my_profile, weekly_brief, upsolve_list, upsolve_add, upsolve_complete, subscribe_email_alert, set_alert_preferences, snooze_alerts) require Authorization: Bearer cr_agent_… from Profile → Agent access.",
    sample: `curl -X POST "${BASE_URL}/api/mcp" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer cr_agent_your_token" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"weekly_brief","arguments":{}}}'`,
  },
  {
    method: "GET",
    path: "/api/contests/snapshot",
    description:
      "Ed25519-signed contest snapshot: { success, payload, algorithm, keyId, publicKey, signature }. Verify the canonical JSON of payload with the key from /api/contests/snapshot/key.",
    sample: `{
  "success": true,
  "payload": {
    "version": 1,
    "generatedAt": "2026-12-18T14:30:00.000Z",
    "count": 15,
    "contests": [
      {
        "id": 2277,
        "name": "Codeforces Round 2277 (Div. 2)",
        "platformKey": "codeforces",
        "startTime": "2026-12-20T14:05:00.000Z",
        "aiPolicy": "unknown"
      }
    ]
  },
  "algorithm": "Ed25519",
  "keyId": "a1b2c3d4e5f60718",
  "publicKey": "MCowBQYDK2VwAyEA...",
  "signature": "base64-signature..."
}`,
  },
  {
    method: "GET",
    path: "/api/contests/snapshot/key",
    description: "Public Ed25519 signing key (SPKI DER base64), keyId, and canonicalization rules.",
    sample: `{
  "ok": true,
  "algorithm": "Ed25519",
  "keyId": "a1b2c3d4e5f60718",
  "publicKey": "MCowBQYDK2VwAyEA...",
  "format": "SPKI DER base64",
  "canonicalization": "JSON with recursively sorted object keys; sign raw UTF-8 bytes"
}`,
  },
  {
    method: "GET",
    path: "/api/contests/feed?platform=codeforces",
    description: "JSON Feed 1.1 of upcoming contests with optional platform filter.",
    sample: `{
  "version": "https://jsonfeed.org/version/1.1",
  "title": "ContestRadar — Upcoming programming contests",
  "feed_url": "https://contestradar.vercel.app/api/contests/feed",
  "items": [
    {
      "id": "codeforces:2277",
      "url": "https://contestradar.vercel.app/contests/codeforces/2277",
      "title": "Codeforces Round 2277 (Div. 2)",
      "date_published": "2026-12-20T14:05:00.000Z"
    }
  ]
}`,
  },
  {
    method: "GET",
    path: "/feed.xml",
    description: "RSS 2.0 feed of upcoming contests for readers and bots.",
    sample: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>ContestRadar — Upcoming programming contests</title>
    <link>https://contestradar.vercel.app/contests</link>
  </channel>
</rss>`,
  },
  {
    method: "GET",
    path: "/api/embed/next?platform=codeforces&theme=dark",
    description: "Embeddable SVG badge for the next contest. Use it as an <img> in a README or site.",
    sample: `<img src="${BASE_URL}/api/embed/next?platform=codeforces&theme=light" alt="Next Codeforces contest on ContestRadar" width="420" height="112" />`,
  },
  {
    method: "GET",
    path: "/api/contests/ai-policies",
    description:
      "AI policy registry: contest-specific or platform-default (contestId '*') policies: unknown, human-only, limited-ai, ai-allowed, ai-assisted-disclosure.",
    sample: `{
  "success": true,
  "data": [
    {
      "platform": "codeforces",
      "contestId": "*",
      "policy": "human-only",
      "sourceUrl": "https://codeforces.com/blog/entry/...",
      "notes": "Contest rules apply during the round.",
      "updatedAt": "2026-12-18T10:00:00.000Z"
    }
  ],
  "count": 1
}`,
  },
  {
    method: "POST",
    path: "/api/contests/ai-policies",
    description:
      "Add or update an AI policy. Requires Authorization: Bearer <COMMUNITY_MODERATION_TOKEN>.",
    sample: `curl -X POST "${BASE_URL}/api/contests/ai-policies" \
  -H "Authorization: Bearer $COMMUNITY_MODERATION_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"platform":"codeforces","contestId":"*","policy":"human-only","sourceUrl":"https://codeforces.com/blog/entry/..."}'`,
  },
  {
    method: "GET",
    path: "/api/user/export",
    description:
      "Signed-in user data export: account, handles, alerts, favorites, upsolve queue, teams, and agent token metadata (never raw tokens).",
    sample: `{
  "ok": true,
  "exportedAt": "2026-12-18T14:30:00.000Z",
  "account": { "id": "42", "email": "user@example.com" },
  "handles": [],
  "alerts": [],
  "favorites": [],
  "upsolve": [],
  "teams": [],
  "agentTokens": []
}`,
  },
];

const CURL_SNIPPETS = [
  {
    label: "Anonymous · 60 requests/minute per client",
    code: `curl "${BASE_URL}/api/v1/contests?platform=codeforces"`,
  },
  {
    label: "With an API key · default 600 requests/hour, configurable per key",
    code: `curl -H "Authorization: Bearer cr_live_your_key_here" \\
  "${BASE_URL}/api/v1/contests?platform=codeforces"`,
  },
  {
    label: "The X-API-Key header is also accepted",
    code: `curl -H "X-API-Key: cr_live_your_key_here" \\
  "${BASE_URL}/api/v1/stats"`,
  },
];

const CODE_BLOCK_CLASS =
  "min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0f] shadow-[0_28px_60px_-42px_rgba(0,0,0,0.9)]";
const CODE_COPY_CLASS =
  "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 text-[10px] font-semibold text-[#f5f2ea] transition-colors hover:bg-white/10";

export default function DevelopersPage() {
  return (
    <div className="pb-10">
      <section className="border-b border-line">
        <div className="cr-container pb-8 pt-8 sm:pb-10 sm:pt-10">
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="min-w-0">
              <p className="cr-kicker cr-rise">Developers</p>
              <h1 className="display cr-rise cr-rise-1 mt-5 text-[clamp(2.6rem,5.4vw,4.6rem)]">
                Build on the <span className="cr-title-accent">schedule.</span>
              </h1>
              <p className="cr-lede cr-rise cr-rise-2 mt-4">
                Read-only JSON and iCal for contests, stats, and calendars — anonymous or
                with a key.
              </p>
            </div>
            <div className="cr-rise cr-rise-2 flex flex-wrap items-center gap-2.5 lg:justify-end">
              <a
                href="/api/v1/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-signal"
              >
                OpenAPI 3.1
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#quickstart" className="btn btn-outline">
                Quick start
              </a>
            </div>
          </div>
        </div>
      </section>

      <DeveloperDocsNav />

      <div className="cr-container pb-16 pt-8 sm:pt-10">
        <section
          id="quickstart"
          className="scroll-mt-36 border-b border-line pb-10 sm:scroll-mt-32 sm:pb-14"
        >
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-8">
            <div className="min-w-0">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="display text-3xl sm:text-4xl">Quick start</h2>
                <code className="mono text-[11px] text-muted">v1 · JSON / iCal</code>
              </div>

              <div className="mt-5 space-y-3">
                {CURL_SNIPPETS.map((snippet) => (
                  <div key={snippet.label} className={CODE_BLOCK_CLASS}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                      <p className="text-[11px] font-medium text-[#a7a49d]">
                        {snippet.label}
                      </p>
                      <CopyButton
                        value={snippet.code}
                        label="Copy curl"
                        copiedLabel="Copied curl"
                        what="curl snippet"
                        className={CODE_COPY_CLASS}
                      />
                    </div>
                    <pre className="overflow-x-auto p-4 font-mono text-[11px] leading-relaxed text-[#f5f2ea]">
                      <code>{snippet.code}</code>
                    </pre>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-xs leading-relaxed text-muted">
                Anonymous: 60 requests/minute per client. Keys: 600 requests/hour default
                (configure 60–10000). Quota errors return HTTP 429 with{" "}
                <code className="mono text-[11px] text-[var(--ink)]">Retry-After</code>.
              </p>
            </div>

            <aside className="panel h-fit min-w-0 p-5">
              <p className="text-[11px] font-semibold text-signal">Versioned API</p>
              <h2 className="display mt-2 text-2xl">
                Stable <code className="mono text-lg">/api/v1</code>
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Responses include{" "}
                <code className="mono text-[11px] text-[var(--ink)]">apiVersion: 1</code>,{" "}
                <code className="mono text-[11px] text-[var(--ink)]">X-API-Version: 1</code>,
                and{" "}
                <code className="mono text-[11px] text-[var(--ink)]">X-RateLimit-*</code>{" "}
                headers.
              </p>
              <a
                href="/api/v1/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-signal"
              >
                OpenAPI 3.1 spec
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Prefer{" "}
                <code className="mono text-[11px] text-[var(--ink)]">/api/v1</code> for new
                integrations. Unversioned routes remain available for existing clients.
              </p>
              <a
                href="https://github.com/subhajitlucky/contest_radar"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-muted transition-colors hover:text-[var(--ink)]"
              >
                Source and issues
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </aside>
          </div>
        </section>

        <section
          id="endpoints"
          className="scroll-mt-36 border-b border-line py-10 sm:scroll-mt-32 sm:py-14"
        >
          <h2 className="display text-3xl sm:text-4xl">Endpoints</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Stable v1 routes for new integrations; legacy routes stay available for
            existing clients.
          </p>

          <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-panel/40">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <h3 className="text-xs font-semibold text-[var(--ink)]">v1 endpoints</h3>
              <span className="text-[11px] text-muted">Stable</span>
            </div>
            <ul className="divide-y divide-line">
              {V1_ENDPOINTS.map((endpoint) => (
                <li key={endpoint.path} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="mono text-[10px] font-semibold text-signal">
                      {endpoint.method}
                    </span>
                    <code className="mono break-all text-[12px] font-medium text-[var(--ink)]">
                      {endpoint.path}
                    </code>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    {endpoint.description}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-9 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="display text-2xl sm:text-3xl">Legacy routes</h3>
              <p className="mt-1.5 text-xs text-muted">
                Unversioned endpoints, still supported.
              </p>
            </div>
            <div className="flex min-w-0 max-w-full items-center gap-2 rounded-full border border-line bg-panel/50 py-1 pl-3.5 pr-1">
              <code className="mono min-w-0 truncate text-[11px] text-muted">{BASE_URL}</code>
              <CopyButton
                value={BASE_URL}
                label="Copy"
                copiedLabel="Copied"
                what="base URL"
              />
            </div>
          </div>

          <div className="mt-4 border-t border-line">
            {ENDPOINTS.map((endpoint) => (
              <details key={endpoint.path} className="group border-b border-line py-4">
                <summary className="flex cursor-pointer list-none flex-wrap items-start gap-x-3 gap-y-1.5">
                  <span className="mono mt-0.5 text-[10px] font-semibold text-signal">
                    {endpoint.method}
                  </span>
                  <span className="min-w-0 flex-1">
                    <code className="mono break-all text-[12px] font-medium text-[var(--ink)]">
                      {endpoint.path}
                    </code>
                    <span className="mt-1 block text-xs leading-relaxed text-muted">
                      {endpoint.description}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-muted group-open:hidden">
                    Sample
                  </span>
                  <span className="hidden text-[11px] font-semibold text-muted group-open:inline">
                    Hide
                  </span>
                </summary>
                <pre className="mt-3 overflow-x-auto rounded-2xl border border-white/10 bg-[#0c0c0f] p-4 font-mono text-[11px] leading-relaxed text-[#f5f2ea]">
                  <code>{endpoint.sample}</code>
                </pre>
              </details>
            ))}
          </div>
        </section>

        <section
          id="agent-data"
          className="scroll-mt-36 border-b border-line py-10 sm:scroll-mt-32 sm:py-14"
        >
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10">
            <div className="min-w-0">
              <h2 className="display text-3xl sm:text-4xl">Agents &amp; open data</h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
                Scoped agent tokens let an AI assistant act on one account through the MCP
                endpoint. Every tool call is written to an audit log visible in Profile →
                Agent access, and tokens can be revoked at any time.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                  { scope: "profile:read", note: "Profile, skill graph, weekly brief, upsolve list" },
                  { scope: "alerts:write", note: "Email alert preferences, subscribe, snooze" },
                  { scope: "upsolve:write", note: "Add and complete upsolve items" },
                  { scope: "passport:share", note: "Create and revoke selective-disclosure passport share links" },
                ].map((item) => (
                  <div key={item.scope} className="rounded-xl border border-line bg-panel/40 p-4">
                    <code className="mono text-[11px] font-semibold text-signal">{item.scope}</code>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{item.note}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Agent Arena uses separate scoped <code className="mono text-[var(--ink)]">cr_arena_…</code>{" "}
                tokens created on{" "}
                <Link href="/agent-arena" className="font-semibold text-signal">
                  Agent Arena
                </Link>{" "}
                with <code className="mono text-[var(--ink)]">arena:read</code> and{" "}
                <code className="mono text-[var(--ink)]">arena:submit</code> scopes. Public tasks and
                leaderboards live at <code className="mono text-[var(--ink)]">/api/agent-arena/tasks</code> and{" "}
                <code className="mono text-[var(--ink)]">/api/agent-arena/leaderboard</code>; authenticated agents use{" "}
                <code className="mono text-[var(--ink)]">/api/agent-arena/me</code>,{" "}
                <code className="mono text-[var(--ink)]">/api/agent-arena/submissions</code>, MCP tools{" "}
                <code className="mono text-[var(--ink)]">agent_arena_*</code>, or the A2A{" "}
                <code className="mono text-[var(--ink)]">agent-arena</code> skill.
              </p>
              <pre className="mt-5 overflow-x-auto rounded-2xl border border-white/10 bg-[#0c0c0f] p-4 font-mono text-[11px] leading-relaxed text-[#f5f2ea]">
                <code>{`# Verify a signed snapshot (Ed25519, canonical JSON)
curl -s ${BASE_URL}/api/contests/snapshot > snapshot.json
curl -s ${BASE_URL}/api/contests/snapshot/key`}</code>
              </pre>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Snapshot signing uses the canonical JSON convention: recursively sort object
                keys, omit undefined values, then Ed25519-sign the UTF-8 bytes. Skills
                credentials under <code className="mono text-[var(--ink)]">/api/user/credential</code>{" "}
                use the same key and can be checked at{" "}
                <code className="mono text-[var(--ink)]">POST /api/credentials/verify</code>{" "}
                or in the{" "}
                <Link href="/credentials" className="font-semibold text-signal">
                  credential verifier
                </Link>
                . Published credentials are verified live at{" "}
                <code className="mono text-[var(--ink)]">GET /api/verify/[id]</code> with badges at{" "}
                <code className="mono text-[var(--ink)]">/api/verify/[id]/badge</code> and scoped verifier requests at{" "}
                <code className="mono text-[var(--ink)]">/api/passport/requests</code>.
              </p>
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[var(--ink)]">Embed the next contest</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Drop a live SVG badge into a README or website. Optional query parameters:{" "}
                <code className="mono text-[11px] text-[var(--ink)]">platform</code> and{" "}
                <code className="mono text-[11px] text-[var(--ink)]">theme=light</code>.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-2xl border border-white/10 bg-[#0c0c0f] p-4 font-mono text-[11px] leading-relaxed text-[#f5f2ea]">
                <code>{`<a href="${BASE_URL}/contests">
  <img src="${BASE_URL}/api/embed/next?theme=dark"
       alt="Next contest on ContestRadar" width="420" height="112" />
</a>`}</code>
              </pre>
              <p className="mt-4 text-xs leading-relaxed text-muted">
                Feeds:{" "}
                <a href={`${BASE_URL}/feed.xml`} target="_blank" rel="noopener noreferrer" className="font-semibold text-signal">RSS</a>{" "}
                and{" "}
                <a href={`${BASE_URL}/api/contests/feed`} target="_blank" rel="noopener noreferrer" className="font-semibold text-signal">JSON Feed</a>.
                AI policies also appear as badges on every contest detail page.
              </p>
            </div>
          </div>
        </section>

        <section
          id="api-keys"
          className="scroll-mt-36 border-b border-line py-10 sm:scroll-mt-32 sm:py-14"
        >
          <div className="min-w-0">
            <ApiKeyManager />
          </div>
        </section>

        <section
          id="webhooks"
          className="scroll-mt-36 border-b border-line py-10 sm:scroll-mt-32 sm:py-14"
        >
          <div className="min-w-0 space-y-8">
            <WebhookManager />
            <div className="grid gap-8 border-t border-line pt-8 lg:grid-cols-2 lg:gap-10">
              <article className="min-w-0">
                <h3 className="text-xs font-semibold text-[var(--ink)]">Delivery format</h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Each request sends{" "}
                  <code className="mono break-all text-[11px] text-[var(--ink)]">
                    {`{ id, event, createdAt, data: { platform, contestId, change: { previous, current } } }`}
                  </code>{" "}
                  and times out after 8 seconds. Delivery status and the latest error are
                  recorded per webhook.
                </p>
                <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-muted">
                  <li>
                    <code className="mono text-[11px] text-[var(--ink)]">User-Agent</code>:
                    ContestRadar-Webhooks/1.0
                  </li>
                  <li>
                    <code className="mono text-[11px] text-[var(--ink)]">
                      X-ContestRadar-Event
                    </code>
                    : event name
                  </li>
                  <li>
                    <code className="mono text-[11px] text-[var(--ink)]">
                      X-ContestRadar-Delivery
                    </code>
                    : delivery id
                  </li>
                  <li>
                    <code className="mono text-[11px] text-[var(--ink)]">
                      X-ContestRadar-Signature
                    </code>
                    : sha256=&lt;HMAC-SHA256 hex of raw body&gt;
                  </li>
                </ul>
              </article>
              <article className="min-w-0">
                <h3 className="text-xs font-semibold text-[var(--ink)]">
                  Verify the signature
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Compute the HMAC-SHA256 of the exact raw request body with your signing
                  secret and compare it to the header prefix{" "}
                  <code className="mono text-[11px] text-[var(--ink)]">sha256=</code>.
                </p>
                <pre className="mt-3 overflow-x-auto rounded-2xl border border-white/10 bg-[#0c0c0f] p-4 font-mono text-[11px] leading-relaxed text-[#f5f2ea]">
                  <code>{`import { createHmac, timingSafeEqual } from "node:crypto";

const expected = "sha256=" + createHmac("sha256", secret)
  .update(rawBody)
  .digest("hex");
const received = req.headers["x-contestradar-signature"];
const ok = received.length === expected.length &&
  timingSafeEqual(Buffer.from(received), Buffer.from(expected));`}</code>
                </pre>
              </article>
            </div>
          </div>
        </section>

        <section id="openapi" className="scroll-mt-36 pt-10 sm:scroll-mt-32 sm:pt-14">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10">
            <div className="min-w-0">
              <h2 className="display text-3xl sm:text-4xl">OpenAPI 3.1</h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
                Machine-readable schema for every v1 endpoint, parameter, and response
                envelope.
              </p>

              <div className="mt-5 flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-line bg-panel/50 p-2 pl-4">
                <code className="mono min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[11px] text-[var(--ink)]">
                  {OPENAPI_URL}
                </code>
                <CopyButton
                  value={OPENAPI_URL}
                  label="Copy URL"
                  copiedLabel="Copied URL"
                  what="OpenAPI URL"
                  className="btn btn-outline btn-sm shrink-0"
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <a
                  href="/api/v1/openapi.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-signal btn-sm"
                >
                  Open OpenAPI spec
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <a
                  href="/api/v1/openapi.json"
                  download="contestradar-openapi.json"
                  className="btn btn-outline btn-sm"
                >
                  Download JSON
                </a>
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-muted">
                Responses are cached. Use a clear User-Agent and link back to ContestRadar
                when you display the data.
              </p>
            </div>

            <div className="min-w-0 border-t border-line pt-6 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              <h2 className="display text-2xl sm:text-3xl">Versioning</h2>
              <ul className="mt-4 space-y-3 text-xs leading-relaxed text-muted">
                <li>
                  <span className="font-semibold text-[var(--ink)]">Stable v1:</span>{" "}
                  <code className="mono text-[11px] text-[var(--ink)]">/api/v1</code> only
                  receives additive, backwards-compatible changes.
                </li>
                <li>
                  <span className="font-semibold text-[var(--ink)]">Breaking changes:</span>{" "}
                  shipped under a new major path (such as{" "}
                  <code className="mono text-[11px] text-[var(--ink)]">/api/v2</code>) with
                  at least six months of overlap and advance notice here.
                </li>
                <li>
                  <span className="font-semibold text-[var(--ink)]">Legacy routes:</span>{" "}
                  unversioned endpoints stay supported; new integrations should use{" "}
                  <code className="mono text-[11px] text-[var(--ink)]">/api/v1</code>.
                </li>
              </ul>
              <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-line pt-5">
                <Link href="/contests" className="btn btn-outline btn-sm">
                  Browse contests
                </Link>
                <Link href="/alerts" className="btn btn-ghost btn-sm">
                  Set up alerts
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
