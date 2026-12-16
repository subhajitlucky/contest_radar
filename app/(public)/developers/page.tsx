import Link from "next/link";
import { Code2, ExternalLink } from "lucide-react";
import ApiKeyManager from "./ApiKeyManager";

export const metadata = {
  title: "Developers - ContestRadar",
  description:
    "Versioned read-only APIs for the ContestRadar multi-platform contest schedule, stats, calendar feeds, and optional API keys.",
};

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
      "Internal scheduled sender for confirmed alerts. Requires Authorization: Bearer CRON_SECRET.",
    sample: `HTTP/1.1 401 Unauthorized
{ "ok": false, "error": "Unauthorized" }`,
  },
];

const CURL_EXAMPLES = `# Anonymous: 60 requests/minute per client
curl "https://contestradar.vercel.app/api/v1/contests?platform=codeforces"

# With an API key: default 600 requests/hour, configurable per key
curl -H "Authorization: Bearer cr_live_your_key_here" \\
  "https://contestradar.vercel.app/api/v1/contests?platform=codeforces"

# The X-API-Key header is also accepted
curl -H "X-API-Key: cr_live_your_key_here" \\
  "https://contestradar.vercel.app/api/v1/stats"`;

export default function DevelopersPage() {
  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <Code2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Developers
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Build on the <span className="serif-accent">schedule</span>.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Read-only JSON endpoints for contests, stats, and calendar feeds. Anonymous
            access is rate limited; optional API keys raise your quota. No paywall, and
            responses remain cacheable.
          </p>
        </div>
      </section>

      <section className="border-b border-line px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid min-w-0 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="panel h-fit min-w-0 p-5">
            <p className="eyebrow">Versioned API</p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight">
              Stable <code className="mono text-sm">/api/v1</code>
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Every v1 response includes <code className="mono">apiVersion: 1</code>,{" "}
              <code className="mono">X-API-Version: 1</code>, and{" "}
              <code className="mono">X-RateLimit-*</code> headers.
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
              Prefer <code className="mono">/api/v1</code> for new integrations. The
              unversioned endpoints below remain available for existing clients.
            </p>
          </aside>

          <div className="min-w-0 space-y-4">
            <article className="panel p-5">
              <h3 className="text-sm font-semibold tracking-tight">v1 endpoints</h3>
              <ul className="mt-3 divide-y divide-line border-y border-line">
                {V1_ENDPOINTS.map((endpoint) => (
                  <li key={endpoint.path} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="chip chip-active">{endpoint.method}</span>
                      <code className="mono break-all text-[12px] font-medium">
                        {endpoint.path}
                      </code>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      {endpoint.description}
                    </p>
                  </li>
                ))}
              </ul>
            </article>

            <article className="panel p-5">
              <h3 className="text-sm font-semibold tracking-tight">Quick start</h3>
              <pre
                style={{ overflowX: "auto" }}
                className="mt-3 rounded-md border border-line bg-panel-2 p-3 font-mono text-[10px] leading-relaxed text-muted"
              >
                {CURL_EXAMPLES}
              </pre>
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Anonymous callers get 60 requests/minute per client. API keys start at 600
                requests/hour by default and can be configured from 60 to 10000 per hour
                when created. Quota-exceeded responses return HTTP 429 with{" "}
                <code className="mono">Retry-After</code>.
              </p>
            </article>

            <article className="panel p-5">
              <h3 className="text-sm font-semibold tracking-tight">
                Versioning and deprecation policy
              </h3>
              <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted">
                <li>
                  <span className="font-medium text-ink">Stable v1:</span>{" "}
                  <code className="mono">/api/v1</code> only receives additive,
                  backwards-compatible changes.
                </li>
                <li>
                  <span className="font-medium text-ink">Breaking changes:</span> shipped
                  under a new major path (such as <code className="mono">/api/v2</code>)
                  with at least six months of overlap and advance notice in these docs.
                </li>
                <li>
                  <span className="font-medium text-ink">Legacy routes:</span> unversioned
                  endpoints stay supported for existing clients, but new integrations
                  should use <code className="mono">/api/v1</code>.
                </li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section className="border-b border-line px-4 py-8 sm:px-6 lg:px-8">
        <ApiKeyManager />
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4">
          <p className="eyebrow">Unversioned endpoints</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">
            Legacy routes
          </h2>
        </div>

        <div className="grid min-w-0 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="panel h-fit min-w-0 p-5">
            <p className="eyebrow">Base URL</p>
            <code className="mt-2 block break-all rounded-md border border-line bg-panel-2 px-3 py-2 font-mono text-[11px]">
              https://contestradar.vercel.app
            </code>
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Responses are cached. Use a clear User-Agent and link back to ContestRadar
              when you display the data.
            </p>
            <a
              href="https://github.com/subhajitlucky/contest_radar"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-signal"
            >
              Source and issues
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </aside>

          <div className="min-w-0 space-y-3">
            {ENDPOINTS.map((endpoint) => (
              <article key={endpoint.path} className="panel p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip chip-active">{endpoint.method}</span>
                  <code className="mono break-all text-[12px] font-medium">{endpoint.path}</code>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted">{endpoint.description}</p>
                <pre
                  style={{ overflowX: "auto" }}
                  className="mt-3 rounded-md border border-line bg-panel-2 p-3 font-mono text-[10px] leading-relaxed text-muted"
                >
                  {endpoint.sample}
                </pre>
              </article>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-6">
          <Link href="/contests" className="btn btn-signal">
            Browse contests
          </Link>
          <Link href="/alerts" className="btn btn-outline">
            Set up alerts
          </Link>
        </div>
      </section>
    </div>
  );
}
