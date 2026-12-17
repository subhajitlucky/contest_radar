import Link from "next/link";
import {
  ArrowUpRight,
  ExternalLink,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
} from "lucide-react";
import {
  PERFORMANCE_PLATFORM_META,
  type PerformanceInsights,
} from "@/lib/performance";
import { DeltaValue, formatRatingValue } from "./shared";

export function StatsGrid({ insights }: { insights: PerformanceInsights }) {
  const { stats } = insights;
  const best = stats.bestRating;
  const latest = stats.latestDelta;

  return (
    <section aria-labelledby="performance-stats-heading" className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="performance-stats-heading"
          className="eyebrow flex items-center gap-2"
        >
          <TrendingUp className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Combined snapshot
        </h2>
        {stats.bestContestRank && (
          <p className="text-[11px] text-muted">
            Best contest rank{" "}
            <span className="mono text-ink">
              #{stats.bestContestRank.rank}
            </span>{" "}
            on {PERFORMANCE_PLATFORM_META[stats.bestContestRank.platform].label}
          </p>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="panel min-w-0 p-4">
          <dt className="eyebrow">Platforms</dt>
          <dd className="mt-1.5 text-2xl font-semibold leading-none tracking-tight sm:text-3xl">
            {stats.linkedPlatforms}
          </dd>
          <dd className="mt-1.5 text-[11px] text-muted">
            {stats.activePlatforms} with synced stats
          </dd>
        </div>

        <div className="panel min-w-0 p-4">
          <dt className="eyebrow">Rated contests</dt>
          <dd className="mt-1.5 text-2xl font-semibold leading-none tracking-tight sm:text-3xl">
            {stats.totalContests}
          </dd>
          <dd className="mt-1.5 text-[11px] text-muted">
            {stats.taggedProblems > 0
              ? `${stats.taggedProblems} tagged problems solved`
              : "Across linked platforms"}
          </dd>
        </div>

        <div className="panel min-w-0 p-4">
          <dt className="eyebrow">Best rating</dt>
          <dd className="mt-1.5 text-2xl font-semibold leading-none tracking-tight sm:text-3xl">
            {best ? formatRatingValue(best.rating) : "—"}
          </dd>
          <dd className="mt-1.5 truncate text-[11px] text-muted">
            {best
              ? `${PERFORMANCE_PLATFORM_META[best.platform].label} · ${best.rankTitle}`
              : "No rated platform yet"}
          </dd>
        </div>

        <div className="panel min-w-0 p-4">
          <dt className="eyebrow">Latest delta</dt>
          <dd className="mt-1.5 text-2xl font-semibold leading-none tracking-tight sm:text-3xl">
            {latest ? (
              <DeltaValue delta={latest.delta} />
            ) : (
              <span className="text-muted">—</span>
            )}
          </dd>
          <dd className="mt-1.5 truncate text-[11px] text-muted">
            {latest
              ? `${PERFORMANCE_PLATFORM_META[latest.platform].label} · ${latest.handle}`
              : "No contest history yet"}
          </dd>
        </div>
      </dl>

      {stats.peakAggregate !== null && stats.linkedPlatforms > 1 && (
        <p className="mt-2 text-[11px] text-muted">
          Peak rating sum: <span className="mono text-ink">{stats.peakAggregate}</span>{" "}
          (each platform&apos;s peak added for reference; rating scales are not
          directly comparable).
        </p>
      )}
    </section>
  );
}

export function InsightsPanel({ insights }: { insights: PerformanceInsights }) {
  return (
    <section
      className="panel min-w-0 p-5"
      aria-labelledby="performance-insights-heading"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-signal" aria-hidden="true" />
        <h2 id="performance-insights-heading" className="text-sm font-semibold">
          Performance insights
        </h2>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Deterministic signals from your synced tags and contest history.
      </p>

      <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-3">
        <div className="min-w-0">
          <h3 className="eyebrow flex items-center gap-2">
            <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Strengths
          </h3>
          {insights.strengths.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              No solved-problem tag data yet. Link a Codeforces or LeetCode
              handle to surface your strongest topics.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {insights.strengths.map((strength) => {
                const percent = Math.min(
                  100,
                  Math.max(4, Math.round(strength.share * 100)),
                );
                return (
                  <li key={strength.tag} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="break-words text-xs font-medium">
                        {strength.tag}
                      </span>
                      <span className="mono shrink-0 text-[11px] text-muted">
                        {strength.count} · {Math.round(strength.share * 100)}%
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-1 overflow-hidden rounded-full bg-panel-2"
                      aria-hidden="true"
                    >
                      <div
                        className="h-1 rounded-full bg-signal"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="eyebrow flex items-center gap-2">
            <Target className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Practice gaps
          </h3>
          <ul className="mt-3 space-y-2.5">
            {insights.gaps.map((gap) => (
              <li
                key={gap.topicId}
                className="min-w-0 rounded-lg border border-line bg-panel-2/40 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="break-words text-xs font-medium">{gap.tag}</p>
                  <span className="mono shrink-0 text-[10px] text-muted">
                    {gap.count} solved
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  {gap.reason}
                </p>
                <a
                  href={gap.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-signal hover:underline"
                >
                  {gap.linkLabel}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0">
          <h3 className="eyebrow">Recommended next</h3>
          <ol className="mt-3 space-y-3">
            {insights.recommendations.map((rec, index) => (
              <li
                key={rec.id}
                className="min-w-0 rounded-lg border border-line bg-panel-2/40 p-3"
              >
                <div className="flex items-start gap-2">
                  <span className="mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line text-[10px] text-muted">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="break-words text-xs font-semibold">
                      {rec.title}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">
                      {rec.detail}
                    </p>
                    {rec.href &&
                      (rec.href.startsWith("/") ? (
                        <Link
                          href={rec.href}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-signal hover:underline"
                        >
                          {rec.linkLabel ?? "Open"}
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : (
                        <a
                          href={rec.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-signal hover:underline"
                        >
                          {rec.linkLabel ?? "Open"}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
