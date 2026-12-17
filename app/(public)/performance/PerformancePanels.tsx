import Link from "next/link";
import {
  ArrowUpRight,
  ExternalLink,
  Target,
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2
          id="performance-stats-heading"
          className="display text-2xl font-bold tracking-[-0.04em] sm:text-3xl"
        >
          Combined snapshot
        </h2>
        {stats.bestContestRank && (
          <p className="text-[11px] text-muted">
            Best rank{" "}
            <span className="mono text-foreground">
              #{stats.bestContestRank.rank}
            </span>{" "}
            on {PERFORMANCE_PLATFORM_META[stats.bestContestRank.platform].label}
          </p>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-line py-6 lg:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-xs font-medium text-muted">Platforms</dt>
          <dd className="display mt-2 text-[clamp(2rem,3.2vw,2.8rem)] font-bold leading-none tabular-nums tracking-[-0.05em]">
            {stats.linkedPlatforms}
          </dd>
          <dd className="mt-1.5 truncate text-[11px] text-muted">
            {stats.activePlatforms} synced
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="text-xs font-medium text-muted">Rated contests</dt>
          <dd className="display mt-2 text-[clamp(2rem,3.2vw,2.8rem)] font-bold leading-none tabular-nums tracking-[-0.05em]">
            {stats.totalContests}
          </dd>
          <dd className="mt-1.5 truncate text-[11px] text-muted">
            {stats.taggedProblems > 0
              ? `${stats.taggedProblems} tagged problems solved`
              : "Across linked platforms"}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="text-xs font-medium text-muted">Best rating</dt>
          <dd className="display mt-2 text-[clamp(2rem,3.2vw,2.8rem)] font-bold leading-none tabular-nums tracking-[-0.05em]">
            {best ? formatRatingValue(best.rating) : "—"}
          </dd>
          <dd className="mt-1.5 truncate text-[11px] text-muted">
            {best
              ? `${PERFORMANCE_PLATFORM_META[best.platform].label} · ${best.rankTitle}`
              : "No rated platform yet"}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="text-xs font-medium text-muted">Latest delta</dt>
          <dd className="display mt-2 text-[clamp(2rem,3.2vw,2.8rem)] font-bold leading-none tabular-nums tracking-[-0.05em]">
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
          Peak sum{" "}
          <span className="mono text-foreground">{stats.peakAggregate}</span>{" "}
          across linked platforms (scales are not directly comparable).
        </p>
      )}
    </section>
  );
}

export function InsightsPanel({ insights }: { insights: PerformanceInsights }) {
  return (
    <section
      className="panel min-w-0 p-5 sm:p-6"
      aria-labelledby="performance-insights-heading"
    >
      <h2
        id="performance-insights-heading"
        className="text-base font-semibold tracking-tight"
      >
        Performance insights
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Signals from synced tags and contest history.
      </p>

      <div className="mt-6 grid min-w-0 gap-8 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-line">
        <div className="min-w-0 lg:pr-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Trophy className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Strengths
          </h3>
          {insights.strengths.length === 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              No solved-problem tag data yet. Link a Codeforces or LeetCode
              handle to surface your strongest topics.
            </p>
          ) : (
            <ul className="mt-4 space-y-3.5">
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

        <div className="min-w-0 lg:px-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Target className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Practice gaps
          </h3>
          <ul className="mt-3 divide-y divide-line">
            {insights.gaps.map((gap) => (
              <li
                key={gap.topicId}
                className="min-w-0 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="break-words text-xs font-semibold">{gap.tag}</p>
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
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-signal underline-offset-4 hover:underline"
                >
                  {gap.linkLabel}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 lg:pl-6">
          <h3 className="text-sm font-semibold">Recommended next</h3>
          <ol className="mt-3 divide-y divide-line">
            {insights.recommendations.map((rec, index) => (
              <li
                key={rec.id}
                className="min-w-0 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-start gap-3">
                  <span className="mono mt-0.5 shrink-0 text-[10px] text-muted">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <p className="break-words text-xs font-semibold">{rec.title}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">
                      {rec.detail}
                    </p>
                    {rec.href &&
                      (rec.href.startsWith("/") ? (
                        <Link
                          href={rec.href}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-signal underline-offset-4 hover:underline"
                        >
                          {rec.linkLabel ?? "Open"}
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : (
                        <a
                          href={rec.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-signal underline-offset-4 hover:underline"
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
